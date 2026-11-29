"""Pruebas unitarias para el servicio de interpolación IDW (T09)."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from app.schemas.interpolacion import InterpolacionRequest
from app.services.idw import interpolar_idw
from app.services.interpolacion import ejecutar_interpolacion

FIXTURE_PATH = Path(__file__).parent / "fixtures" / "estaciones_pm25.json"


def test_idw_coordenada_exacta_devuelve_valor_real() -> None:
    estaciones_xy = np.array([[0.0, 0.0], [1000.0, 0.0], [500.0, 800.0]])
    valores = np.array([12.5, 34.0, 21.75])

    estimados = interpolar_idw(estaciones_xy, valores, estaciones_xy, potencia=2.0)
    np.testing.assert_allclose(estimados, valores, atol=1e-12)


def test_idw_punto_medio_dos_estaciones_devuelve_promedio() -> None:
    estaciones_xy = np.array([[0.0, 0.0], [1000.0, 0.0]])
    valores = np.array([10.0, 30.0])
    punto_medio = np.array([[500.0, 0.0]])

    estimado = interpolar_idw(estaciones_xy, valores, punto_medio, potencia=2.0)
    assert estimado[0] == pytest.approx(20.0, abs=1e-9)


def test_idw_potencia_mayor_acerca_a_estacion_cercana() -> None:
    estaciones_xy = np.array([[0.0, 0.0], [1000.0, 0.0]])
    valores = np.array([10.0, 50.0])
    punto = np.array([[250.0, 0.0]])  # más cerca de la estación con valor 10.0

    est_p1 = interpolar_idw(estaciones_xy, valores, punto, potencia=1.0)[0]
    est_p2 = interpolar_idw(estaciones_xy, valores, punto, potencia=2.0)[0]
    est_p4 = interpolar_idw(estaciones_xy, valores, punto, potencia=4.0)[0]

    assert est_p4 < est_p2 < est_p1
    assert abs(est_p4 - 10.0) < abs(est_p2 - 10.0) < abs(est_p1 - 10.0)


def test_idw_valores_dentro_de_rango_observado() -> None:
    estaciones_xy = np.array(
        [[0.0, 0.0], [2000.0, 100.0], [500.0, 1800.0], [-1000.0, 900.0]]
    )
    valores = np.array([13.4, 35.5, 22.0, 28.1])

    xs = np.linspace(-2000.0, 3000.0, 25)
    ys = np.linspace(-1000.0, 2500.0, 25)
    gx, gy = np.meshgrid(xs, ys)
    puntos = np.column_stack((gx.ravel(), gy.ravel()))

    estimados = interpolar_idw(estaciones_xy, valores, puntos, potencia=2.0, chunk_size=64)
    assert np.all(estimados >= np.min(valores))
    assert np.all(estimados <= np.max(valores))


def test_idw_estadisticas_coherentes_con_celdas() -> None:
    data = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    data["resolucionGrid"] = 20
    req = InterpolacionRequest(**data)

    resp = ejecutar_interpolacion(req)
    vals = [c.valorEstimado for c in resp.celdas]

    assert resp.estadisticas.minimo == pytest.approx(min(vals), abs=1e-4)
    assert resp.estadisticas.maximo == pytest.approx(max(vals), abs=1e-4)
    assert resp.estadisticas.promedio == pytest.approx(sum(vals) / len(vals), abs=1e-4)
    assert resp.estadisticas.puntoMaximo.valor == resp.estadisticas.maximo

    celda_max = max(resp.celdas, key=lambda c: c.valorEstimado)
    assert resp.estadisticas.puntoMaximo.latitud == celda_max.latitud
    assert resp.estadisticas.puntoMaximo.longitud == celda_max.longitud
