import type {
  BBox,
  Malla3DResponse,
  TerrainBounds,
  TerrainGeometryData,
  TerrainStats,
} from "../types";
import { buildElevationColors } from "./colors";

export const METERS_PER_DEG_LAT = 111_320;

export interface LocalPoint3D {
  x: number;
  y: number;
  z: number;
}

export function projectLonLatToMeters(
  lon: number,
  lat: number,
  elevacion: number,
  bbox: BBox,
): LocalPoint3D {
  const lat0 = (bbox.minLat + bbox.maxLat) / 2;
  const lon0 = (bbox.minLon + bbox.maxLon) / 2;
  const mPorGradoLon = METERS_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180);

  return {
    x: (lon - lon0) * mPorGradoLon,
    y: elevacion,
    z: -(lat - lat0) * METERS_PER_DEG_LAT,
  };
}

/**
 * Invierte la proyección local en metros a coordenadas geográficas (lat, lon).
 * Si la malla fue centrada con `computeTerrainCenter`, pásalo para compensar el origen.
 */
export function unprojectMetersToLonLat(
  x: number,
  z: number,
  bbox: BBox,
  center?: { x: number; z: number },
): { lat: number; lon: number } {
  const lat0 = (bbox.minLat + bbox.maxLat) / 2;
  const lon0 = (bbox.minLon + bbox.maxLon) / 2;
  const mPorGradoLon = METERS_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180);

  const worldX = x + (center?.x ?? 0);
  const worldZ = z + (center?.z ?? 0);

  return {
    lon: mPorGradoLon !== 0 ? lon0 + worldX / mPorGradoLon : lon0,
    lat: lat0 - worldZ / METERS_PER_DEG_LAT,
  };
}

/**
 * Calcula el centroide geométrico usado para centrar la malla en (0, 0, 0).
 */
export function computeTerrainCenter(malla: Malla3DResponse): LocalPoint3D {
  const vertexCount = Math.floor(malla.vertices.length / 3);
  if (vertexCount === 0) {
    return { x: 0, y: 0, z: 0 };
  }

  const lat0 = (malla.bbox.minLat + malla.bbox.maxLat) / 2;
  const lon0 = (malla.bbox.minLon + malla.bbox.maxLon) / 2;
  const mPorGradoLon = METERS_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < vertexCount; i++) {
    const lon = malla.vertices[i * 3];
    const lat = malla.vertices[i * 3 + 1];
    const elev = malla.vertices[i * 3 + 2];

    const x = (lon - lon0) * mPorGradoLon;
    const y = elev;
    const z = -(lat - lat0) * METERS_PER_DEG_LAT;

    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    z: (minZ + maxZ) / 2,
  };
}

/**
 * Muestreo bilineal de elevación sobre la matriz implícita de `malla.vertices`
 * (orden norte→sur, oeste→este). Acota a los bordes si el punto cae fuera.
 */
export function sampleDemElevation(
  malla: Malla3DResponse,
  lat: number,
  lon: number,
): number {
  const { filas, columnas, vertices, bbox } = malla;
  if (
    filas <= 0 ||
    columnas <= 0 ||
    vertices.length < filas * columnas * 3
  ) {
    return 0;
  }

  const lonSpan = bbox.maxLon - bbox.minLon;
  const latSpan = bbox.maxLat - bbox.minLat;

  const u =
    lonSpan > 0
      ? Math.max(0, Math.min(1, (lon - bbox.minLon) / lonSpan))
      : 0;
  const v =
    latSpan > 0
      ? Math.max(0, Math.min(1, (bbox.maxLat - lat) / latSpan))
      : 0;

  const colF = u * Math.max(columnas - 1, 0);
  const rowF = v * Math.max(filas - 1, 0);

  const c0 = Math.floor(colF);
  const r0 = Math.floor(rowF);
  const c1 = Math.min(c0 + 1, columnas - 1);
  const r1 = Math.min(r0 + 1, filas - 1);

  const tx = colF - c0;
  const ty = rowF - r0;

  const z00 = vertices[(r0 * columnas + c0) * 3 + 2];
  const z10 = vertices[(r0 * columnas + c1) * 3 + 2];
  const z01 = vertices[(r1 * columnas + c0) * 3 + 2];
  const z11 = vertices[(r1 * columnas + c1) * 3 + 2];

  const top = z00 + (z10 - z00) * tx;
  const bottom = z01 + (z11 - z01) * tx;
  return top + (bottom - top) * ty;
}

export function computeBounds(positions: Float32Array): TerrainBounds {
  const vertexCount = Math.floor(positions.length / 3);
  if (vertexCount === 0) {
    return {
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
      minZ: 0,
      maxZ: 0,
      width: 0,
      depth: 0,
      height: 0,
      radius: 0,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < vertexCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];

    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const width = maxX - minX;
  const height = maxY - minY;
  const depth = maxZ - minZ;
  const radius = Math.hypot(width / 2, height / 2, depth / 2);

  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    width,
    depth,
    height,
    radius,
  };
}

export function buildTerrainGeometryData(
  malla: Malla3DResponse,
): TerrainGeometryData {
  const vertexCount = Math.floor(malla.vertices.length / 3);
  const positions = new Float32Array(vertexCount * 3);

  const lat0 = (malla.bbox.minLat + malla.bbox.maxLat) / 2;
  const lon0 = (malla.bbox.minLon + malla.bbox.maxLon) / 2;
  const mPorGradoLon = METERS_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < vertexCount; i++) {
    const lon = malla.vertices[i * 3];
    const lat = malla.vertices[i * 3 + 1];
    const elev = malla.vertices[i * 3 + 2];

    const x = (lon - lon0) * mPorGradoLon;
    const y = elev;
    const z = -(lat - lat0) * METERS_PER_DEG_LAT;

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  if (vertexCount > 0) {
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const centerZ = (minZ + maxZ) / 2;

    for (let i = 0; i < vertexCount; i++) {
      positions[i * 3] -= centerX;
      positions[i * 3 + 1] -= centerY;
      positions[i * 3 + 2] -= centerZ;
    }
  }

  const indices = new Uint32Array(malla.indices);
  const colors = buildElevationColors(
    malla.vertices,
    malla.elevacionMin,
    malla.elevacionMax,
  );
  const bounds = computeBounds(positions);

  return {
    positions,
    indices,
    colors,
    bounds,
    vertexCount,
    triangleCount: Math.floor(indices.length / 3),
  };
}

export function computeTerrainStats(
  malla: Malla3DResponse,
  bounds?: TerrainBounds,
): TerrainStats {
  const lat0 = (malla.bbox.minLat + malla.bbox.maxLat) / 2;
  const mPorGradoLon = METERS_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180);
  const widthM =
    bounds?.width ?? (malla.bbox.maxLon - malla.bbox.minLon) * mPorGradoLon;
  const depthM =
    bounds?.depth ?? (malla.bbox.maxLat - malla.bbox.minLat) * METERS_PER_DEG_LAT;

  return {
    nombre: malla.nombre,
    filas: malla.filas,
    columnas: malla.columnas,
    resolucionM: malla.resolucionM,
    elevacionMin: malla.elevacionMin,
    elevacionMax: malla.elevacionMax,
    desnivel: Number((malla.elevacionMax - malla.elevacionMin).toFixed(2)),
    bbox: malla.bbox,
    vertexCount: Math.floor(malla.vertices.length / 3),
    triangleCount: Math.floor(malla.indices.length / 3),
    anchoKm: Number((widthM / 1000).toFixed(2)),
    altoKm: Number((depthM / 1000).toFixed(2)),
  };
}
