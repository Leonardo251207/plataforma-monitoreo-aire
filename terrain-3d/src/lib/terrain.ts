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
