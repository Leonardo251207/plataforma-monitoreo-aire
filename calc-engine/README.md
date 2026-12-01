# Motor de Cálculo 3D e Interpolación (Ian)

Responsable: **Ian** (`T02`, `T05`, `T09`, `T13`, `T18`).

## Módulos
- **T02 (implementado):** Parser de archivos DEM (`asc`, `csv`/`xyz`, `json`, `geotiff`), validación geográfica (`lat/lon/m.s.n.m.`), delimitación por polígonos GeoJSON (`RF-01`, `RF-02.1`) y generación de malla triangulada 3D lista para `T05`.
- **T05:** Procesamiento y visualización de malla topográfica 3D (`RF-02.2–02.5`).
- **T09 (implementado):** Interpolación espacial **IDW** y **Kriging Ordinario** (`POST /api/v1/calc/interpolar`).
- **T13:** Superposición 3D de estaciones y concentraciones + sustento matemático.
- **T18:** Despliegue del motor en AWS EC2 con Docker + Caddy/HTTPS (ver [guía de despliegue](../docs/DESPLIEGUE_CALC_ENGINE_T18.md)).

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

## Despliegue en producción (T18)

El motor se despliega en una EC2 propia con Docker y HTTPS automático:

```bash
bash deploy/aws-ec2-deploy-t18.sh
```

- URL resultante: `https://calc.<ip>.sslip.io` (`/health`, `/docs`, `/api/v1/*`).
- Contenedores: `calc-engine` + `caddy`; volumen `calc_data` para los DEM.
- Variables: `DOMAIN` y `CORS_ORIGIN` en `deploy/calc-engine-https/.env`.
- Guía completa, integración con T19 y checklist de pruebas:
  [`docs/DESPLIEGUE_CALC_ENGINE_T18.md`](../docs/DESPLIEGUE_CALC_ENGINE_T18.md).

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

---

## T09 — Motor de Interpolación Espacial (IDW y Kriging Ordinario)

### Endpoint

```text
POST http://localhost:8000/api/v1/calc/interpolar
```

> **Nota sobre la ruta:** El motor utiliza `API_PREFIX = "/api/v1"` combinado con el router `"/calc"`. La URL oficial del servicio es `http://localhost:8000/api/v1/calc/interpolar`.

### Semántica de dato real vs. estimado (`esEstimacion`)

Toda respuesta del endpoint de interpolación marca explícitamente **`"esEstimacion": true`** tanto a nivel raíz como en cada celda de la malla. Los valores de `celdas[*].valorEstimado` son **estimaciones matemáticas** calculadas a partir de las lecturas reales (`estaciones[*].valorReal`) y nunca sustituyen mediciones oficiales de las estaciones.

### Ejemplos de Request

#### IDW

```json
{
  "zonaId": null,
  "contaminante": "PM2.5",
  "metodo": "IDW",
  "fechaHora": "2026-11-22T18:00:00Z",
  "resolucionGrid": 40,
  "potenciaIdw": 2.0,
  "variograma": "spherical",
  "estaciones": [
    {
      "estacionId": "SINAICA-SAC",
      "codigo": "SINAICA-SAC",
      "latitud": 19.3456,
      "longitud": -99.0094,
      "elevacionMsnm": 2245,
      "valorReal": 33.5
    }
  ],
  "bbox": {
    "minLat": 19.24,
    "maxLat": 19.56,
    "minLon": -99.26,
    "maxLon": -98.96
  }
}
```

#### KRIGING

```json
{
  "zonaId": null,
  "contaminante": "PM2.5",
  "metodo": "KRIGING",
  "fechaHora": "2026-11-22T18:00:00Z",
  "resolucionGrid": 40,
  "variograma": "spherical",
  "estaciones": [
    { "estacionId": "SINAICA-SAC", "latitud": 19.3456, "longitud": -99.0094, "elevacionMsnm": 2245, "valorReal": 33.5 },
    { "estacionId": "SINAICA-MER", "latitud": 19.4246, "longitud": -99.1196, "elevacionMsnm": 2240, "valorReal": 30.2 },
    { "estacionId": "SINAICA-XAL", "latitud": 19.5260, "longitud": -99.0824, "elevacionMsnm": 2248, "valorReal": 35.5 },
    { "estacionId": "SINAICA-TLA", "latitud": 19.5291, "longitud": -99.2046, "elevacionMsnm": 2285, "valorReal": 28.1 },
    { "estacionId": "SINAICA-PED", "latitud": 19.3251, "longitud": -99.2041, "elevacionMsnm": 2326, "valorReal": 22.0 },
    { "estacionId": "SINAICA-AJM", "latitud": 19.2722, "longitud": -99.2077, "elevacionMsnm": 2548, "valorReal": 13.4 }
  ]
}
```

### Ejemplo de Response (resumido)

```json
{
  "contaminante": "PM2.5",
  "metodo": "KRIGING",
  "fechaHora": "2026-11-22T18:00:00Z",
  "esEstimacion": true,
  "estadisticas": {
    "minimo": 13.4,
    "maximo": 35.5,
    "promedio": 27.14,
    "puntoMaximo": { "latitud": 19.526, "longitud": -99.0824, "valor": 35.5 }
  },
  "celdas": [
    {
      "latitud": 19.5419,
      "longitud": -99.2179,
      "elevacionMsnm": null,
      "valorEstimado": 28.41,
      "varianzaError": 18.23,
      "esEstimacion": true
    }
  ],
  "bbox": { "minLat": 19.2594, "maxLat": 19.5419, "minLon": -99.2205, "maxLon": -98.9966 },
  "filas": 40,
  "columnas": 40,
  "resolucionGrid": 40,
  "estacionesUsadas": 6,
  "modeloVariograma": {
    "tipo": "spherical",
    "nugget": 0.0,
    "sill": 54.12,
    "rango": 14820.5,
    "pares": 15,
    "ajustado": true
  },
  "advertencias": []
}
```

> Los valores numéricos del ejemplo son ilustrativos; dependen de las estaciones y del ajuste del variograma.

### Campos de extensión aditiva (sobre `contracts/calc_schemas.py`)

- **Request:** `bbox` (opcional) define explícitamente la extensión espacial de la malla.
- **Response:**
  - `bbox`: extensión geográfica efectivamente usada (`minLat`, `maxLat`, `minLon`, `maxLon`).
  - `filas` y `columnas`: dimensiones de la malla (`resolucionGrid × resolucionGrid`).
  - `resolucionGrid` y `estacionesUsadas`: metadatos de resolución y cantidad de estaciones procesadas.
  - `modeloVariograma`: parámetros del semivariograma (`tipo`, `nugget`, `sill`, `rango`, `pares`, `ajustado`); es `null` para IDW.
  - `advertencias`: avisos no fatales (p. ej. `zonaId` no encontrado, estaciones fuera del `bbox`, respaldo del variograma o celdas recortadas a `0.0`).

### Definición de la malla y orden de celdas

1. **Prioridad de extensión (`bbox`):** `request.bbox` → `zonaId` registrada en T02 (`store.list_zonas()`) → extensión de las estaciones con 5 % de margen sobre el lado mayor (mínimo `1e-3°`), recortada a WGS84.
2. **Centros de celda** (`filas = columnas = resolucionGrid`):
   - `lat_i = maxLat - (i + 0.5) * (maxLat - minLat) / filas`
   - `lon_j = minLon + (j + 0.5) * (maxLon - minLon) / columnas`
3. **Orden de `celdas`:** fila por fila, **norte → sur** y **oeste → este** (`len(celdas) == resolucionGrid²`).

### Fundamento matemático

- **Proyección local a metros:** `x = (lon - lon0) * cos(lat0) * 111320`, `y = (lat - lat0) * 111320`, centrada en el promedio de las estaciones.
- **IDW:** `w_i = 1 / d_i^p`, `z_hat(x0) = sum(w_i * z_i) / sum(w_i)`. Si `d_i < 1e-9 m`, retorna exactamente `z_i`.
- **Variograma empírico y modelos teóricos** (`c0 = nugget`, `c = sill`, `a = rango`, con `gamma(0) = 0`):
  - Empírico: `gamma(h) = 0.5 * (z_i - z_j)^2` agrupado en 12 bins y ajustado por mínimos cuadrados (`scipy.optimize.least_squares`) ponderando por `sqrt(pares_bin)`.
  - Esférico: `c0 + (c - c0) * (1.5*(h/a) - 0.5*(h/a)^3)` para `h < a`, y `c` para `h >= a`.
  - Exponencial: `c0 + (c - c0) * (1 - exp(-3*h/a))`.
  - Gaussiano: `c0 + (c - c0) * (1 - exp(-3*(h/a)^2))`.
- **Kriging Ordinario:** resuelve `[Gamma  1; 1^T  0] [w; mu] = [gamma_0; 1]` mediante una única factorización LU reutilizada en lotes de 4096 celdas (con respaldo `numpy.linalg.pinv` si la matriz es singular), obteniendo `z_hat = w^T z` (acotado `>= 0`) y `sigma^2 = max(0, w^T gamma_0 + mu)`.

### Límites y validaciones (`422 Unprocessable Entity`)

- `contaminante`: `PM2.5 | PM10 | NO2 | SO2 | CO | O3`.
- `metodo`: `IDW | KRIGING`.
- `fechaHora`: ISO 8601 válido (acepta `Z`).
- `resolucionGrid`: entero en `[10, 200]` (por defecto `40`).
- `potenciaIdw`: real en `(0, 6]` (por defecto `2.0`).
- `variograma`: `spherical | exponential | gaussian` (por defecto `spherical`).
- `estaciones`: `[1, 500]` para IDW y `[3, 500]` para KRIGING; `valorReal >= 0`; coordenadas únicas (8 decimales) y rangos WGS84/elevación válidos.
- `bbox`: `minLat < maxLat` y `minLon < maxLon` dentro de WGS84.

### Prueba rápida (PowerShell)

```powershell
$body = Get-Content tests\fixtures\estaciones_pm25.json -Raw
Invoke-RestMethod -Method Post `
  -Uri http://127.0.0.1:8000/api/v1/calc/interpolar `
  -ContentType "application/json" `
  -Body $body
```

### Integración con T11 y T13

- **T11 (Mapas 2D — Santos):** consume directamente `POST http://localhost:8000/api/v1/calc/interpolar` utilizando `filas`, `columnas`, `bbox` y el orden norte→sur / oeste→este de `celdas`.
- **T13 (Superposición 3D y sustento matemático — Leonardo/Ian):** reutiliza `modeloVariograma` y completará `celdas[*].elevacionMsnm` a partir del DEM.
