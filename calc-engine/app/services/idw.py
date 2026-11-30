"""Servicio de interpolación espacial por ponderación inversa a la distancia (IDW)."""

from __future__ import annotations

import numpy as np

from app.config import GRID_CHUNK_SIZE

_EXACT_DIST_TOL = 1e-9


def interpolar_idw(
    estaciones_xy: np.ndarray,
    valores: np.ndarray,
    puntos_xy: np.ndarray,
    potencia: float = 2.0,
    chunk_size: int = GRID_CHUNK_SIZE,
) -> np.ndarray:
    """Estima valores en puntos objetivo mediante IDW vectorizado por lotes.

    Args:
        estaciones_xy: Coordenadas locales en metros con forma (n, 2).
        valores: Valores reales de las estaciones con forma (n,).
        puntos_xy: Coordenadas locales objetivo en metros con forma (m, 2).
        potencia: Exponente de decaimiento p (0 < p <= 6).
        chunk_size: Tamaño máximo de lote para acotar el consumo de memoria.

    Returns:
        Arreglo 1D de valores estimados con forma (m,).
    """
    est_xy = np.asarray(estaciones_xy, dtype=np.float64)
    vals = np.asarray(valores, dtype=np.float64)
    pts_xy = np.asarray(puntos_xy, dtype=np.float64)

    n_puntos = pts_xy.shape[0]
    if n_puntos == 0:
        return np.empty(0, dtype=np.float64)

    if vals.shape[0] == 1:
        return np.full(n_puntos, float(vals[0]), dtype=np.float64)

    z_min = float(np.min(vals))
    z_max = float(np.max(vals))
    resultado = np.empty(n_puntos, dtype=np.float64)

    est_x = est_xy[:, 0][np.newaxis, :]
    est_y = est_xy[:, 1][np.newaxis, :]
    vals_row = vals[np.newaxis, :]

    for start in range(0, n_puntos, chunk_size):
        end = min(start + chunk_size, n_puntos)
        chunk = pts_xy[start:end]

        dx = chunk[:, 0:1] - est_x
        dy = chunk[:, 1:2] - est_y
        dist = np.hypot(dx, dy)

        exact_mask = dist < _EXACT_DIST_TOL
        has_exact = np.any(exact_mask, axis=1)

        safe_dist = np.where(exact_mask, 1.0, dist)
        pesos = 1.0 / np.power(safe_dist, potencia)
        pesos = np.where(has_exact[:, np.newaxis], 0.0, pesos)

        suma_pesos = np.sum(pesos, axis=1)
        estimado = np.sum(pesos * vals_row, axis=1) / np.where(
            suma_pesos > 0.0, suma_pesos, 1.0
        )

        if np.any(has_exact):
            idx_exacto = np.argmax(exact_mask, axis=1)
            estimado = np.where(has_exact, vals[idx_exacto], estimado)

        resultado[start:end] = np.clip(estimado, z_min, z_max)

    return resultado
