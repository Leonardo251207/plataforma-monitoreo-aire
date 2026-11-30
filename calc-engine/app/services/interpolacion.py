"""Servicio orquestador de interpolación espacial IDW y Kriging (T09)."""

from __future__ import annotations

import math
from datetime import datetime

import numpy as np
from fastapi import HTTPException

from app.config import (
    GRID_CHUNK_SIZE,
    GRID_MIN_PADDING_DEG,
    GRID_PADDING_RATIO,
    LAT_MAX,
    LAT_MIN,
    LON_MAX,
    LON_MIN,
    MAX_ESTACIONES_INTERPOLACION,
    METERS_PER_DEG_LAT,
    MIN_ESTACIONES_INTERPOLACION,
    MIN_ESTACIONES_KRIGING,
    VARIOGRAMA_BINS,
)
from app.repositories.dem_store import store
from app.schemas.geo import BBox
from app.schemas.interpolacion import (
    CeldaInterpolada,
    EstadisticasInterpolacion,
    InterpolacionRequest,
    InterpolacionResponse,
    ModeloVariograma,
    PuntoMaximo,
)
from app.services.idw import interpolar_idw
from app.services.kriging import interpolar_kriging_ordinario
from app.services.variograma import ajustar_variograma


def proyectar_a_metros(
    lats: np.ndarray,
    lons: np.ndarray,
    lat0: float,
    lon0: float,
) -> np.ndarray:
    """Proyecta coordenadas WGS84 a metros mediante proyección equirectangular local."""
    cos_lat0 = math.cos(math.radians(lat0))
    x = (np.asarray(lons, dtype=np.float64) - lon0) * cos_lat0 * METERS_PER_DEG_LAT
    y = (np.asarray(lats, dtype=np.float64) - lat0) * METERS_PER_DEG_LAT
    return np.column_stack((x, y))


def _validar_request(payload: InterpolacionRequest) -> None:
    # Validar fechaHora en formato ISO 8601 (acepta sufijo 'Z')
    fecha_str = payload.fechaHora.strip()
    if not fecha_str:
        raise HTTPException(status_code=422, detail="fechaHora no puede estar vacía.")
    try:
        datetime.fromisoformat(fecha_str)
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=f"fechaHora inválida (se espera ISO 8601): {payload.fechaHora}",
        ) from exc

    n_est = len(payload.estaciones)
    if n_est < MIN_ESTACIONES_INTERPOLACION:
        raise HTTPException(
            status_code=422,
            detail=f"Se requiere al menos {MIN_ESTACIONES_INTERPOLACION} estación para interpolar.",
        )
    if n_est > MAX_ESTACIONES_INTERPOLACION:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Se excedió el límite de estaciones ({n_est} > "
                f"{MAX_ESTACIONES_INTERPOLACION})."
            ),
        )
    if payload.metodo == "KRIGING" and n_est < MIN_ESTACIONES_KRIGING:
        raise HTTPException(
            status_code=422,
            detail=(
                f"KRIGING requiere al menos {MIN_ESTACIONES_KRIGING} estaciones "
                f"(recibidas: {n_est})."
            ),
        )

    # Validar coordenadas únicas (redondeadas a 8 decimales) y finitud
    coords_vistas: set[tuple[float, float]] = set()
    for est in payload.estaciones:
        if not (
            math.isfinite(est.latitud)
            and math.isfinite(est.longitud)
            and math.isfinite(est.elevacionMsnm)
            and math.isfinite(est.valorReal)
        ):
            raise HTTPException(
                status_code=422,
                detail=f"La estación '{est.estacionId}' contiene valores no finitos.",
            )
        clave = (round(est.latitud, 8), round(est.longitud, 8))
        if clave in coords_vistas:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Coordenadas duplicadas detectadas en la estación '{est.estacionId}' "
                    f"({clave[0]}, {clave[1]})."
                ),
            )
        coords_vistas.add(clave)

    # Validar bbox si viene en el request
    if payload.bbox is not None:
        bb = payload.bbox
        if not all(
            math.isfinite(v) for v in (bb.minLat, bb.maxLat, bb.minLon, bb.maxLon)
        ):
            raise HTTPException(
                status_code=422,
                detail="El bbox contiene valores no finitos.",
            )
        if not (LAT_MIN <= bb.minLat < bb.maxLat <= LAT_MAX):
            raise HTTPException(
                status_code=422,
                detail="bbox inválido: debe cumplir -90 <= minLat < maxLat <= 90.",
            )
        if not (LON_MIN <= bb.minLon < bb.maxLon <= LON_MAX):
            raise HTTPException(
                status_code=422,
                detail="bbox inválido: debe cumplir -180 <= minLon < maxLon <= 180.",
            )


def _resolver_bbox(
    payload: InterpolacionRequest,
    est_lats: np.ndarray,
    est_lons: np.ndarray,
    advertencias: list[str],
) -> BBox:
    # 1. bbox explícito en el request
    if payload.bbox is not None:
        return BBox(
            minLat=round(payload.bbox.minLat, 6),
            maxLat=round(payload.bbox.maxLat, 6),
            minLon=round(payload.bbox.minLon, 6),
            maxLon=round(payload.bbox.maxLon, 6),
        )

    # 2. zonaId registrada en el store de T02
    if payload.zonaId is not None and payload.zonaId.strip() != "":
        zona_buscada = payload.zonaId.strip()
        for zona in store.list_zonas():
            if str(zona.get("id")) == zona_buscada and isinstance(zona.get("bbox"), dict):
                bb = BBox(**zona["bbox"])
                return BBox(
                    minLat=round(bb.minLat, 6),
                    maxLat=round(bb.maxLat, 6),
                    minLon=round(bb.minLon, 6),
                    maxLon=round(bb.maxLon, 6),
                )
        advertencias.append(
            f"Zona '{zona_buscada}' no encontrada; se utilizó la extensión de las estaciones."
        )

    # 3. BBox de las estaciones + 5% de margen del mayor lado (mínimo 1e-3 grados)
    min_lat = float(np.min(est_lats))
    max_lat = float(np.max(est_lats))
    min_lon = float(np.min(est_lons))
    max_lon = float(np.max(est_lons))

    lado_mayor = max(max_lat - min_lat, max_lon - min_lon)
    margen = max(lado_mayor * GRID_PADDING_RATIO, GRID_MIN_PADDING_DEG)

    return BBox(
        minLat=round(max(LAT_MIN, min_lat - margen), 6),
        maxLat=round(min(LAT_MAX, max_lat + margen), 6),
        minLon=round(max(LON_MIN, min_lon - margen), 6),
        maxLon=round(min(LON_MAX, max_lon + margen), 6),
    )


def _redondear_param(valor: float) -> float:
    """Redondea parámetros del variograma a 4 decimales y normaliza -0.0 a 0.0."""
    redondeado = round(float(valor), 4)
    return 0.0 if redondeado == 0.0 else redondeado


def ejecutar_interpolacion(payload: InterpolacionRequest) -> InterpolacionResponse:
    """Valida, construye la malla y ejecuta IDW o Kriging Ordinario."""
    _validar_request(payload)

    advertencias: list[str] = []
    est_lats = np.array([e.latitud for e in payload.estaciones], dtype=np.float64)
    est_lons = np.array([e.longitud for e in payload.estaciones], dtype=np.float64)
    est_vals = np.array([e.valorReal for e in payload.estaciones], dtype=np.float64)

    bbox = _resolver_bbox(payload, est_lats, est_lons, advertencias)

    # Contar estaciones fuera del bbox (se usan igual como fuentes)
    fuera_mask = (
        (est_lats < bbox.minLat)
        | (est_lats > bbox.maxLat)
        | (est_lons < bbox.minLon)
        | (est_lons > bbox.maxLon)
    )
    estaciones_fuera = int(np.sum(fuera_mask))
    if estaciones_fuera > 0:
        advertencias.append(
            f"{estaciones_fuera} estación(es) quedaron fuera del bbox, "
            "pero se utilizaron como fuente de interpolación."
        )

    filas = payload.resolucionGrid
    columnas = payload.resolucionGrid

    # Centros de celda: orden fila por fila, norte->sur y oeste->este
    d_lat = (bbox.maxLat - bbox.minLat) / filas
    d_lon = (bbox.maxLon - bbox.minLon) / columnas

    lats_fila = bbox.maxLat - (np.arange(filas, dtype=np.float64) + 0.5) * d_lat
    lons_col = bbox.minLon + (np.arange(columnas, dtype=np.float64) + 0.5) * d_lon

    grid_lats = np.repeat(lats_fila, columnas)
    grid_lons = np.tile(lons_col, filas)

    # Proyección local a metros centrada en el promedio de las estaciones
    lat0 = float(np.mean(est_lats))
    lon0 = float(np.mean(est_lons))
    est_xy = proyectar_a_metros(est_lats, est_lons, lat0, lon0)
    grid_xy = proyectar_a_metros(grid_lats, grid_lons, lat0, lon0)

    modelo_variograma: ModeloVariograma | None = None
    varianzas_redondeadas: np.ndarray | None = None

    if payload.metodo == "IDW":
        valores_est = interpolar_idw(
            estaciones_xy=est_xy,
            valores=est_vals,
            puntos_xy=grid_xy,
            potencia=payload.potenciaIdw,
            chunk_size=GRID_CHUNK_SIZE,
        )
    else:
        res_var, adv_var = ajustar_variograma(
            estaciones_xy=est_xy,
            valores=est_vals,
            tipo=payload.variograma,
            n_bins=VARIOGRAMA_BINS,
        )
        advertencias.extend(adv_var)

        res_krig = interpolar_kriging_ordinario(
            estaciones_xy=est_xy,
            valores=est_vals,
            puntos_xy=grid_xy,
            variograma=res_var,
            chunk_size=GRID_CHUNK_SIZE,
        )
        valores_est = res_krig.valores
        varianzas_redondeadas = np.round(res_krig.varianzas, 4)

        if res_krig.celdas_recortadas > 0:
            advertencias.append(
                f"Se recortaron {res_krig.celdas_recortadas} celda(s) con estimación "
                "negativa a 0.0."
            )

        modelo_variograma = ModeloVariograma(
            tipo=res_var.tipo,
            nugget=_redondear_param(res_var.nugget),
            sill=_redondear_param(res_var.sill),
            rango=_redondear_param(res_var.rango),
            pares=res_var.pares,
            ajustado=res_var.ajustado,
        )

    lats_red = np.round(grid_lats, 6)
    lons_red = np.round(grid_lons, 6)
    vals_red = np.round(valores_est, 4)

    # Estadísticas consistentes con los valores de las celdas
    idx_max = int(np.argmax(vals_red))
    minimo = round(float(np.min(vals_red)), 4)
    maximo = round(float(vals_red[idx_max]), 4)
    promedio = round(float(np.mean(vals_red)), 4)

    estadisticas = EstadisticasInterpolacion(
        minimo=minimo,
        maximo=maximo,
        promedio=promedio,
        puntoMaximo=PuntoMaximo(
            latitud=float(lats_red[idx_max]),
            longitud=float(lons_red[idx_max]),
            valor=maximo,
        ),
    )

    lats_list = lats_red.tolist()
    lons_list = lons_red.tolist()
    vals_list = vals_red.tolist()

    if varianzas_redondeadas is None:
        celdas = [
            CeldaInterpolada.model_construct(
                latitud=lat,
                longitud=lon,
                elevacionMsnm=None,
                valorEstimado=val,
                varianzaError=None,
                esEstimacion=True,
            )
            for lat, lon, val in zip(lats_list, lons_list, vals_list)
        ]
    else:
        vars_list = varianzas_redondeadas.tolist()
        celdas = [
            CeldaInterpolada.model_construct(
                latitud=lat,
                longitud=lon,
                elevacionMsnm=None,
                valorEstimado=val,
                varianzaError=var_e,
                esEstimacion=True,
            )
            for lat, lon, val, var_e in zip(lats_list, lons_list, vals_list, vars_list)
        ]

    return InterpolacionResponse(
        contaminante=payload.contaminante,
        metodo=payload.metodo,
        fechaHora=payload.fechaHora,
        esEstimacion=True,
        estadisticas=estadisticas,
        celdas=celdas,
        bbox=bbox,
        filas=filas,
        columnas=columnas,
        resolucionGrid=payload.resolucionGrid,
        estacionesUsadas=len(payload.estaciones),
        modeloVariograma=modelo_variograma,
        advertencias=advertencias,
    )
