"""Servicio de interpolación espacial por Kriging Ordinario (T09)."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import linalg

from app.config import GRID_CHUNK_SIZE
from app.services.variograma import ResultadoVariograma, evaluar_variograma

_MAX_COND_NUMBER = 1e12


@dataclass(frozen=True)
class ResultadoKriging:
    valores: np.ndarray
    varianzas: np.ndarray
    celdas_recortadas: int


def interpolar_kriging_ordinario(
    estaciones_xy: np.ndarray,
    valores: np.ndarray,
    puntos_xy: np.ndarray,
    variograma: ResultadoVariograma,
    chunk_size: int = GRID_CHUNK_SIZE,
) -> ResultadoKriging:
    """Estima valores y varianzas de error mediante Kriging Ordinario por lotes.

    Resuelve una única factorización LU del sistema (n+1)x(n+1) y la reutiliza
    para todos los lotes. Si la matriz es singular o mal condicionada, recurre
    a pseudoinversa (numpy.linalg.pinv).
    """
    est_xy = np.asarray(estaciones_xy, dtype=np.float64)
    vals = np.asarray(valores, dtype=np.float64)
    pts_xy = np.asarray(puntos_xy, dtype=np.float64)

    n_est = vals.shape[0]
    n_pts = pts_xy.shape[0]

    if n_pts == 0:
        return ResultadoKriging(
            valores=np.empty(0, dtype=np.float64),
            varianzas=np.empty(0, dtype=np.float64),
            celdas_recortadas=0,
        )

    # Superficie constante si todas las estaciones reportan el mismo valor
    if np.allclose(vals, vals[0], atol=1e-12, rtol=0.0):
        valor_const = max(float(vals[0]), 0.0)
        return ResultadoKriging(
            valores=np.full(n_pts, valor_const, dtype=np.float64),
            varianzas=np.zeros(n_pts, dtype=np.float64),
            celdas_recortadas=0,
        )

    # Matriz de distancias entre estaciones (n x n)
    dx_est = est_xy[:, 0:1] - est_xy[:, 0][np.newaxis, :]
    dy_est = est_xy[:, 1:2] - est_xy[:, 1][np.newaxis, :]
    dist_est = np.hypot(dx_est, dy_est)

    gamma_mat = evaluar_variograma(
        dist_est,
        tipo=variograma.tipo,
        nugget=variograma.nugget,
        sill=variograma.sill,
        rango=variograma.rango,
    )

    # Sistema aumentado (n+1) x (n+1) con multiplicador de Lagrange
    k_mat = np.ones((n_est + 1, n_est + 1), dtype=np.float64)
    k_mat[:n_est, :n_est] = gamma_mat
    k_mat[n_est, n_est] = 0.0

    use_pinv = False
    lu_piv: tuple[np.ndarray, np.ndarray] | None = None
    k_pinv: np.ndarray | None = None

    try:
        cond = float(np.linalg.cond(k_mat))
        if not np.isfinite(cond) or cond > _MAX_COND_NUMBER:
            use_pinv = True
        else:
            lu_piv = linalg.lu_factor(k_mat)
            if not np.all(np.isfinite(lu_piv[0])):
                use_pinv = True
    except (linalg.LinAlgError, ValueError):
        use_pinv = True

    if use_pinv:
        k_pinv = np.linalg.pinv(k_mat)

    estimados = np.empty(n_pts, dtype=np.float64)
    varianzas = np.empty(n_pts, dtype=np.float64)
    celdas_recortadas = 0

    est_x_col = est_xy[:, 0:1]
    est_y_col = est_xy[:, 1:2]

    for start in range(0, n_pts, chunk_size):
        end = min(start + chunk_size, n_pts)
        chunk = pts_xy[start:end]
        m_chunk = end - start

        dx_0 = est_x_col - chunk[:, 0][np.newaxis, :]
        dy_0 = est_y_col - chunk[:, 1][np.newaxis, :]
        dist_0 = np.hypot(dx_0, dy_0)

        gamma_0 = evaluar_variograma(
            dist_0,
            tipo=variograma.tipo,
            nugget=variograma.nugget,
            sill=variograma.sill,
            rango=variograma.rango,
        )

        rhs = np.empty((n_est + 1, m_chunk), dtype=np.float64)
        rhs[:n_est, :] = gamma_0
        rhs[n_est, :] = 1.0

        if use_pinv:
            assert k_pinv is not None
            sol = k_pinv @ rhs
        else:
            assert lu_piv is not None
            sol = linalg.lu_solve(lu_piv, rhs)

        pesos = sol[:n_est, :]
        mu = sol[n_est, :]

        z_hat = vals @ pesos
        var_err = np.sum(pesos * gamma_0, axis=0) + mu

        # Acotar varianza >= 0 y concentraciones >= 0
        var_err = np.maximum(var_err, 0.0)
        negativos = z_hat < 0.0
        if np.any(negativos):
            celdas_recortadas += int(np.sum(negativos))
            z_hat = np.maximum(z_hat, 0.0)

        estimados[start:end] = z_hat
        varianzas[start:end] = var_err

    return ResultadoKriging(
        valores=estimados,
        varianzas=varianzas,
        celdas_recortadas=celdas_recortadas,
    )
