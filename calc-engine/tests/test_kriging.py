"""Pruebas unitarias para el servicio de Kriging Ordinario (T09)."""

from __future__ import annotations

import numpy as np
import pytest

from app.schemas.interpolacion import TipoVariograma
from app.services.kriging import interpolar_kriging_ordinario
from app.services.variograma import ajustar_variograma


@pytest.mark.parametrize("tipo", ["spherical", "exponential", "gaussian"])
def test_kriging_exacto_en_coordenadas_estaciones(tipo: TipoVariograma) -> None:
    estaciones_xy = np.array(
        [
            [0.0, 0.0],
            [3000.0, 400.0],
            [1200.0, 3500.0],
            [4500.0, 3800.0],
            [6200.0, 1200.0],
            [2400.0, 1900.0],
        ]
    )
    valores = np.array([33.5, 30.2, 35.5, 28.1, 22.0, 13.4])

    vario, _ = ajustar_variograma(estaciones_xy, valores, tipo=tipo)
    res = interpolar_kriging_ordinario(estaciones_xy, valores, estaciones_xy, vario)

    np.testing.assert_allclose(res.valores, valores, atol=1e-6)
    assert np.all(res.varianzas >= 0.0)
    np.testing.assert_allclose(res.varianzas, 0.0, atol=1e-6)


def test_kriging_varianza_no_negativa_y_menor_cerca_de_estacion() -> None:
    estaciones_xy = np.array(
        [
            [0.0, 0.0],
            [4000.0, 0.0],
            [0.0, 4000.0],
            [4000.0, 4000.0],
            [2000.0, 2000.0],
        ]
    )
    valores = np.array([15.0, 25.0, 20.0, 35.0, 28.0])

    vario, _ = ajustar_variograma(estaciones_xy, valores, tipo="spherical")
    puntos = np.array(
        [
            [50.0, 50.0],      # muy cerca de (0, 0)
            [8000.0, 8000.0],  # lejos de todas las estaciones
            [1000.0, 1000.0],
            [3000.0, 3000.0],
        ]
    )
    res = interpolar_kriging_ordinario(estaciones_xy, valores, puntos, vario)

    assert np.all(res.varianzas >= 0.0)
    assert res.varianzas[0] < res.varianzas[1]


def test_kriging_valores_constantes_superficie_constante_y_varianza_cero() -> None:
    estaciones_xy = np.array(
        [[0.0, 0.0], [1000.0, 0.0], [0.0, 1000.0], [1000.0, 1000.0]]
    )
    valores = np.array([25.0, 25.0, 25.0, 25.0])
    puntos = np.array([[500.0, 500.0], [250.0, 750.0], [1500.0, -500.0]])

    vario, advertencias = ajustar_variograma(estaciones_xy, valores, tipo="spherical")
    assert vario.ajustado is False
    assert len(advertencias) == 1

    res = interpolar_kriging_ordinario(estaciones_xy, valores, puntos, vario)
    np.testing.assert_allclose(res.valores, 25.0, atol=1e-9)
    np.testing.assert_allclose(res.varianzas, 0.0, atol=1e-9)


def test_kriging_caso_simetrico_cuatro_estaciones_centro_devuelve_promedio() -> None:
    estaciones_xy = np.array(
        [
            [-1000.0, -1000.0],
            [1000.0, -1000.0],
            [-1000.0, 1000.0],
            [1000.0, 1000.0],
        ]
    )
    valores = np.array([10.0, 20.0, 30.0, 40.0])
    centro = np.array([[0.0, 0.0]])

    vario, _ = ajustar_variograma(estaciones_xy, valores, tipo="spherical")
    res = interpolar_kriging_ordinario(estaciones_xy, valores, centro, vario)

    assert res.valores[0] == pytest.approx(25.0, abs=1e-6)
    assert res.varianzas[0] >= 0.0
