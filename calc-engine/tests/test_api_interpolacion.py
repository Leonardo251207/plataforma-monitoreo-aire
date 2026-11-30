"""Pruebas de integración de la API de interpolación espacial (T09)."""

from __future__ import annotations

import copy
import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.repositories.dem_store import store

FIXTURE_PATH = Path(__file__).parent / "fixtures" / "estaciones_pm25.json"
client = TestClient(app)


def _cargar_fixture() -> dict:
    return json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))


def test_api_interpolar_idw_ok() -> None:
    payload = _cargar_fixture()
    payload["resolucionGrid"] = 12

    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 200

    data = resp.json()
    assert data["contaminante"] == "PM2.5"
    assert data["metodo"] == "IDW"
    assert data["fechaHora"] == "2026-11-22T18:00:00Z"
    assert data["esEstimacion"] is True
    assert data["filas"] == 12
    assert data["columnas"] == 12
    assert data["resolucionGrid"] == 12
    assert data["estacionesUsadas"] == 6
    assert data["modeloVariograma"] is None
    assert len(data["celdas"]) == 144
    assert all(c["esEstimacion"] is True for c in data["celdas"])
    assert all(c["varianzaError"] is None for c in data["celdas"])
    assert all(c["elevacionMsnm"] is None for c in data["celdas"])


def test_api_interpolar_kriging_ok() -> None:
    payload = _cargar_fixture()
    payload["metodo"] = "KRIGING"
    payload["resolucionGrid"] = 12
    payload["variograma"] = "exponential"

    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 200

    data = resp.json()
    assert data["metodo"] == "KRIGING"
    assert data["esEstimacion"] is True
    assert len(data["celdas"]) == 144
    assert all(c["esEstimacion"] is True for c in data["celdas"])
    assert all(
        isinstance(c["varianzaError"], (int, float)) and c["varianzaError"] >= 0.0
        for c in data["celdas"]
    )
    modelo = data["modeloVariograma"]
    assert modelo is not None
    assert modelo["tipo"] == "exponential"
    assert modelo["pares"] == 15
    assert modelo["sill"] > modelo["nugget"] >= 0.0
    assert modelo["rango"] > 0.0
    # Los parámetros expuestos se redondean a 4 decimales (sin notación científica)
    for clave in ("nugget", "sill", "rango"):
        assert round(modelo[clave], 4) == modelo[clave]


def test_api_orden_celdas_norte_sur_oeste_este() -> None:
    payload = _cargar_fixture()
    payload["resolucionGrid"] = 10

    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 200
    celdas = resp.json()["celdas"]

    # Primera fila: misma latitud y longitud estrictamente creciente (oeste -> este)
    fila_0 = celdas[:10]
    assert len({c["latitud"] for c in fila_0}) == 1
    lons_fila_0 = [c["longitud"] for c in fila_0]
    assert lons_fila_0 == sorted(lons_fila_0)
    assert len(set(lons_fila_0)) == 10

    # Primera columna: misma longitud y latitud estrictamente decreciente (norte -> sur)
    col_0 = [celdas[i * 10] for i in range(10)]
    assert len({c["longitud"] for c in col_0}) == 1
    lats_col_0 = [c["latitud"] for c in col_0]
    assert lats_col_0 == sorted(lats_col_0, reverse=True)
    assert len(set(lats_col_0)) == 10


def test_api_determinismo_dos_llamadas_identicas() -> None:
    payload = _cargar_fixture()
    payload["metodo"] = "KRIGING"
    payload["resolucionGrid"] = 10

    resp1 = client.post("/api/v1/calc/interpolar", json=payload)
    resp2 = client.post("/api/v1/calc/interpolar", json=payload)

    assert resp1.status_code == 200
    assert resp2.status_code == 200
    assert resp1.json() == resp2.json()


def test_api_bbox_opcional_y_estaciones_fuera_de_bbox() -> None:
    payload = _cargar_fixture()
    payload["resolucionGrid"] = 10
    # Subregión que deja algunas estaciones fuera
    payload["bbox"] = {
        "minLat": 19.35,
        "maxLat": 19.48,
        "minLon": -99.18,
        "maxLon": -99.05,
    }

    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 200
    data = resp.json()

    assert data["bbox"] == payload["bbox"]
    assert data["estacionesUsadas"] == 6
    assert any("fuera del bbox" in adv for adv in data["advertencias"])

    for celda in data["celdas"]:
        assert payload["bbox"]["minLat"] <= celda["latitud"] <= payload["bbox"]["maxLat"]
        assert payload["bbox"]["minLon"] <= celda["longitud"] <= payload["bbox"]["maxLon"]


def test_api_zona_id_desconocido_emite_advertencia_y_no_falla() -> None:
    store.clear_memory()
    payload = _cargar_fixture()
    payload["zonaId"] = "zona-inexistente-999"
    payload["resolucionGrid"] = 10

    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert any("zona-inexistente-999" in adv for adv in data["advertencias"])
    assert len(data["celdas"]) == 100


def test_api_zona_id_registrada_usa_bbox_de_zona() -> None:
    store.clear_memory()
    poligono = {
        "type": "Polygon",
        "coordinates": [
            [[-99.22, 19.30], [-99.00, 19.30], [-99.00, 19.50], [-99.22, 19.50], [-99.22, 19.30]]
        ],
    }
    resp_zona = client.post(
        "/api/v1/geo/zonas",
        json={"nombre": "Zona CDMX Prueba", "poligono": poligono},
    )
    assert resp_zona.status_code == 201
    zona = resp_zona.json()

    payload = _cargar_fixture()
    payload["zonaId"] = zona["id"]
    payload["resolucionGrid"] = 10

    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["bbox"] == {
        "minLat": round(zona["bbox"]["minLat"], 6),
        "maxLat": round(zona["bbox"]["maxLat"], 6),
        "minLon": round(zona["bbox"]["minLon"], 6),
        "maxLon": round(zona["bbox"]["maxLon"], 6),
    }


def test_api_422_sin_estaciones() -> None:
    payload = _cargar_fixture()
    payload["estaciones"] = []
    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 422


def test_api_422_kriging_menos_de_tres_estaciones() -> None:
    payload = _cargar_fixture()
    payload["metodo"] = "KRIGING"
    payload["estaciones"] = payload["estaciones"][:2]
    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 422


def test_api_422_coordenadas_duplicadas() -> None:
    payload = _cargar_fixture()
    duplicada = copy.deepcopy(payload["estaciones"][0])
    duplicada["estacionId"] = "DUP-1"
    payload["estaciones"].append(duplicada)
    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 422


def test_api_422_resolucion_invalida() -> None:
    payload_baja = _cargar_fixture()
    payload_baja["resolucionGrid"] = 5
    assert client.post("/api/v1/calc/interpolar", json=payload_baja).status_code == 422

    payload_alta = _cargar_fixture()
    payload_alta["resolucionGrid"] = 201
    assert client.post("/api/v1/calc/interpolar", json=payload_alta).status_code == 422


def test_api_422_potencia_idw_invalida() -> None:
    payload_cero = _cargar_fixture()
    payload_cero["potenciaIdw"] = 0.0
    assert client.post("/api/v1/calc/interpolar", json=payload_cero).status_code == 422

    payload_alta = _cargar_fixture()
    payload_alta["potenciaIdw"] = 6.5
    assert client.post("/api/v1/calc/interpolar", json=payload_alta).status_code == 422


def test_api_422_fecha_invalida() -> None:
    payload = _cargar_fixture()
    payload["fechaHora"] = "no-es-una-fecha-iso"
    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 422


def test_api_422_variograma_invalido() -> None:
    payload = _cargar_fixture()
    payload["variograma"] = "lineal"
    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 422


def test_api_422_bbox_invalido() -> None:
    payload = _cargar_fixture()
    payload["bbox"] = {
        "minLat": 19.5,
        "maxLat": 19.3,
        "minLon": -99.2,
        "maxLon": -99.0,
    }
    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 422


def test_api_422_mas_de_500_estaciones() -> None:
    payload = _cargar_fixture()
    payload["estaciones"] = [
        {
            "estacionId": f"EST-{i}",
            "codigo": f"EST-{i}",
            "latitud": 19.0 + (i // 25) * 0.01,
            "longitud": -99.5 + (i % 25) * 0.01,
            "elevacionMsnm": 2240.0,
            "valorReal": 20.0,
        }
        for i in range(501)
    ]
    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 422


def test_api_smoke_200x200() -> None:
    payload = _cargar_fixture()
    payload["resolucionGrid"] = 200
    payload["metodo"] = "IDW"

    resp = client.post("/api/v1/calc/interpolar", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["filas"] == 200
    assert data["columnas"] == 200
    assert len(data["celdas"]) == 40_000
