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
