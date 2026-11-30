import type { Malla3DResponse } from "../types";
import { METERS_PER_DEG_LAT } from "./terrain";

const HILLSHADE_MIN = 0.6;
const HILLSHADE_MAX = 1.12;
const FLAT_EPSILON = 1e-6;

/**
 * Calcula un factor de sombreado topográfico (hillshade) por vértice mediante
 * diferencias finitas sobre la malla DEM (filas × columnas, norte→sur).
 * Normaliza el producto punto contra el rango real [min, max] del terreno
 * mapeándolo a [0.6, 1.12] (dentro del rango público [0.55, 1.15]).
 * Si el terreno es plano (max - min < 1e-6), devuelve un factor uniforme de 1.0.
 */
export function buildHillshade(
  malla: Malla3DResponse,
  azimuthDeg = 315,
  altitudeDeg = 45,
): Float32Array {
  const { filas, columnas, vertices, bbox } = malla;
  const vertexCount = Math.floor(vertices.length / 3);
  const factors = new Float32Array(vertexCount);

  if (vertexCount === 0) {
    return factors;
  }

  if (filas < 2 || columnas < 2 || vertexCount < filas * columnas) {
    factors.fill(1.0);
    return factors;
  }

  const lat0 = (bbox.minLat + bbox.maxLat) / 2;
  const mPorGradoLon = METERS_PER_DEG_LAT * Math.cos((lat0 * Math.PI) / 180);
  const dx = Math.max(
    ((bbox.maxLon - bbox.minLon) * mPorGradoLon) / (columnas - 1),
    1e-3,
  );
  const dz = Math.max(
    ((bbox.maxLat - bbox.minLat) * METERS_PER_DEG_LAT) / (filas - 1),
    1e-3,
  );

  // Dirección de luz en marco local (+X este, +Y arriba, +Z sur)
  const azRad = (azimuthDeg * Math.PI) / 180;
  const altRad = (altitudeDeg * Math.PI) / 180;
  const cosAlt = Math.cos(altRad);
  const lx = cosAlt * Math.sin(azRad);
  const ly = Math.sin(altRad);
  const lz = -cosAlt * Math.cos(azRad);

  const elevAt = (r: number, c: number) => vertices[(r * columnas + c) * 3 + 2];

  const dots = new Float32Array(filas * columnas);
  let minDot = Infinity;
  let maxDot = -Infinity;

  for (let r = 0; r < filas; r++) {
    const rPrev = Math.max(r - 1, 0);
    const rNext = Math.min(r + 1, filas - 1);
    const spanZ = (rNext - rPrev) * dz;

    for (let c = 0; c < columnas; c++) {
      const cPrev = Math.max(c - 1, 0);
      const cNext = Math.min(c + 1, columnas - 1);
      const spanX = (cNext - cPrev) * dx;

      const dzdx = (elevAt(r, cNext) - elevAt(r, cPrev)) / spanX;
      const dzdz = (elevAt(rNext, c) - elevAt(rPrev, c)) / spanZ;

      // Normal unitaria hacia arriba: (-dzdx, 1, -dzdz)
      const invLen = 1 / Math.hypot(-dzdx, 1, -dzdz);
      const nx = -dzdx * invLen;
      const ny = invLen;
      const nz = -dzdz * invLen;

      const dot = nx * lx + ny * ly + nz * lz;
      const idx = r * columnas + c;
      dots[idx] = dot;
      if (dot < minDot) minDot = dot;
      if (dot > maxDot) maxDot = dot;
    }
  }

  const span = maxDot - minDot;
  if (!Number.isFinite(span) || span < FLAT_EPSILON) {
    factors.fill(1.0);
    return factors;
  }

  const range = HILLSHADE_MAX - HILLSHADE_MIN;
  for (let i = 0; i < dots.length; i++) {
    const t = (dots[i] - minDot) / span;
    factors[i] = HILLSHADE_MIN + t * range;
  }

  return factors;
}

/**
 * Aplica un arreglo de factores hillshade a un buffer RGB por vértice.
 */
export function applyHillshadeToColors(
  baseColors: Float32Array,
  hillshade: Float32Array,
): Float32Array {
  const result = new Float32Array(baseColors.length);
  const count = Math.min(Math.floor(baseColors.length / 3), hillshade.length);

  for (let i = 0; i < count; i++) {
    const f = hillshade[i];
    result[i * 3] = Math.max(0, Math.min(1, baseColors[i * 3] * f));
    result[i * 3 + 1] = Math.max(0, Math.min(1, baseColors[i * 3 + 1] * f));
    result[i * 3 + 2] = Math.max(0, Math.min(1, baseColors[i * 3 + 2] * f));
  }

  return result;
}
