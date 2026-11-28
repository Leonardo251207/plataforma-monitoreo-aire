"""Reglas de validación geográfica para coordenadas y polígonos GeoJSON (WGS84 / EPSG:4326)."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import shapely
from pyproj import Geod
from shapely.geometry import Point, Polygon
from shapely.validation import explain_validity

from app.config import ELEV_MAX, ELEV_MIN, LAT_MAX, LAT_MIN, LON_MAX, LON_MIN
from app.schemas.geo import BBox, PuntoGeoResponse, ValidarCoordenadasResponse

_GEOD = Geod(ellps="WGS84")


@dataclass
class ResultadoPoligono:
    valido: bool
    errores: list[str] = field(default_factory=list)
    advertencias: list[str] = field(default_factory=list)
    poligono: Polygon | None = None
    area_km2: float | None = None
    bbox: BBox | None = None


def _es_numero_finito(valor: Any) -> bool:
    return (
        isinstance(valor, (int, float))
        and not isinstance(valor, bool)
        and math.isfinite(valor)
    )


def _sanitizar_float(valor: Any) -> float | None:
    if _es_numero_finito(valor):
        return float(valor)
    return None


def validar_punto(
    latitud: Any,
    longitud: Any,
    elevacion_msnm: Any = None,
) -> tuple[list[str], list[str]]:
    """Valida latitud, longitud y elevación opcional en WGS84."""
    errores: list[str] = []
    advertencias: list[str] = []

    if not _es_numero_finito(latitud):
        errores.append("La latitud debe ser un número finito válido (no NaN ni Infinity).")
    elif not (LAT_MIN <= float(latitud) <= LAT_MAX):
        errores.append(
            f"La latitud ({latitud}) está fuera del rango permitido [{LAT_MIN}, {LAT_MAX}]."
        )

    if not _es_numero_finito(longitud):
        errores.append("La longitud debe ser un número finito válido (no NaN ni Infinity).")
    elif not (LON_MIN <= float(longitud) <= LON_MAX):
        errores.append(
            f"La longitud ({longitud}) está fuera del rango permitido [{LON_MIN}, {LON_MAX}]."
        )

    if elevacion_msnm is not None:
        if not _es_numero_finito(elevacion_msnm):
            errores.append(
                "La elevación (m.s.n.m.) debe ser un número finito válido (no NaN ni Infinity)."
            )
        elif not (ELEV_MIN <= float(elevacion_msnm) <= ELEV_MAX):
            errores.append(
                f"La elevación ({elevacion_msnm} m.s.n.m.) está fuera del rango permitido "
                f"[{ELEV_MIN}, {ELEV_MAX}]."
            )

    return errores, advertencias


def _validar_anillo(anillo: Any, nombre_anillo: str) -> tuple[list[tuple[float, float]] | None, list[str]]:
    errores: list[str] = []
    if not isinstance(anillo, list):
        return None, [f"El {nombre_anillo} del polígono debe ser una lista de coordenadas."]

    if len(anillo) < 4:
        errores.append(
            f"El {nombre_anillo} del polígono debe tener al menos 4 posiciones (recibidas: {len(anillo)})."
        )

    coords_2d: list[tuple[float, float]] = []
    for idx, pos in enumerate(anillo):
        if not isinstance(pos, (list, tuple)) or len(pos) < 2:
            errores.append(
                f"La posición {idx} del {nombre_anillo} debe contener al menos [longitud, latitud]."
            )
            continue
        lon, lat = pos[0], pos[1]
        if not _es_numero_finito(lon) or not _es_numero_finito(lat):
            errores.append(
                f"La posición {idx} del {nombre_anillo} contiene valores no numéricos, NaN o Infinity."
            )
            continue
        lon_f, lat_f = float(lon), float(lat)
        if not (LON_MIN <= lon_f <= LON_MAX):
            errores.append(
                f"Longitud fuera de rango [{LON_MIN}, {LON_MAX}] en la posición {idx} del {nombre_anillo}: {lon_f}."
            )
        if not (LAT_MIN <= lat_f <= LAT_MAX):
            errores.append(
                f"Latitud fuera de rango [{LAT_MIN}, {LAT_MAX}] en la posición {idx} del {nombre_anillo}: {lat_f}."
            )
        coords_2d.append((lon_f, lat_f))

    if len(coords_2d) >= 2 and coords_2d[0] != coords_2d[-1]:
        errores.append(
            f"El {nombre_anillo} del polígono no está cerrado: la primera y última coordenada deben coincidir."
        )

    if errores:
        return None, errores
    return coords_2d, []


def validar_poligono(poligono_geojson: Any) -> ResultadoPoligono:
    """Valida un polígono GeoJSON de tipo Polygon en WGS84 y calcula su área geodésica y bbox."""
    errores: list[str] = []
    advertencias: list[str] = []

    if not isinstance(poligono_geojson, dict):
        return ResultadoPoligono(
            valido=False,
            errores=["El polígono debe ser un objeto GeoJSON válido."],
        )

    tipo = poligono_geojson.get("type")
    if tipo == "MultiPolygon":
        return ResultadoPoligono(
            valido=False,
            errores=[
                "No se admite el tipo 'MultiPolygon'; debe proporcionar un polígono simple de tipo 'Polygon'."
            ],
        )
    if tipo != "Polygon":
        return ResultadoPoligono(
            valido=False,
            errores=[
                f"Tipo de geometría GeoJSON no soportado: '{tipo}'. Se requiere 'Polygon'."
            ],
        )

    coordinates = poligono_geojson.get("coordinates")
    if not isinstance(coordinates, list) or len(coordinates) == 0:
        return ResultadoPoligono(
            valido=False,
            errores=["El polígono debe incluir una lista no vacía en 'coordinates'."],
        )

    exterior, err_ext = _validar_anillo(coordinates[0], "anillo exterior")
    errores.extend(err_ext)

    holes: list[list[tuple[float, float]]] = []
    for idx, hole in enumerate(coordinates[1:], start=1):
        anillo_int, err_int = _validar_anillo(hole, f"anillo interior {idx}")
        errores.extend(err_int)
        if anillo_int is not None:
            holes.append(anillo_int)

    if errores or exterior is None:
        return ResultadoPoligono(valido=False, errores=errores, advertencias=advertencias)

    try:
        poly = Polygon(exterior, holes)
    except Exception as exc:
        return ResultadoPoligono(
            valido=False,
            errores=[f"No se pudo construir la geometría del polígono: {exc}"],
        )

    if not shapely.is_valid(poly):
        motivo = explain_validity(poly)
        return ResultadoPoligono(
            valido=False,
            errores=[f"El polígono tiene una geometría inválida (posible auto-intersección): {motivo}."],
        )

    area_m2, _ = _GEOD.geometry_area_perimeter(poly)
    area_km2 = abs(area_m2) / 1_000_000.0
    if area_km2 <= 0.0:
        return ResultadoPoligono(
            valido=False,
            errores=["El polígono debe tener un área mayor que cero."],
        )

    min_lon, min_lat, max_lon, max_lat = poly.bounds
    bbox = BBox(
        minLon=round(float(min_lon), 8),
        minLat=round(float(min_lat), 8),
        maxLon=round(float(max_lon), 8),
        maxLat=round(float(max_lat), 8),
    )

    return ResultadoPoligono(
        valido=True,
        errores=[],
        advertencias=advertencias,
        poligono=poly,
        area_km2=round(area_km2, 4),
        bbox=bbox,
    )


def punto_en_poligono(longitud: float, latitud: float, poligono: Polygon) -> bool:
    """Evalúa si un punto (lon, lat) está dentro o sobre el borde del polígono."""
    if bool(shapely.contains_xy(poligono, longitud, latitud)):
        return True
    return bool(poligono.covers(Point(longitud, latitud)))


def validar_coordenadas(
    latitud: Any,
    longitud: Any,
    elevacion_msnm: Any = None,
    poligono: dict[str, Any] | None = None,
) -> ValidarCoordenadasResponse:
    """Ejecuta la validación completa de un punto y, opcionalmente, su pertenencia a un polígono."""
    errores, advertencias = validar_punto(latitud, longitud, elevacion_msnm)
    punto_valido = len(errores) == 0

    dentro_de_zona: bool | None = None
    area_km2: float | None = None

    if poligono is not None:
        res_poly = validar_poligono(poligono)
        errores.extend(res_poly.errores)
        advertencias.extend(res_poly.advertencias)
        if res_poly.valido and res_poly.poligono is not None:
            area_km2 = res_poly.area_km2
            if punto_valido:
                dentro_de_zona = punto_en_poligono(
                    float(longitud), float(latitud), res_poly.poligono
                )

    punto_resp = PuntoGeoResponse(
        latitud=_sanitizar_float(latitud),
        longitud=_sanitizar_float(longitud),
        elevacionMsnm=_sanitizar_float(elevacion_msnm) if elevacion_msnm is not None else None,
    )

    return ValidarCoordenadasResponse(
        valido=len(errores) == 0,
        errores=errores,
        advertencias=advertencias,
        punto=punto_resp,
        dentroDeZona=dentro_de_zona,
        areaKm2=area_km2,
    )
