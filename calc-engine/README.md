# Motor de Cálculo 3D e Interpolación (Ian)

Responsable: **Ian** (`T02`, `T05`, `T09`, `T13`, `T18`).

## Módulos
- **T02 (implementado):** Parser de archivos DEM (`asc`, `csv`/`xyz`, `json`, `geotiff`), validación geográfica (`lat/lon/m.s.n.m.`), delimitación por polígonos GeoJSON (`RF-01`, `RF-02.1`) y generación de malla triangulada 3D lista para `T05`.
- **T05:** Procesamiento y visualización de malla topográfica 3D (`RF-02.2–02.5`).
- **T09:** Interpolación espacial **IDW** y **Kriging** (`POST /calc/interpolar`).
- **T13:** Superposición 3D de estaciones y concentraciones + sustento matemático.

## Instalación y arranque

Desde la raíz del repositorio (recomendado dentro de un entorno virtual en `calc-engine/.venv`):

```powershell
python -m venv calc-engine\.venv
calc-engine\.venv\Scripts\python.exe -m pip install -r calc-engine\requirements.txt
```

Arrancar el servicio en el puerto `8000` desde `calc-engine/`:

```powershell
cd calc-engine
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000
```

## Pruebas

Desde `calc-engine/`:

```powershell
.\.venv\Scripts\python.exe -m pytest tests -q
```

## Endpoints implementados (T02)

CRS por defecto: **WGS84 / EPSG:4326**.

### `GET /health`

```powershell
curl.exe -s http://localhost:8000/health
```

### `POST /api/v1/geo/validar-coordenadas`

```powershell
curl.exe -s -X POST http://localhost:8000/api/v1/geo/validar-coordenadas `
  -H "Content-Type: application/json" `
  -d "{\"latitud\":19.4326,\"longitud\":-99.1332,\"elevacionMsnm\":2240}"
```

### `POST /api/v1/geo/zonas` y `GET /api/v1/geo/zonas`

```powershell
curl.exe -s -X POST http://localhost:8000/api/v1/geo/zonas `
  -H "Content-Type: application/json" `
  -d "{\"nombre\":\"Zona Centro\",\"poligono\":{\"type\":\"Polygon\",\"coordinates\":[[[-99.2,19.3],[-99.0,19.3],[-99.0,19.5],[-99.2,19.5],[-99.2,19.3]]]}}"

curl.exe -s http://localhost:8000/api/v1/geo/zonas
```

### `POST /api/v1/dem/importar`

```powershell
curl.exe -s -X POST http://localhost:8000/api/v1/dem/importar `
  -F "archivo=@tests/fixtures/dem_valido.asc" `
  -F "nombre=demo"
```

### `GET /api/v1/dem/{id}/malla-3d`

```powershell
curl.exe -s http://localhost:8000/api/v1/dem/<ID>/malla-3d
```
