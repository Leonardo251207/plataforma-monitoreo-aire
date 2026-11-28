"""Pruebas unitarias para parsers DEM (ASC, CSV, JSON, GeoTIFF), downsample y triangulación."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest
import rasterio
from rasterio.transform import from_bounds

from app.schemas.geo import BBox
from app.services.dem_parser import DemValidationError, procesar_dem
from app.services.malla import downsample_matriz, generar_malla_3d

FIXTURES_DIR = Path(__file__).parent / "fixtures"


def test_parse_asc_5x5_min_max_conocidos() -> None:
    contenido = (FIXTURES_DIR / "dem_valido.asc").read_bytes()
    res = procesar_dem(contenido, "dem_valido.asc")
    assert res.formatoOrigen == "asc"
    assert res.filas == 5
    assert res.columnas == 5
    assert res.filasOriginales == 5
    assert res.columnasOriginales == 5
    assert res.elevacionMin == 2200.0
    assert res.elevacionMax == 2224.0
    assert res.advertencias == []
    assert res.resolucionM > 0


def test_parse_asc_nodata_parcial_relleno_y_advertencia() -> None:
    contenido = (FIXTURES_DIR / "dem_nodata_parcial.asc").read_bytes()
    res = procesar_dem(contenido, "dem_nodata_parcial.asc")
    assert res.filas == 5
    assert res.columnas == 5
    assert any("NODATA rellenado en 2 celdas" in adv for adv in res.advertencias)
    for fila in res.malla:
        assert all(v is not None for v in fila)


def test_parse_asc_nodata_excesivo_falla() -> None:
    contenido = (FIXTURES_DIR / "dem_nodata_excesivo.asc").read_bytes()
    with pytest.raises(DemValidationError, match="NODATA"):
        procesar_dem(contenido, "dem_nodata_excesivo.asc")


def test_importar_dem_con_poligono_enmascara_y_porcentaje() -> None:
    contenido = (FIXTURES_DIR / "dem_valido.asc").read_bytes()
    poligono = {
        "type": "Polygon",
        "coordinates": [
            [[-99.2, 19.3], [-99.1, 19.3], [-99.1, 19.4], [-99.2, 19.4], [-99.2, 19.3]]
        ],
    }
    res = procesar_dem(contenido, "dem_valido.asc", poligono_raw=poligono)
    assert res.porcentajeDentroZona is not None
    assert 10.0 <= res.porcentajeDentroZona < 100.0
    # Las celdas fuera de la zona quedan enmascaradas como None.
    assert any(v is None for fila in res.malla for v in fila)
    assert any(v is not None for fila in res.malla for v in fila)


def test_parse_csv_con_y_sin_header() -> None:
    res_con = procesar_dem(
        (FIXTURES_DIR / "dem_con_header.csv").read_bytes(),
        "dem_con_header.csv",
    )
    assert res_con.formatoOrigen == "csv"
    assert res_con.filas == 3
    assert res_con.columnas == 3
    assert res_con.elevacionMin == 2200.0
    assert res_con.elevacionMax == 2280.0

    res_sin = procesar_dem(
        (FIXTURES_DIR / "dem_sin_header.csv").read_bytes(),
        "dem_sin_header.csv",
    )
    assert res_sin.filas == 2
    assert res_sin.columnas == 2
    assert res_sin.elevacionMin == 2200.0
    assert res_sin.elevacionMax == 2230.0


def test_parse_json_matriz_y_puntos() -> None:
    res_matriz = procesar_dem(
        (FIXTURES_DIR / "dem_matriz.json").read_bytes(),
        "dem_matriz.json",
    )
    assert res_matriz.formatoOrigen == "json"
    assert res_matriz.filas == 3
    assert res_matriz.columnas == 3
    assert res_matriz.elevacionMin == 2200.0
    assert res_matriz.elevacionMax == 2280.0

    res_puntos = procesar_dem(
        (FIXTURES_DIR / "dem_puntos.json").read_bytes(),
        "dem_puntos.json",
    )
    assert res_puntos.formatoOrigen == "json"
    assert res_puntos.filas >= 2
    assert res_puntos.columnas >= 2
    assert res_puntos.elevacionMin >= 2200.0
    assert res_puntos.elevacionMax <= 2250.0


def test_parse_geotiff_wgs84_y_sin_crs(tmp_path: Path) -> None:
    tif_path = tmp_path / "terreno.tif"
    datos = np.arange(2200, 2225, dtype=np.float32).reshape((5, 5))
    transform = from_bounds(-99.2, 19.3, -99.0, 19.5, 5, 5)
    with rasterio.open(
        tif_path,
        "w",
        driver="GTiff",
        height=5,
        width=5,
        count=1,
        dtype="float32",
        crs="EPSG:4326",
        transform=transform,
        nodata=-9999.0,
    ) as dst:
        dst.write(datos, 1)

    res = procesar_dem(tif_path.read_bytes(), "terreno.tif")
    assert res.formatoOrigen == "geotiff"
    assert res.filas == 5
    assert res.columnas == 5
    assert res.elevacionMin == 2200.0
    assert res.elevacionMax == 2224.0

    # GeoTIFF sin CRS sin parámetro crs -> error controlado
    tif_no_crs = tmp_path / "sin_crs.tif"
    with rasterio.open(
        tif_no_crs,
        "w",
        driver="GTiff",
        height=4,
        width=4,
        count=1,
        dtype="float32",
        transform=from_bounds(-99.2, 19.3, -99.0, 19.5, 4, 4),
    ) as dst:
        dst.write(np.full((4, 4), 2200.0, dtype=np.float32), 1)

    with pytest.raises(DemValidationError, match="CRS"):
        procesar_dem(tif_no_crs.read_bytes(), "sin_crs.tif")

    # Con CRS explícito sí funciona
    res_con_crs = procesar_dem(tif_no_crs.read_bytes(), "sin_crs.tif", crs="EPSG:4326")
    assert res_con_crs.filas == 4
    assert res_con_crs.columnas == 4


def test_matriz_inconsistente_y_archivo_corrupto() -> None:
    json_inconsistente = (
        b'{"bbox":{"minLon":-99.2,"minLat":19.3,"maxLon":-99.0,"maxLat":19.5},'
        b'"elevaciones":[[2200,2201,2202],[2203,2204]]}'
    )
    with pytest.raises(DemValidationError, match="rectangular"):
        procesar_dem(json_inconsistente, "roto.json")

    with pytest.raises(DemValidationError):
        procesar_dem(b"esto no es un dem valido en absoluto", "corrupto.asc")


def test_downsample_1000x1000_a_max_200() -> None:
    matriz = np.linspace(2000.0, 3000.0, 1000 * 1000, dtype=np.float64).reshape((1000, 1000))
    reducida = downsample_matriz(matriz, max_celdas=200)
    assert reducida.shape == (200, 200)
    assert reducida.shape[0] <= 200
    assert reducida.shape[1] <= 200
    assert np.isclose(np.min(reducida), 2000.0, atol=5.0)
    assert np.isclose(np.max(reducida), 3000.0, atol=5.0)


def test_triangulacion_vertices_e_indices() -> None:
    malla = [
        [2200.0, 2201.0, 2202.0],
        [2203.0, 2204.0, 2205.0],
        [2206.0, 2207.0, 2208.0],
    ]
    bbox = BBox(minLon=-99.2, minLat=19.3, maxLon=-99.0, maxLat=19.5)
    vertices, indices = generar_malla_3d(malla, bbox)

    # 3x3 = 9 vértices * 3 coordenadas = 27 floats
    assert len(vertices) == 9 * 3
    # (3-1)*(3-1) = 4 celdas * 2 triángulos * 3 índices = 24 ints
    assert len(indices) == 4 * 2 * 3
    # Primer vértice es esquina noroeste (minLon, maxLat, malla[0][0])
    assert vertices[0] == -99.2
    assert vertices[1] == 19.5
    assert vertices[2] == 2200.0
    assert max(indices) == 8
    assert min(indices) == 0
