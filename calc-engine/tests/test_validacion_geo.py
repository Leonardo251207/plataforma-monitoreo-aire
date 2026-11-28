"""Pruebas unitarias para validación geográfica de coordenadas y polígonos."""

from __future__ import annotations

import math

import pytest

from app.services.validacion_geo import (
    punto_en_poligono,
    validar_coordenadas,
    validar_poligono,
    validar_punto,
)

POLIGONO_CDMX = {
    "type": "Polygon",
    "coordinates": [
        [
            [-99.2, 19.3],
            [-99.0, 19.3],
            [-99.0, 19.5],
            [-99.2, 19.5],
            [-99.2, 19.3],
        ]
    ],
}


def test_punto_valido() -> None:
    errores, advertencias = validar_punto(19.4326, -99.1332, 2240)
    assert errores == []
    assert advertencias == []

    resp = validar_coordenadas(19.4326, -99.1332, 2240)
    assert resp.valido is True
    assert resp.dentroDeZona is None
    assert resp.areaKm2 is None


@pytest.mark.parametrize(
    "lat,lon,elev",
    [
        (91.0, -99.1, 2200),
        (-90.5, -99.1, 2200),
        (19.4, 181.0, 2200),
        (19.4, -180.1, 2200),
        (19.4, -99.1, -501.0),
        (19.4, -99.1, 9001.0),
    ],
)
def test_coordenadas_fuera_de_rango(lat: float, lon: float, elev: float) -> None:
    errores, _ = validar_punto(lat, lon, elev)
    assert len(errores) >= 1


@pytest.mark.parametrize(
    "lat,lon,elev",
    [
        (float("nan"), -99.1, 2200),
        (19.4, float("inf"), 2200),
        (19.4, -99.1, float("-inf")),
    ],
)
def test_nan_e_infinity_rechazados(lat: float, lon: float, elev: float) -> None:
    resp = validar_coordenadas(lat, lon, elev)
    assert resp.valido is False
    assert len(resp.errores) >= 1
    # Ningún campo del punto serializado debe ser NaN/Inf
    for val in (resp.punto.latitud, resp.punto.longitud, resp.punto.elevacionMsnm):
        if val is not None:
            assert math.isfinite(val)


def test_poligono_valido_con_area_conocida() -> None:
    res = validar_poligono(POLIGONO_CDMX)
    assert res.valido is True
    assert res.area_km2 is not None
    # Cuadrado de 0.2° x 0.2° centrado en lat 19.4° ≈ 465.4 km² (tolerancia ±1 %)
    # 0.2 * 110.70 km * (0.2 * 111.32 * cos(19.4°)) ≈ 464.5 km²
    area_esperada = 464.5
    assert abs(res.area_km2 - area_esperada) / area_esperada <= 0.01
    assert res.bbox is not None
    assert res.bbox.minLon == -99.2
    assert res.bbox.maxLat == 19.5


def test_poligono_anillo_abierto() -> None:
    abierto = {
        "type": "Polygon",
        "coordinates": [
            [[-99.2, 19.3], [-99.0, 19.3], [-99.0, 19.5], [-99.2, 19.5]]
        ],
    }
    res = validar_poligono(abierto)
    assert res.valido is False
    assert any("cerrado" in e.lower() for e in res.errores)


def test_poligono_menos_de_4_posiciones() -> None:
    pocos = {
        "type": "Polygon",
        "coordinates": [[[-99.2, 19.3], [-99.0, 19.3], [-99.2, 19.3]]],
    }
    res = validar_poligono(pocos)
    assert res.valido is False
    assert any("4 posiciones" in e for e in res.errores)


def test_poligono_auto_intersectado_bowtie() -> None:
    bowtie = {
        "type": "Polygon",
        "coordinates": [
            [
                [-99.2, 19.3],
                [-99.0, 19.5],
                [-99.0, 19.3],
                [-99.2, 19.5],
                [-99.2, 19.3],
            ]
        ],
    }
    res = validar_poligono(bowtie)
    assert res.valido is False
    assert any("auto-intersección" in e.lower() or "self-intersection" in e.lower() for e in res.errores)


def test_punto_dentro_y_fuera_del_poligono() -> None:
    res = validar_poligono(POLIGONO_CDMX)
    assert res.valido is True and res.poligono is not None
    assert punto_en_poligono(-99.1332, 19.4326, res.poligono) is True
    assert punto_en_poligono(-99.2, 19.3, res.poligono) is True  # borde
    assert punto_en_poligono(-98.5, 19.4, res.poligono) is False

    dentro = validar_coordenadas(19.4326, -99.1332, 2240, POLIGONO_CDMX)
    assert dentro.valido is True
    assert dentro.dentroDeZona is True
    assert dentro.areaKm2 is not None

    fuera = validar_coordenadas(19.4326, -98.5, 2240, POLIGONO_CDMX)
    assert fuera.valido is True
    assert fuera.dentroDeZona is False


def test_multipolygon_rechazado_con_mensaje_claro() -> None:
    multipoly = {
        "type": "MultiPolygon",
        "coordinates": [POLIGONO_CDMX["coordinates"]],
    }
    res = validar_poligono(multipoly)
    assert res.valido is False
    assert any("MultiPolygon" in e for e in res.errores)
