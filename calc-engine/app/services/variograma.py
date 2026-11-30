"""Servicio de variograma empírico y ajuste de modelos teóricos (T09)."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.optimize import least_squares

from app.config import VARIOGRAMA_BINS
from app.schemas.interpolacion import TipoVariograma

_MIN_PARES_AJUSTE = 6
_EPS_SILL = 1e-12


@dataclass(frozen=True)
class ResultadoVariograma:
    tipo: TipoVariograma
    nugget: float
    sill: float
    rango: float
    pares: int
    ajustado: bool


def evaluar_variograma(
    h: np.ndarray | float,
    tipo: TipoVariograma,
    nugget: float,
    sill: float,
    rango: float,
) -> np.ndarray:
    """Evalúa el modelo de semivariograma teórico para distancias h (en metros).

    Cumple siempre gamma(0) = 0, con 0 <= nugget < sill y rango > 0.
    """
    h_arr = np.asarray(h, dtype=np.float64)
    c0 = float(nugget)
    c = float(sill)
    a = max(float(rango), 1e-12)
    c1 = max(c - c0, 0.0)

    if tipo == "spherical":
        ratio = np.minimum(np.maximum(h_arr, 0.0) / a, 1.0)
        gamma = np.where(
            h_arr < a,
            c0 + c1 * (1.5 * ratio - 0.5 * (ratio**3)),
            c,
        )
    elif tipo == "exponential":
        gamma = c0 + c1 * (1.0 - np.exp(-3.0 * np.maximum(h_arr, 0.0) / a))
    elif tipo == "gaussian":
        gamma = c0 + c1 * (1.0 - np.exp(-3.0 * (np.maximum(h_arr, 0.0) / a) ** 2))
    else:
        raise ValueError(f"Modelo de variograma no soportado: {tipo}")

    return np.where(h_arr <= 0.0, 0.0, gamma)


def _fallback_variograma(
    tipo: TipoVariograma,
    var_z: float,
    max_dist: float,
    pares: int,
    motivo: str,
) -> tuple[ResultadoVariograma, list[str]]:
    sill = var_z if var_z > 0.0 else _EPS_SILL
    rango = max(0.5 * max_dist, 1e-6)
    return (
        ResultadoVariograma(
            tipo=tipo,
            nugget=0.0,
            sill=float(sill),
            rango=float(rango),
            pares=pares,
            ajustado=False,
        ),
        [
            f"Se utilizó el variograma de respaldo ({tipo}) sin ajuste automático: {motivo}."
        ],
    )


def ajustar_variograma(
    estaciones_xy: np.ndarray,
    valores: np.ndarray,
    tipo: TipoVariograma = "spherical",
    n_bins: int = VARIOGRAMA_BINS,
) -> tuple[ResultadoVariograma, list[str]]:
    """Calcula el variograma empírico y ajusta un modelo teórico por mínimos cuadrados.

    Args:
        estaciones_xy: Coordenadas locales en metros con forma (n, 2).
        valores: Valores reales de las estaciones con forma (n,).
        tipo: Modelo teórico ('spherical', 'exponential', 'gaussian').
        n_bins: Número de bins de distancia para el variograma empírico.

    Returns:
        Tupla (ResultadoVariograma, lista de advertencias).
    """
    est_xy = np.asarray(estaciones_xy, dtype=np.float64)
    vals = np.asarray(valores, dtype=np.float64)
    n = vals.shape[0]

    idx_i, idx_j = np.triu_indices(n, k=1)
    pares = int(idx_i.shape[0])

    if pares == 0:
        return _fallback_variograma(
            tipo=tipo,
            var_z=0.0,
            max_dist=1.0,
            pares=0,
            motivo="no hay pares suficientes de estaciones",
        )

    dists = np.hypot(
        est_xy[idx_i, 0] - est_xy[idx_j, 0],
        est_xy[idx_i, 1] - est_xy[idx_j, 1],
    )
    semivar = 0.5 * (vals[idx_i] - vals[idx_j]) ** 2
    max_dist = float(np.max(dists))
    if not np.isfinite(max_dist) or max_dist <= 0.0:
        max_dist = 1.0

    var_z = float(np.var(vals))

    if pares < _MIN_PARES_AJUSTE:
        return _fallback_variograma(
            tipo=tipo,
            var_z=var_z,
            max_dist=max_dist,
            pares=pares,
            motivo=f"solo existen {pares} pares (mínimo recomendado: {_MIN_PARES_AJUSTE})",
        )

    if var_z <= _EPS_SILL:
        return _fallback_variograma(
            tipo=tipo,
            var_z=0.0,
            max_dist=max_dist,
            pares=pares,
            motivo="la varianza de los valores observados es cero",
        )

    # Agrupación en bins de distancia descartando bins vacíos
    edges = np.linspace(0.0, max_dist, max(n_bins, 1) + 1)
    bin_idx = np.clip(np.searchsorted(edges, dists, side="right") - 1, 0, max(n_bins, 1) - 1)

    h_bins_list: list[float] = []
    g_bins_list: list[float] = []
    w_bins_list: list[float] = []

    for b in range(max(n_bins, 1)):
        mask = bin_idx == b
        count = int(np.sum(mask))
        if count > 0:
            h_bins_list.append(float(np.mean(dists[mask])))
            g_bins_list.append(float(np.mean(semivar[mask])))
            w_bins_list.append(float(np.sqrt(count)))

    if len(h_bins_list) < 2:
        return _fallback_variograma(
            tipo=tipo,
            var_z=var_z,
            max_dist=max_dist,
            pares=pares,
            motivo="insuficientes bins con datos para ajustar el modelo",
        )

    h_bins = np.asarray(h_bins_list, dtype=np.float64)
    g_bins = np.asarray(g_bins_list, dtype=np.float64)
    w_bins = np.asarray(w_bins_list, dtype=np.float64)

    # Parametrización (c0, c1, a) con sill = c0 + c1 > c0 >= 0 y a > 0
    eps = max(_EPS_SILL, 1e-9 * var_z)
    c0_max = 0.9 * var_z
    sill_min_global = 0.1 * var_z
    sill_max = 3.0 * var_z
    rango_min = 0.05 * max_dist
    rango_max = 2.0 * max_dist

    x0 = np.array([0.0, var_z, 0.5 * max_dist], dtype=np.float64)
    lower = np.array([0.0, eps, rango_min], dtype=np.float64)
    upper = np.array([c0_max, sill_max, rango_max], dtype=np.float64)

    def _residuos(params: np.ndarray) -> np.ndarray:
        c0_p, c1_p, a_p = float(params[0]), float(params[1]), float(params[2])
        sill_p = min(max(c0_p + c1_p, max(c0_p + eps, sill_min_global)), sill_max)
        pred = evaluar_variograma(h_bins, tipo, c0_p, sill_p, a_p)
        return w_bins * (pred - g_bins)

    try:
        opt = least_squares(_residuos, x0=x0, bounds=(lower, upper))
    except Exception:
        return _fallback_variograma(
            tipo=tipo,
            var_z=var_z,
            max_dist=max_dist,
            pares=pares,
            motivo="el optimizador no convergió",
        )

    if not opt.success or not np.all(np.isfinite(opt.x)):
        return _fallback_variograma(
            tipo=tipo,
            var_z=var_z,
            max_dist=max_dist,
            pares=pares,
            motivo="el ajuste no convergió a parámetros finitos",
        )

    c0_fit = float(np.clip(opt.x[0], 0.0, c0_max))
    sill_fit = float(np.clip(c0_fit + opt.x[1], max(c0_fit + eps, sill_min_global), sill_max))
    rango_fit = float(np.clip(opt.x[2], rango_min, rango_max))

    return (
        ResultadoVariograma(
            tipo=tipo,
            nugget=c0_fit,
            sill=sill_fit,
            rango=rango_fit,
            pares=pares,
            ajustado=True,
        ),
        [],
    )
