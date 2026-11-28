"""Pruebas de integración de la API FastAPI usando TestClient."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.repositories.dem_store import store

FIXTURES_DIR = Path(__file__).parent / "fixtures"
client = TestClient(app)


def test_health() -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "service": "calc-engine"}


def test_validar_coordenadas_valido_e_invalido() -> None:
    poligono = {
        "type": "Polygon",
        "coordinates": [
            [[-99.2, 19.3], [-99.0, 19.3], [-99.0, 19.5], [-99.2, 19.5], [-99.2, 19.3]]
        ],
    }
    resp_ok = client.post(
        "/api/v1/geo/validar-coordenadas",
        json={
            "latitud": 19.4326,
            "longitud": -99.1332,
            "elevacionMsnm": 2240,
            "poligono": poligono,
        },
    )
    assert resp_ok.status_code == 200
    data_ok = resp_ok.json()
    assert data_ok["valido"] is True
    assert data_ok["errores"] == []
    assert data_ok["dentroDeZona"] is True
    assert data_ok["areaKm2"] > 0

    # Punto fuera de rango -> 200 con valido: false
    resp_bad = client.post(
        "/api/v1/geo/validar-coordenadas",
        json={"latitud": 120.0, "longitud": -99.1332, "elevacionMsnm": 2240},
    )
    assert resp_bad.status_code == 200
    data_bad = resp_bad.json()
    assert data_bad["valido"] is False
    assert len(data_bad["errores"]) >= 1

    # Tipos incorrectos -> 422
    resp_422 = client.post(
        "/api/v1/geo/validar-coordenadas",
        json={"latitud": "no-es-numero", "longitud": -99.1332},
    )
    assert resp_422.status_code == 422


def test_crear_y_listar_zonas() -> None:
    store.clear_memory()
    poligono = {
        "type": "Polygon",
        "coordinates": [
            [[-99.2, 19.3], [-99.0, 19.3], [-99.0, 19.5], [-99.2, 19.5], [-99.2, 19.3]]
        ],
    }
    resp_post = client.post(
        "/api/v1/geo/zonas",
        json={"nombre": "Zona Centro", "descripcion": "Prueba", "poligono": poligono},
    )
    assert resp_post.status_code == 201
    creada = resp_post.json()
    assert creada["nombre"] == "Zona Centro"
    assert creada["areaKm2"] > 0
    assert creada["bbox"]["minLon"] == -99.2

    resp_get = client.get("/api/v1/geo/zonas")
    assert resp_get.status_code == 200
    zonas = resp_get.json()["zonas"]
    assert any(z["id"] == creada["id"] for z in zonas)


def test_importar_dem_asc_csv_json_y_malla_3d() -> None:
    for nombre_archivo in ("dem_valido.asc", "dem_con_header.csv", "dem_matriz.json"):
        contenido = (FIXTURES_DIR / nombre_archivo).read_bytes()
        resp = client.post(
            "/api/v1/dem/importar",
            files={"archivo": (nombre_archivo, contenido, "application/octet-stream")},
            data={"nombre": f"prueba-{nombre_archivo}"},
        )
        assert resp.status_code == 201, resp.text
        dem_data = resp.json()
        dem_id = dem_data["id"]

        resp_malla = client.get(f"/api/v1/dem/{dem_id}/malla-3d")
        assert resp_malla.status_code == 200
        malla = resp_malla.json()
        assert malla["id"] == dem_id
        assert len(malla["vertices"]) == malla["filas"] * malla["columnas"] * 3
        assert len(malla["indices"]) == (malla["filas"] - 1) * (malla["columnas"] - 1) * 6

    # Verificar recuperación desde disco si se limpia la caché en memoria
    ultimo_id = dem_id
    store.clear_memory()
    resp_disco = client.get(f"/api/v1/dem/{ultimo_id}/malla-3d")
    assert resp_disco.status_code == 200
    assert resp_disco.json()["id"] == ultimo_id


def test_malla_3d_id_inexistente_404() -> None:
    resp = client.get("/api/v1/dem/no-existe-12345/malla-3d")
    assert resp.status_code == 404


def test_importar_archivo_corrupto_422() -> None:
    resp = client.post(
        "/api/v1/dem/importar",
        files={"archivo": ("corrupto.asc", b"datos corruptos sin formato", "text/plain")},
    )
    assert resp.status_code == 422
    assert "detail" in resp.json()
