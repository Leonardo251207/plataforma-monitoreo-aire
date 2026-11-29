"""Pruebas unitarias para el variograma empírico y modelos teóricos (T09)."""

from __future__ import annotations

import numpy as np
import pytest

from app.schemas.interpolacion import TipoVariograma
from app.services.variograma import ajustar_variograma, evaluar_variograma


@pytest.mark.parametrize("tipo", ["spherical", "exponential", "gaussian"])
def test_variograma_gamma_cero_es_cero(tipo: TipoVariograma) -> None:
    val = evaluar_variograma(np.array([0.0]), tipo=tipo, nugget=5.0, sill=25.0, rango=1000.0)
    assert val[0] == 0.0


@pytest.mark.parametrize("tipo", ["spherical", "exponential", "gaussian"])
def test_variograma_monotonia_no_decreciente(tipo: TipoVariograma) -> None:
    h = np.linspace(0.0, 5000.0, 200)
    gamma = evaluar_variograma(h, tipo=tipo, nugget=2.0, sill=40.0, rango=1500.0)
    diffs = np.diff(gamma)
    assert np.all(diffs >= -1e-12)


@pytest.mark.parametrize("tipo", ["spherical", "exponential", "gaussian"])
def test_variograma_alcanza_meseta_en_distancias_grandes(tipo: TipoVariograma) -> None:
    sill = 45.0
    rango = 1000.0
    gamma_lejos = evaluar_variograma(
        np.array([10.0 * rango]),
        tipo=tipo,
        nugget=3.0,
        sill=sill,
        rango=rango,
    )[0]
    assert gamma_lejos == pytest.approx(sill, rel=1e-3)


@pytest.mark.parametrize("tipo", ["spherical", "exponential", "gaussian"])
def test_ajuste_variograma_parametros_validos(tipo: TipoVariograma) -> None:
    # 6 estaciones con gradiente espacial realista
    estaciones_xy = np.array(
        [
            [0.0, 0.0],
            [2500.0, 500.0],
            [5000.0, 1200.0],
            [1200.0, 4200.0],
            [4500.0, 5100.0],
            [7800.0, 2300.0],
        ]
    )
    valores = np.array([14.0, 21.5, 29.0, 19.5, 33.0, 37.5])

    modelo, advertencias = ajustar_variograma(estaciones_xy, valores, tipo=tipo)
    assert modelo.tipo == tipo
    assert modelo.pares == 15
    assert modelo.ajustado is True
    assert advertencias == []
    assert modelo.nugget >= 0.0
    assert modelo.sill > modelo.nugget
    assert modelo.rango > 0.0


def test_ajuste_variograma_fallback_pocos_pares() -> None:
    # 3 estaciones -> 3 pares (< 6) -> fallback documentado
    estaciones_xy = np.array([[0.0, 0.0], [1000.0, 0.0], [0.0, 1000.0]])
    valores = np.array([10.0, 20.0, 30.0])

    modelo, advertencias = ajustar_variograma(estaciones_xy, valores, tipo="spherical")
    assert modelo.ajustado is False
    assert modelo.pares == 3
    assert modelo.nugget == 0.0
    assert modelo.sill > 0.0
    assert modelo.rango > 0.0
    assert len(advertencias) == 1
