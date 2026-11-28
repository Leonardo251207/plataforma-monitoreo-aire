"""Parsers de archivos DEM (ASC, CSV/XYZ, JSON y GeoTIFF) y validaciones."""

from __future__ import annotations

import csv
import io
import json
import math
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import rasterio
import shapely
from pyproj import CRS, Transformer
from rasterio.crs import CRS as RasterioCRS
from rasterio.io import MemoryFile
from rasterio.warp import Resampling, calculate_default_transform, reproject
from scipy.interpolate import griddata
from scipy.ndimage import distance_transform_edt
from shapely.geometry import Point, box

from app.config import (
    DEFAULT_CRS,
    DEFAULT_MAX_CELDAS,
    ELEV_MAX,
    ELEV_MIN,
    LAT_MAX,
    LAT_MIN,
    LON_MAX,
    LON_MIN,
    MAX_CSV_POINTS,
    MAX_FILE_SIZE_BYTES,
    MAX_MAX_CELDAS,
    MAX_NODATA_RATIO,
    MAX_SOURCE_CELLS,
    METERS_PER_DEG_LAT,
    MIN_GRID_DIM,
    MIN_MAX_CELDAS,
    MIN_ZONE_COVERAGE_RATIO,
)
from app.schemas.dem import DemImportResponse
from app.schemas.geo import BBox
from app.services.malla import downsample_matriz
from app.services.validacion_geo import validar_poligono

_LON_HEADERS = {"lon", "longitud", "x"}
_LAT_HEADERS = {"lat", "latitud", "y"}
_ELEV_HEADERS = {"elev", "elevacion", "elevacion_msnm", "z", "altitud"}

_FORMATOS_VALIDOS = {"auto", "asc", "csv", "json", "geotiff", "xyz"}


class DemValidationError(ValueError):
    """Error controlado de validación o parseo de archivos DEM (HTTP 422)."""


@dataclass
class _RawDem:
    matriz: np.ndarray  # float64, filas de norte a sur, columnas de oeste a este, NaN para NODATA
    bbox: BBox
    formato_origen: str


def _calcular_resolucion_m(bbox: BBox, filas: int, columnas: int) -> float:
    lat_media = (bbox.minLat + bbox.maxLat) / 2.0
    dy_deg = (bbox.maxLat - bbox.minLat) / max(filas, 1)
    dx_deg = (bbox.maxLon - bbox.minLon) / max(columnas, 1)
    res_y = dy_deg * METERS_PER_DEG_LAT
    res_x = dx_deg * METERS_PER_DEG_LAT * max(math.cos(math.radians(lat_media)), 1e-6)
    return round((res_x + res_y) / 2.0, 2)


def _validar_bbox_wgs84(bbox: BBox) -> None:
    vals = (bbox.minLon, bbox.minLat, bbox.maxLon, bbox.maxLat)
    if not all(math.isfinite(v) for v in vals):
        raise DemValidationError("El bbox del DEM contiene valores no finitos (NaN o Infinity).")
    if not (LON_MIN <= bbox.minLon <= LON_MAX and LON_MIN <= bbox.maxLon <= LON_MAX):
        raise DemValidationError(
            "Las longitudes del DEM están fuera de WGS84 [-180, 180]. "
            "Si el archivo está proyectado, indique el parámetro 'crs' (ej. EPSG:32614)."
        )
    if not (LAT_MIN <= bbox.minLat <= LAT_MAX and LAT_MIN <= bbox.maxLat <= LAT_MAX):
        raise DemValidationError(
            "Las latitudes del DEM están fuera de WGS84 [-90, 90]. "
            "Si el archivo está proyectado, indique el parámetro 'crs' (ej. EPSG:32614)."
        )
    if bbox.minLon >= bbox.maxLon or bbox.minLat >= bbox.maxLat:
        raise DemValidationError(
            "El bbox del DEM es inválido: minLon debe ser menor que maxLon y minLat menor que maxLat."
        )


def _reproyectar_bbox(bbox: BBox, crs_str: str) -> BBox:
    try:
        src_crs = CRS.from_user_input(crs_str)
        dst_crs = CRS.from_user_input(DEFAULT_CRS)
    except Exception as exc:
        raise DemValidationError(f"CRS inválido '{crs_str}': {exc}") from exc

    if src_crs == dst_crs:
        return bbox

    try:
        transformer = Transformer.from_crs(src_crs, dst_crs, always_xy=True)
        esquinas_x = [bbox.minLon, bbox.minLon, bbox.maxLon, bbox.maxLon]
        esquinas_y = [bbox.minLat, bbox.maxLat, bbox.minLat, bbox.maxLat]
        lons, lats = transformer.transform(esquinas_x, esquinas_y)
    except Exception as exc:
        raise DemValidationError(f"No se pudo reproyectar el bbox desde '{crs_str}' a WGS84: {exc}") from exc

    return BBox(
        minLon=float(min(lons)),
        minLat=float(min(lats)),
        maxLon=float(max(lons)),
        maxLat=float(max(lats)),
    )


def _detectar_formato(nombre_archivo: str, contenido: bytes, formato: str) -> str:
    fmt = (formato or "auto").strip().lower()
    if fmt not in _FORMATOS_VALIDOS:
        raise DemValidationError(
            f"Formato '{formato}' no soportado. Use uno de: auto, asc, csv, xyz, json, geotiff."
        )
    if fmt != "auto":
        return fmt

    ext = Path(nombre_archivo or "").suffix.lower()
    if ext in {".asc", ".grd"}:
        return "asc"
    if ext == ".xyz":
        return "xyz"
    if ext in {".csv", ".txt"}:
        return "csv"
    if ext in {".json", ".geojson"}:
        return "json"
    if ext in {".tif", ".tiff"}:
        return "geotiff"

    # Detección por firma de contenido
    if contenido.startswith((b"II*\x00", b"MM\x00*", b"II+\x00", b"MM\x00+")):
        return "geotiff"
    head = contenido[:256].lstrip()
    if head.startswith((b"{", b"[")):
        return "json"
    if head.lower().startswith(b"ncols"):
        return "asc"
    return "csv"


def _decodificar_texto(contenido: bytes) -> str:
    if b"\x00" in contenido[:1024]:
        raise DemValidationError("El archivo parece binario y no coincide con un formato de texto válido.")
    try:
        return contenido.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            return contenido.decode("latin-1")
        except UnicodeDecodeError as exc:
            raise DemValidationError("No se pudo decodificar el archivo como texto UTF-8/Latin-1.") from exc


def _parse_asc(contenido: bytes, crs: str | None) -> _RawDem:
    texto = _decodificar_texto(contenido)
    lineas = [ln.strip() for ln in texto.splitlines() if ln.strip()]
    if len(lineas) < 6:
        raise DemValidationError("Archivo ASC incompleto o corrupto: faltan encabezados o datos.")

    header: dict[str, float] = {}
    data_start_idx = 0
    header_keys = {
        "ncols",
        "nrows",
        "xllcorner",
        "xllcenter",
        "yllcorner",
        "yllcenter",
        "cellsize",
        "dx",
        "dy",
        "nodata_value",
    }

    for idx, linea in enumerate(lineas):
        partes = linea.split()
        clave = partes[0].lower()
        if clave in header_keys and len(partes) == 2:
            try:
                header[clave] = float(partes[1])
            except ValueError as exc:
                raise DemValidationError(
                    f"Valor no numérico en el encabezado ASC '{partes[0]}': '{partes[1]}'."
                ) from exc
            data_start_idx = idx + 1
        else:
            break

    if "ncols" not in header or "nrows" not in header:
        raise DemValidationError("El archivo ASC debe incluir 'ncols' y 'nrows' en el encabezado.")

    ncols_f, nrows_f = header["ncols"], header["nrows"]
    if not (ncols_f.is_integer() and nrows_f.is_integer()):
        raise DemValidationError("'ncols' y 'nrows' deben ser enteros en el archivo ASC.")
    ncols, nrows = int(ncols_f), int(nrows_f)

    if ncols < MIN_GRID_DIM or nrows < MIN_GRID_DIM:
        raise DemValidationError(
            f"Dimensiones DEM inválidas ({nrows}x{ncols}): el mínimo permitido es {MIN_GRID_DIM}x{MIN_GRID_DIM}."
        )
    if ncols * nrows > MAX_SOURCE_CELLS:
        raise DemValidationError(
            f"El DEM excede el límite de {MAX_SOURCE_CELLS:,} celdas de origen ({nrows * ncols:,})."
        )

    if "cellsize" in header:
        dx = dy = header["cellsize"]
    elif "dx" in header and "dy" in header:
        dx, dy = header["dx"], header["dy"]
    else:
        raise DemValidationError("El archivo ASC debe especificar 'cellsize' (o 'dx' y 'dy').")

    if not (math.isfinite(dx) and math.isfinite(dy) and dx > 0 and dy > 0):
        raise DemValidationError("'cellsize' debe ser un número finito mayor que cero.")

    if "xllcorner" in header:
        min_lon = header["xllcorner"]
    elif "xllcenter" in header:
        min_lon = header["xllcenter"] - dx / 2.0
    else:
        raise DemValidationError("El archivo ASC debe especificar 'xllcorner' o 'xllcenter'.")

    if "yllcorner" in header:
        min_lat = header["yllcorner"]
    elif "yllcenter" in header:
        min_lat = header["yllcenter"] - dy / 2.0
    else:
        raise DemValidationError("El archivo ASC debe especificar 'yllcorner' o 'yllcenter'.")

    max_lon = min_lon + ncols * dx
    max_lat = min_lat + nrows * dy
    bbox = BBox(minLon=min_lon, minLat=min_lat, maxLon=max_lon, maxLat=max_lat)

    if crs:
        bbox = _reproyectar_bbox(bbox, crs)
    _validar_bbox_wgs84(bbox)

    tokens: list[str] = []
    for linea in lineas[data_start_idx:]:
        tokens.extend(linea.split())

    esperados = nrows * ncols
    if len(tokens) != esperados:
        raise DemValidationError(
            f"Cantidad inconsistente de celdas en ASC: se esperaban {esperados} ({nrows}x{ncols}) "
            f"y se encontraron {len(tokens)}."
        )

    try:
        datos = np.array([float(t) for t in tokens], dtype=np.float64).reshape((nrows, ncols))
    except ValueError as exc:
        raise DemValidationError(f"El archivo ASC contiene valores no numéricos en la matriz: {exc}") from exc

    if "nodata_value" in header and math.isfinite(header["nodata_value"]):
        nodata_val = header["nodata_value"]
        datos = np.where(np.isclose(datos, nodata_val, rtol=0.0, atol=1e-9), np.nan, datos)

    return _RawDem(matriz=datos, bbox=bbox, formato_origen="asc")


def _puntos_a_malla(
    lons: np.ndarray,
    lats: np.ndarray,
    elevs: np.ndarray,
    crs: str | None,
    max_celdas: int,
    formato_origen: str,
) -> _RawDem:
    n_pts = len(lons)
    if n_pts < 4:
        raise DemValidationError(
            f"Se requieren al menos 4 puntos para construir una malla DEM (recibidos: {n_pts})."
        )
    if n_pts > MAX_CSV_POINTS:
        raise DemValidationError(
            f"Se excedió el máximo permitido de {MAX_CSV_POINTS:,} puntos ({n_pts:,})."
        )

    if not (np.all(np.isfinite(lons)) and np.all(np.isfinite(lats))):
        raise DemValidationError("Las coordenadas de los puntos contienen valores NaN o Infinity.")
    if np.any(np.isinf(elevs)):
        raise DemValidationError("Las elevaciones de los puntos contienen valores Infinity.")

    if crs:
        try:
            src_crs = CRS.from_user_input(crs)
            dst_crs = CRS.from_user_input(DEFAULT_CRS)
            if src_crs != dst_crs:
                transformer = Transformer.from_crs(src_crs, dst_crs, always_xy=True)
                lons_t, lats_t = transformer.transform(lons, lats)
                lons = np.asarray(lons_t, dtype=np.float64)
                lats = np.asarray(lats_t, dtype=np.float64)
        except Exception as exc:
            raise DemValidationError(f"Error al reproyectar puntos desde '{crs}': {exc}") from exc

    bbox = BBox(
        minLon=float(np.min(lons)),
        minLat=float(np.min(lats)),
        maxLon=float(np.max(lons)),
        maxLat=float(np.max(lats)),
    )
    _validar_bbox_wgs84(bbox)

    # Verificar si los puntos ya forman una malla regular exacta
    unique_lons = np.unique(np.round(lons, 9))
    unique_lats = np.unique(np.round(lats, 9))
    if (
        len(unique_lons) >= MIN_GRID_DIM
        and len(unique_lats) >= MIN_GRID_DIM
        and len(unique_lons) * len(unique_lats) == n_pts
        and n_pts <= MAX_SOURCE_CELLS
    ):
        lon_idx_map = {v: i for i, v in enumerate(unique_lons)}
        lat_desc = unique_lats[::-1]  # norte a sur
        lat_idx_map = {v: i for i, v in enumerate(lat_desc)}
        grid = np.full((len(lat_desc), len(unique_lons)), np.nan, dtype=np.float64)
        lons_r = np.round(lons, 9)
        lats_r = np.round(lats, 9)
        duplicado = False
        for lon_v, lat_v, z_v in zip(lons_r, lats_r, elevs):
            r = lat_idx_map[lat_v]
            c = lon_idx_map[lon_v]
            if not np.isnan(grid[r, c]):
                duplicado = True
                break
            grid[r, c] = z_v
        if not duplicado:
            return _RawDem(matriz=grid, bbox=bbox, formato_origen=formato_origen)

    # Puntos irregulares: interpolar con griddata (lineal + relleno nearest)
    valid = ~np.isnan(elevs)
    if np.sum(valid) < 4:
        raise DemValidationError("No hay suficientes puntos con elevación válida para interpolar la malla.")

    pts_xy = np.column_stack((lons[valid], lats[valid]))
    pts_z = elevs[valid]

    lado = min(max_celdas, max(MIN_GRID_DIM, int(round(math.sqrt(len(pts_z))))))
    span_lon = bbox.maxLon - bbox.minLon
    span_lat = bbox.maxLat - bbox.minLat
    if span_lon >= span_lat:
        ncols = lado
        nrows = max(MIN_GRID_DIM, min(max_celdas, int(round(lado * (span_lat / span_lon)))))
    else:
        nrows = lado
        ncols = max(MIN_GRID_DIM, min(max_celdas, int(round(lado * (span_lon / span_lat)))))

    grid_lon = np.linspace(bbox.minLon, bbox.maxLon, ncols)
    grid_lat = np.linspace(bbox.maxLat, bbox.minLat, nrows)
    mesh_lon, mesh_lat = np.meshgrid(grid_lon, grid_lat)

    try:
        z_linear = griddata(pts_xy, pts_z, (mesh_lon, mesh_lat), method="linear")
        if np.isnan(z_linear).any():
            z_nearest = griddata(pts_xy, pts_z, (mesh_lon, mesh_lat), method="nearest")
            grid = np.where(np.isnan(z_linear), z_nearest, z_linear)
        else:
            grid = z_linear
    except Exception as exc:
        raise DemValidationError(f"No se pudo interpolar la nube de puntos DEM: {exc}") from exc

    return _RawDem(matriz=np.asarray(grid, dtype=np.float64), bbox=bbox, formato_origen=formato_origen)


def _detectar_delimitador(linea: str) -> str | None:
    for delim in (",", ";", "\t"):
        if delim in linea:
            return delim
    return None  # whitespace


def _dividir_fila_csv(linea: str, delim: str | None) -> list[str]:
    if delim is None:
        return linea.split()
    return [c.strip() for c in next(csv.reader([linea], delimiter=delim))]


def _parse_csv(contenido: bytes, crs: str | None, max_celdas: int, formato_origen: str) -> _RawDem:
    texto = _decodificar_texto(contenido)
    lineas = [
        ln.strip()
        for ln in texto.splitlines()
        if ln.strip() and not ln.strip().startswith("#")
    ]
    if len(lineas) < 4:
        raise DemValidationError("El archivo CSV/XYZ tiene muy pocas filas (mínimo 4 puntos).")

    delim = _detectar_delimitador(lineas[0])
    primera = _dividir_fila_csv(lineas[0], delim)
    if len(primera) < 3:
        raise DemValidationError(
            "El archivo CSV/XYZ debe contener al menos 3 columnas (longitud, latitud, elevación)."
        )

    lon_col, lat_col, elev_col = 0, 1, 2
    start_idx = 0

    # Detectar si la primera fila es un encabezado
    def _es_float(s: str) -> bool:
        try:
            float(s)
            return True
        except ValueError:
            return False

    if not all(_es_float(tok) for tok in primera[:3]):
        headers_norm = [h.strip().lower() for h in primera]
        lon_idx = next((i for i, h in enumerate(headers_norm) if h in _LON_HEADERS), None)
        lat_idx = next((i for i, h in enumerate(headers_norm) if h in _LAT_HEADERS), None)
        elev_idx = next((i for i, h in enumerate(headers_norm) if h in _ELEV_HEADERS), None)
        if lon_idx is None or lat_idx is None or elev_idx is None:
            raise DemValidationError(
                "Encabezado CSV no reconocido. Use columnas válidas para longitud "
                "(lon/longitud/x), latitud (lat/latitud/y) y elevación (elev/elevacion/elevacion_msnm/z/altitud)."
            )
        lon_col, lat_col, elev_col = lon_idx, lat_idx, elev_idx
        start_idx = 1

    datos_lineas = lineas[start_idx:]
    if len(datos_lineas) > MAX_CSV_POINTS:
        raise DemValidationError(
            f"El archivo CSV/XYZ excede el máximo de {MAX_CSV_POINTS:,} puntos."
        )

    lons: list[float] = []
    lats: list[float] = []
    elevs: list[float] = []
    req_len = max(lon_col, lat_col, elev_col) + 1

    for num_linea, linea in enumerate(datos_lineas, start=start_idx + 1):
        cols = _dividir_fila_csv(linea, delim)
        if len(cols) < req_len:
            raise DemValidationError(
                f"Fila {num_linea} del CSV incompleta: se esperaban al menos {req_len} columnas."
            )
        try:
            lon_v = float(cols[lon_col])
            lat_v = float(cols[lat_col])
            elev_v = float(cols[elev_col])
        except ValueError as exc:
            raise DemValidationError(
                f"Valor no numérico en la fila {num_linea} del CSV/XYZ: {exc}"
            ) from exc
        lons.append(lon_v)
        lats.append(lat_v)
        elevs.append(elev_v)

    return _puntos_a_malla(
        np.asarray(lons, dtype=np.float64),
        np.asarray(lats, dtype=np.float64),
        np.asarray(elevs, dtype=np.float64),
        crs=crs,
        max_celdas=max_celdas,
        formato_origen=formato_origen,
    )


def _parse_json(contenido: bytes, crs: str | None, max_celdas: int) -> _RawDem:
    texto = _decodificar_texto(contenido)
    try:
        payload = json.loads(texto)
    except json.JSONDecodeError as exc:
        raise DemValidationError(f"JSON inválido o corrupto: {exc}") from exc

    if not isinstance(payload, dict):
        raise DemValidationError("El JSON DEM debe ser un objeto con 'elevaciones' + 'bbox' o 'puntos'.")

    # Variante 1: matriz de elevaciones + bbox
    if "elevaciones" in payload:
        bbox_raw = payload.get("bbox")
        if not isinstance(bbox_raw, dict):
            raise DemValidationError("El JSON de matriz DEM debe incluir un objeto 'bbox'.")
        try:
            bbox = BBox(
                minLon=float(bbox_raw["minLon"]),
                minLat=float(bbox_raw["minLat"]),
                maxLon=float(bbox_raw["maxLon"]),
                maxLat=float(bbox_raw["maxLat"]),
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise DemValidationError(
                f"El campo 'bbox' del JSON debe contener minLon, minLat, maxLon y maxLat numéricos: {exc}"
            ) from exc

        if crs:
            bbox = _reproyectar_bbox(bbox, crs)
        _validar_bbox_wgs84(bbox)

        elev_raw = payload["elevaciones"]
        if not isinstance(elev_raw, list) or len(elev_raw) < MIN_GRID_DIM:
            raise DemValidationError(
                f"'elevaciones' debe ser una matriz 2D con al menos {MIN_GRID_DIM} filas."
            )

        ncols: int | None = None
        filas_parseadas: list[list[float]] = []
        for idx, fila in enumerate(elev_raw):
            if not isinstance(fila, list) or len(fila) < MIN_GRID_DIM:
                raise DemValidationError(
                    f"La fila {idx} de 'elevaciones' debe ser una lista con al menos {MIN_GRID_DIM} columnas."
                )
            if ncols is None:
                ncols = len(fila)
            elif len(fila) != ncols:
                raise DemValidationError(
                    f"La matriz 'elevaciones' no es rectangular: la fila {idx} tiene {len(fila)} "
                    f"columnas y se esperaban {ncols}."
                )
            fila_f: list[float] = []
            for val in fila:
                if val is None:
                    fila_f.append(float("nan"))
                elif isinstance(val, (int, float)) and not isinstance(val, bool):
                    fila_f.append(float(val))
                else:
                    raise DemValidationError(
                        f"Valor no numérico en 'elevaciones' (fila {idx}): {val!r}."
                    )
            filas_parseadas.append(fila_f)

        nrows = len(filas_parseadas)
        assert ncols is not None
        if nrows * ncols > MAX_SOURCE_CELLS:
            raise DemValidationError(
                f"La matriz JSON excede el límite de {MAX_SOURCE_CELLS:,} celdas."
            )

        matriz = np.asarray(filas_parseadas, dtype=np.float64)
        return _RawDem(matriz=matriz, bbox=bbox, formato_origen="json")

    # Variante 2: lista de puntos
    if "puntos" in payload:
        puntos = payload["puntos"]
        if not isinstance(puntos, list) or len(puntos) < 4:
            raise DemValidationError("El campo 'puntos' debe ser una lista con al menos 4 elementos.")
        if len(puntos) > MAX_CSV_POINTS:
            raise DemValidationError(
                f"La lista 'puntos' excede el máximo de {MAX_CSV_POINTS:,} puntos."
            )
        lons: list[float] = []
        lats: list[float] = []
        elevs: list[float] = []
        for idx, pt in enumerate(puntos):
            if not isinstance(pt, dict):
                raise DemValidationError(f"El punto {idx} debe ser un objeto JSON.")
            lat_v = pt.get("latitud", pt.get("lat"))
            lon_v = pt.get("longitud", pt.get("lon"))
            elev_v = pt.get(
                "elevacionMsnm",
                pt.get("elevacion", pt.get("elev", pt.get("z"))),
            )
            if (
                not isinstance(lat_v, (int, float))
                or isinstance(lat_v, bool)
                or not isinstance(lon_v, (int, float))
                or isinstance(lon_v, bool)
                or not isinstance(elev_v, (int, float))
                or isinstance(elev_v, bool)
            ):
                raise DemValidationError(
                    f"El punto {idx} debe incluir valores numéricos para latitud, longitud y elevacionMsnm."
                )
            lons.append(float(lon_v))
            lats.append(float(lat_v))
            elevs.append(float(elev_v))

        return _puntos_a_malla(
            np.asarray(lons, dtype=np.float64),
            np.asarray(lats, dtype=np.float64),
            np.asarray(elevs, dtype=np.float64),
            crs=crs,
            max_celdas=max_celdas,
            formato_origen="json",
        )

    raise DemValidationError(
        "Estructura JSON DEM no reconocida. Incluya 'elevaciones' + 'bbox' o 'puntos'."
    )


def _parse_geotiff(contenido: bytes, crs: str | None) -> _RawDem:
    try:
        memfile = MemoryFile(contenido)
    except Exception as exc:
        raise DemValidationError(f"No se pudo leer el archivo GeoTIFF en memoria: {exc}") from exc

    try:
        with memfile.open() as ds:
            if ds.count < 1:
                raise DemValidationError("El archivo GeoTIFF no contiene bandas de elevación.")
            if ds.height < MIN_GRID_DIM or ds.width < MIN_GRID_DIM:
                raise DemValidationError(
                    f"Dimensiones GeoTIFF inválidas ({ds.height}x{ds.width}): mínimo {MIN_GRID_DIM}x{MIN_GRID_DIM}."
                )
            if ds.height * ds.width > MAX_SOURCE_CELLS:
                raise DemValidationError(
                    f"El GeoTIFF excede el límite de {MAX_SOURCE_CELLS:,} celdas de origen."
                )

            src_crs = ds.crs
            if src_crs is None:
                if not crs:
                    raise DemValidationError(
                        "El archivo GeoTIFF no tiene CRS definido; proporcione el parámetro 'crs' "
                        "(por ejemplo, 'EPSG:4326' o 'EPSG:32614')."
                    )
                try:
                    src_crs = RasterioCRS.from_user_input(crs)
                except Exception as exc:
                    raise DemValidationError(f"CRS explícito inválido '{crs}': {exc}") from exc

            banda = ds.read(1).astype(np.float64)
            nodata = ds.nodata
            if nodata is not None:
                if isinstance(nodata, float) and math.isnan(nodata):
                    pass
                else:
                    banda = np.where(np.isclose(banda, float(nodata), rtol=0.0, atol=1e-9), np.nan, banda)

            dst_crs = RasterioCRS.from_epsg(4326)
            if src_crs != dst_crs:
                dst_transform, dst_width, dst_height = calculate_default_transform(
                    src_crs, dst_crs, ds.width, ds.height, *ds.bounds
                )
                if dst_width < MIN_GRID_DIM or dst_height < MIN_GRID_DIM:
                    raise DemValidationError("La reproyección del GeoTIFF produjo dimensiones inválidas.")
                if dst_width * dst_height > MAX_SOURCE_CELLS:
                    raise DemValidationError(
                        f"La reproyección del GeoTIFF excede el límite de {MAX_SOURCE_CELLS:,} celdas."
                    )
                destino = np.full((dst_height, dst_width), np.nan, dtype=np.float64)
                reproject(
                    source=banda,
                    destination=destino,
                    src_transform=ds.transform,
                    src_crs=src_crs,
                    src_nodata=np.nan,
                    dst_transform=dst_transform,
                    dst_crs=dst_crs,
                    dst_nodata=np.nan,
                    resampling=Resampling.bilinear,
                )
                banda = destino
                min_lon, min_lat, max_lon, max_lat = rasterio.transform.array_bounds(
                    dst_height, dst_width, dst_transform
                )
            else:
                min_lon, min_lat, max_lon, max_lat = (
                    float(ds.bounds.left),
                    float(ds.bounds.bottom),
                    float(ds.bounds.right),
                    float(ds.bounds.top),
                )
    except DemValidationError:
        raise
    except Exception as exc:
        raise DemValidationError(f"Archivo GeoTIFF corrupto o inválido: {exc}") from exc
    finally:
        memfile.close()

    bbox = BBox(minLon=min_lon, minLat=min_lat, maxLon=max_lon, maxLat=max_lat)
    _validar_bbox_wgs84(bbox)
    return _RawDem(matriz=banda, bbox=bbox, formato_origen="geotiff")


def _rellenar_nodata_vecino(matriz: np.ndarray) -> np.ndarray:
    mask_nan = np.isnan(matriz)
    if not mask_nan.any():
        return matriz
    indices = distance_transform_edt(mask_nan, return_distances=False, return_indices=True)
    return matriz[tuple(indices)]


def procesar_dem(
    contenido: bytes,
    nombre_archivo: str,
    nombre: str | None = None,
    formato: str = "auto",
    poligono_raw: str | dict[str, Any] | None = None,
    max_celdas: int = DEFAULT_MAX_CELDAS,
    crs: str | None = None,
) -> DemImportResponse:
    """Parsea, valida, rellena NODATA, hace downsample y opcionalmente enmascara un archivo DEM."""
    if not contenido:
        raise DemValidationError("El archivo DEM está vacío.")
    if len(contenido) > MAX_FILE_SIZE_BYTES:
        raise DemValidationError(
            f"El archivo excede el tamaño máximo permitido de {MAX_FILE_SIZE_BYTES // (1024 * 1024)} MB."
        )
    if not (MIN_MAX_CELDAS <= max_celdas <= MAX_MAX_CELDAS):
        raise DemValidationError(
            f"'maxCeldas' debe estar entre {MIN_MAX_CELDAS} y {MAX_MAX_CELDAS} (recibido: {max_celdas})."
        )

    poligono_dict: dict[str, Any] | None = None
    if poligono_raw is not None:
        if isinstance(poligono_raw, str):
            poligono_str = poligono_raw.strip()
            if poligono_str:
                try:
                    poligono_dict = json.loads(poligono_str)
                except json.JSONDecodeError as exc:
                    raise DemValidationError(f"El parámetro 'poligono' no es un JSON válido: {exc}") from exc
        elif isinstance(poligono_raw, dict):
            poligono_dict = poligono_raw
        else:
            raise DemValidationError("El parámetro 'poligono' debe ser un objeto GeoJSON o una cadena JSON.")

    res_poly = None
    if poligono_dict is not None:
        res_poly = validar_poligono(poligono_dict)
        if not res_poly.valido or res_poly.poligono is None:
            raise DemValidationError("Polígono inválido: " + " ".join(res_poly.errores))

    fmt = _detectar_formato(nombre_archivo, contenido, formato)
    if fmt == "asc":
        raw = _parse_asc(contenido, crs=crs)
    elif fmt in {"csv", "xyz"}:
        raw = _parse_csv(contenido, crs=crs, max_celdas=max_celdas, formato_origen=fmt)
    elif fmt == "json":
        raw = _parse_json(contenido, crs=crs, max_celdas=max_celdas)
    elif fmt == "geotiff":
        raw = _parse_geotiff(contenido, crs=crs)
    else:
        raise DemValidationError(f"Formato DEM no soportado: '{fmt}'.")

    matriz = raw.matriz
    nrows_orig, ncols_orig = matriz.shape
    if nrows_orig < MIN_GRID_DIM or ncols_orig < MIN_GRID_DIM:
        raise DemValidationError(
            f"Dimensiones DEM inválidas ({nrows_orig}x{ncols_orig}): mínimo {MIN_GRID_DIM}x{MIN_GRID_DIM}."
        )

    if np.any(np.isinf(matriz)):
        raise DemValidationError("La matriz DEM contiene valores infinitos (±Infinity).")

    advertencias: list[str] = []
    nodata_count = int(np.isnan(matriz).sum())
    if nodata_count > 0:
        nodata_ratio = nodata_count / float(matriz.size)
        if nodata_ratio > MAX_NODATA_RATIO:
            raise DemValidationError(
                f"El archivo DEM contiene {nodata_ratio * 100:.1f}% de celdas NODATA "
                f"(máximo permitido: {int(MAX_NODATA_RATIO * 100)}%)."
            )
        matriz = _rellenar_nodata_vecino(matriz)
        advertencias.append(f"NODATA rellenado en {nodata_count} celdas")

    if np.isnan(matriz).any() or np.isinf(matriz).any():
        raise DemValidationError("La matriz DEM final contiene valores NaN o Infinity.")

    elev_min_raw = float(np.min(matriz))
    elev_max_raw = float(np.max(matriz))
    if elev_min_raw < ELEV_MIN or elev_max_raw > ELEV_MAX:
        raise DemValidationError(
            f"Elevaciones fuera del rango permitido [{ELEV_MIN}, {ELEV_MAX}] m.s.n.m. "
            f"(encontrado: [{elev_min_raw:.2f}, {elev_max_raw:.2f}])."
        )

    matriz_final = downsample_matriz(matriz, max_celdas=max_celdas)
    nrows, ncols = matriz_final.shape
    resolucion_m = _calcular_resolucion_m(raw.bbox, nrows, ncols)

    porcentaje_dentro: float | None = None
    if res_poly is not None and res_poly.poligono is not None:
        poly = res_poly.poligono
        dem_box = box(raw.bbox.minLon, raw.bbox.minLat, raw.bbox.maxLon, raw.bbox.maxLat)
        if not dem_box.intersects(poly):
            raise DemValidationError(
                "El polígono de estudio no intersecta el área geográfica (bbox) del DEM."
            )

        lons = np.linspace(raw.bbox.minLon, raw.bbox.maxLon, ncols)
        lats = np.linspace(raw.bbox.maxLat, raw.bbox.minLat, nrows)
        lon_grid, lat_grid = np.meshgrid(lons, lats)
        inside_mask = shapely.contains_xy(poly, lon_grid, lat_grid)
        # Incluir celdas sobre el borde del polígono
        if not np.all(inside_mask):
            borde_idx = np.argwhere(~inside_mask)
            for r_i, c_i in borde_idx:
                if poly.covers(Point(float(lon_grid[r_i, c_i]), float(lat_grid[r_i, c_i]))):
                    inside_mask[r_i, c_i] = True

        inside_count = int(np.sum(inside_mask))
        coverage_ratio = inside_count / float(matriz_final.size)
        porcentaje_dentro = round(coverage_ratio * 100.0, 2)
        if coverage_ratio < MIN_ZONE_COVERAGE_RATIO:
            raise DemValidationError(
                f"Solo {porcentaje_dentro:.1f}% de las celdas del DEM caen dentro del polígono "
                f"(mínimo requerido: {int(MIN_ZONE_COVERAGE_RATIO * 100)}%)."
            )
        matriz_final = np.where(inside_mask, matriz_final, np.nan)

    valid_vals = matriz_final[~np.isnan(matriz_final)]
    elev_min = round(float(np.min(valid_vals)), 3)
    elev_max = round(float(np.max(valid_vals)), 3)

    malla_lista: list[list[float | None]] = [
        [None if math.isnan(float(v)) else round(float(v), 3) for v in fila]
        for fila in matriz_final
    ]

    nombre_final = (nombre or "").strip() or Path(nombre_archivo or "dem").stem or "dem"

    return DemImportResponse(
        id=str(uuid.uuid4()),
        nombre=nombre_final,
        formatoOrigen=raw.formato_origen,
        filas=nrows,
        columnas=ncols,
        filasOriginales=nrows_orig,
        columnasOriginales=ncols_orig,
        bbox=BBox(
            minLon=round(raw.bbox.minLon, 8),
            minLat=round(raw.bbox.minLat, 8),
            maxLon=round(raw.bbox.maxLon, 8),
            maxLat=round(raw.bbox.maxLat, 8),
        ),
        resolucionM=resolucion_m,
        elevacionMin=elev_min,
        elevacionMax=elev_max,
        malla=malla_lista,
        advertencias=advertencias,
        porcentajeDentroZona=porcentaje_dentro,
    )
