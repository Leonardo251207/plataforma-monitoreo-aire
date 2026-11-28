"""Downsample por promedio de bloque y generación de malla 3D triangulada."""

from __future__ import annotations

import numpy as np

from app.config import MIN_GRID_DIM
from app.schemas.geo import BBox


def downsample_matriz(matriz: np.ndarray, max_celdas: int) -> np.ndarray:
    """Reduce una matriz 2D mediante promedio de bloques respetando la relación de aspecto."""
    nrows, ncols = matriz.shape
    if nrows <= max_celdas and ncols <= max_celdas:
        return matriz.astype(np.float64, copy=True)

    escala = max_celdas / float(max(nrows, ncols))
    nuevas_filas = min(max_celdas, max(MIN_GRID_DIM, int(round(nrows * escala))))
    nuevas_cols = min(max_celdas, max(MIN_GRID_DIM, int(round(ncols * escala))))

    bordes_fila = np.linspace(0, nrows, nuevas_filas + 1, dtype=int)
    bordes_col = np.linspace(0, ncols, nuevas_cols + 1, dtype=int)

    salida = np.empty((nuevas_filas, nuevas_cols), dtype=np.float64)
    for r in range(nuevas_filas):
        r0, r1 = bordes_fila[r], max(bordes_fila[r] + 1, bordes_fila[r + 1])
        bloque_fila = matriz[r0:r1, :]
        for c in range(nuevas_cols):
            c0, c1 = bordes_col[c], max(bordes_col[c] + 1, bordes_col[c + 1])
            bloque = bloque_fila[:, c0:c1]
            validos = bloque[~np.isnan(bloque)]
            salida[r, c] = float(np.mean(validos)) if validos.size > 0 else np.nan

    return salida


def generar_malla_3d(
    malla: list[list[float | None]] | np.ndarray,
    bbox: BBox,
) -> tuple[list[float], list[int]]:
    """Genera arreglos planos de vértices [lon, lat, elev, ...] e índices de triángulos.

    Orden de vértices: fila por fila, de norte a sur y de oeste a este.
    Cada celda genera 2 triángulos (6 índices), omitiendo celdas con vértices enmascarados (None/NaN).
    """
    arr = np.array(
        [[np.nan if v is None else float(v) for v in fila] for fila in malla],
        dtype=np.float64,
    )
    nrows, ncols = arr.shape

    lons = np.linspace(bbox.minLon, bbox.maxLon, ncols, dtype=np.float64)
    lats = np.linspace(bbox.maxLat, bbox.minLat, nrows, dtype=np.float64)

    valid_mask = ~np.isnan(arr)
    fallback_elev = float(np.nanmin(arr)) if np.any(valid_mask) else 0.0
    elev_clean = np.where(valid_mask, arr, fallback_elev)

    lon_grid, lat_grid = np.meshgrid(lons, lats)
    vertices_arr = np.stack([lon_grid, lat_grid, elev_clean], axis=-1).reshape(-1)
    vertices: list[float] = [round(float(v), 6) for v in vertices_arr]

    indices: list[int] = []
    for r in range(nrows - 1):
        row_offset = r * ncols
        next_row_offset = (r + 1) * ncols
        for c in range(ncols - 1):
            if not (
                valid_mask[r, c]
                and valid_mask[r, c + 1]
                and valid_mask[r + 1, c]
                and valid_mask[r + 1, c + 1]
            ):
                continue
            v00 = row_offset + c
            v01 = v00 + 1
            v10 = next_row_offset + c
            v11 = v10 + 1
            indices.extend((v00, v01, v10, v01, v11, v10))

    return vertices, indices
