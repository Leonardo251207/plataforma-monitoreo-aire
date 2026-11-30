export interface BBox {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

export interface DemImportResponse {
  id: string;
  nombre: string;
  formatoOrigen: string;
  filas: number;
  columnas: number;
  filasOriginales: number;
  columnasOriginales: number;
  bbox: BBox;
  resolucionM: number;
  elevacionMin: number;
  elevacionMax: number;
  malla: (number | null)[][];
  advertencias: string[];
  porcentajeDentroZona: number | null;
}

export interface Malla3DResponse {
  id: string;
  nombre: string;
  filas: number;
  columnas: number;
  bbox: BBox;
  resolucionM: number;
  elevacionMin: number;
  elevacionMax: number;
  vertices: number[];
  indices: number[];
}

export interface TerrainBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  height: number;
  radius: number;
}

export interface TerrainGeometryData {
  positions: Float32Array;
  indices: Uint32Array;
  colors: Float32Array;
  bounds: TerrainBounds;
  vertexCount: number;
  triangleCount: number;
}

export interface TerrainStats {
  nombre: string;
  filas: number;
  columnas: number;
  resolucionM: number;
  elevacionMin: number;
  elevacionMax: number;
  desnivel: number;
  bbox: BBox;
  vertexCount: number;
  triangleCount: number;
  anchoKm: number;
  altoKm: number;
}

export interface ColorStop {
  t: number;
  hex: string;
  rgb: [number, number, number];
}

// --- Tipos de interpolación espacial (T09) ---

export type Contaminante = "PM2.5" | "PM10" | "NO2" | "SO2" | "CO" | "O3";

export type MetodoInterpolacion = "IDW" | "KRIGING";

export type TipoVariograma = "spherical" | "exponential" | "gaussian";

export interface PuntoEstacion {
  estacionId: string;
  codigo?: string | null;
  latitud: number;
  longitud: number;
  elevacionMsnm: number;
  valorReal: number;
}

export interface InterpolacionRequest {
  zonaId?: string | null;
  contaminante: Contaminante;
  metodo: MetodoInterpolacion;
  fechaHora: string;
  resolucionGrid?: number;
  potenciaIdw?: number;
  variograma?: TipoVariograma;
  estaciones: PuntoEstacion[];
  bbox?: BBox;
}

export interface CeldaInterpolada {
  latitud: number;
  longitud: number;
  elevacionMsnm: number | null;
  valorEstimado: number;
  varianzaError: number | null;
  esEstimacion: true;
}

export interface PuntoMaximo {
  latitud: number;
  longitud: number;
  valor: number;
}

export interface EstadisticasInterpolacion {
  minimo: number;
  maximo: number;
  promedio: number;
  puntoMaximo: PuntoMaximo;
}

export interface ModeloVariograma {
  tipo: TipoVariograma | string;
  nugget: number;
  sill: number;
  rango: number;
  pares: number;
  ajustado: boolean;
}

export interface InterpolacionResponse {
  contaminante: Contaminante | string;
  metodo: MetodoInterpolacion;
  fechaHora: string;
  esEstimacion: true;
  estadisticas: EstadisticasInterpolacion;
  celdas: CeldaInterpolada[];
  bbox: BBox;
  filas: number;
  columnas: number;
  resolucionGrid: number;
  estacionesUsadas: number;
  modeloVariograma: ModeloVariograma | null;
  advertencias: string[];
}

// --- Tipos de capas 3D y superposición (T13) ---

export interface EstacionOverlay {
  estacion: PuntoEstacion;
  /** Posición local en metros (relativa al centro de la malla 3D, sin exageración vertical). */
  x: number;
  y: number;
  z: number;
  /** Elevación muestreada del DEM (o elevacionMsnm si cae fuera del bbox). */
  elevacionBase: number;
  /** Color RGB normalizado [0, 1] según la paleta de contaminación. */
  colorRgb: [number, number, number];
  /** Color hexadecimal según la paleta de contaminación. */
  colorHex: string;
}

export interface CapaContaminacion {
  grid: number[][];
  bbox: BBox;
  filas: number;
  columnas: number;
  min: number;
  max: number;
  uvs: Float32Array;
  textureData: Uint8Array;
}

export interface CeldaHoverInfo {
  latitud: number;
  longitud: number;
  contaminante: string;
  valorEstimado: number;
  varianzaError: number | null;
  esEstimacion: true;
  unidad: string;
}

export interface Terrain3DOverlayProps {
  interpolacion?: InterpolacionResponse | null;
  estaciones?: PuntoEstacion[] | null;
  mostrarContaminacion?: boolean;
  mostrarEstaciones?: boolean;
  opacidadContaminacion?: number;
  mostrarHillshade?: boolean;
  mostrarTextura?: boolean;
  onEstacionClick?: (estacion: PuntoEstacion) => void;
  onCeldaHover?: (info: CeldaHoverInfo | null) => void;
}
