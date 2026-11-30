"""Configuración y límites del motor de cálculo (T02)."""

from pathlib import Path

APP_TITLE = "Motor de Cálculo — Plataforma de Monitoreo de Contaminación del Aire"
APP_VERSION = "0.1.0"
SERVICE_NAME = "calc-engine"
API_PREFIX = "/api/v1"

DEFAULT_CRS = "EPSG:4326"

# Límites geográficos (WGS84)
LAT_MIN = -90.0
LAT_MAX = 90.0
LON_MIN = -180.0
LON_MAX = 180.0
ELEV_MIN = -500.0
ELEV_MAX = 9000.0

# Límites de seguridad para archivos DEM
MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024  # 25 MB
MAX_SOURCE_CELLS = 4_000_000
MAX_CSV_POINTS = 1_000_000
MIN_GRID_DIM = 2

MIN_MAX_CELDAS = 20
MAX_MAX_CELDAS = 400
DEFAULT_MAX_CELDAS = 200

MAX_NODATA_RATIO = 0.30
MIN_ZONE_COVERAGE_RATIO = 0.10

# Rutas de almacenamiento en disco
BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DEM_DATA_DIR = DATA_DIR / "dem"

# Constante aproximada metros por grado de latitud en WGS84
METERS_PER_DEG_LAT = 111_320.0

# Límites de interpolación espacial (T09)
MIN_ESTACIONES_INTERPOLACION = 1
MIN_ESTACIONES_KRIGING = 3
MAX_ESTACIONES_INTERPOLACION = 500

MIN_RESOLUCION_GRID = 10
MAX_RESOLUCION_GRID = 200
DEFAULT_RESOLUCION_GRID = 40

DEFAULT_POTENCIA_IDW = 2.0
MAX_POTENCIA_IDW = 6.0

GRID_PADDING_RATIO = 0.05
GRID_MIN_PADDING_DEG = 1e-3
GRID_CHUNK_SIZE = 4096
VARIOGRAMA_BINS = 12
