import type {
  BBox,
  ColorStop,
  EstacionOverlay,
  InterpolacionResponse,
  Malla3DResponse,
  PuntoEstacion,
} from "../types";
import {
  CONTAMINATION_COLOR_STOPS,
  contaminationToHex,
  contaminationToRgb,
} from "./colors";
import {
  computeTerrainCenter,
  projectLonLatToMeters,
  sampleDemElevation,
} from "./terrain";

export { sampleDemElevation };

/**
 * Valida la longitud de `celdas` y devuelve la matriz `filas × columnas`
 * (norte→sur, oeste→este) con los valores estimados.
 */
export function buildContaminationGrid(
  response: InterpolacionResponse,
): number[][] {
  const expected = response.filas * response.columnas;
  if (response.filas <= 0 || response.columnas <= 0) {
    throw new Error(
      `Dimensiones de grilla inválidas: ${response.filas}×${response.columnas}.`,
    );
  }
  if (response.celdas.length !== expected) {
    throw new Error(
      `Cantidad de celdas inconsistente: se esperaban ${expected} (${response.filas}×${response.columnas}), pero se recibieron ${response.celdas.length}.`,
    );
  }

  const grid: number[][] = [];
  for (let r = 0; r < response.filas; r++) {
    const row: number[] = new Array<number>(response.columnas);
    const offset = r * response.columnas;
    for (let c = 0; c < response.columnas; c++) {
      row[c] = response.celdas[offset + c].valorEstimado;
    }
    grid.push(row);
  }

  return grid;
}

/**
 * Calcula coordenadas UV por vértice del terreno para drapear la textura de concentración.
 * v = 0 en el norte (fila 0) y v = 1 en el sur; u = 0 en el oeste y u = 1 en el este.
 */
export function buildOverlayUvs(
  malla: Malla3DResponse,
  bbox: BBox,
): Float32Array {
  const vertexCount = Math.floor(malla.vertices.length / 3);
  const uvs = new Float32Array(vertexCount * 2);

  const lonSpan = bbox.maxLon - bbox.minLon;
  const latSpan = bbox.maxLat - bbox.minLat;

  for (let i = 0; i < vertexCount; i++) {
    const lon = malla.vertices[i * 3];
    const lat = malla.vertices[i * 3 + 1];

    const rawU = lonSpan > 0 ? (lon - bbox.minLon) / lonSpan : 0;
    const rawV = latSpan > 0 ? (bbox.maxLat - lat) / latSpan : 0;

    uvs[i * 2] = Math.max(0, Math.min(1, rawU));
    uvs[i * 2 + 1] = Math.max(0, Math.min(1, rawV));
  }

  return uvs;
}

/**
 * Construye el buffer RGBA (Uint8Array) de la textura de concentración.
 * Fila 0 = norte, alfa = 255 (la opacidad se controla en el material).
 */
export function buildContaminationTextureData(
  response: InterpolacionResponse,
  stops: readonly ColorStop[] = CONTAMINATION_COLOR_STOPS,
): { data: Uint8Array; width: number; height: number } {
  const expected = response.filas * response.columnas;
  if (response.filas <= 0 || response.columnas <= 0) {
    throw new Error(
      `Dimensiones de textura inválidas: ${response.filas}×${response.columnas}.`,
    );
  }
  if (response.celdas.length !== expected) {
    throw new Error(
      `Cantidad de celdas inconsistente para la textura: se esperaban ${expected}, se recibieron ${response.celdas.length}.`,
    );
  }

  const width = response.columnas;
  const height = response.filas;
  const data = new Uint8Array(width * height * 4);
  const minVal = response.estadisticas.minimo;
  const maxVal = response.estadisticas.maximo;

  for (let i = 0; i < expected; i++) {
    const valor = response.celdas[i].valorEstimado;
    const [r, g, b] = contaminationToRgb(valor, minVal, maxVal, stops);
    const idx = i * 4;
    data[idx] = Math.round(r * 255);
    data[idx + 1] = Math.round(g * 255);
    data[idx + 2] = Math.round(b * 255);
    data[idx + 3] = 255;
  }

  return { data, width, height };
}

/**
 * Muestrea bilinealmente el valor estimado y la varianza de error en `(lat, lon)`.
 * Devuelve `null` si el punto cae fuera del bbox de la interpolación.
 */
export function sampleGridAt(
  lat: number,
  lon: number,
  response: InterpolacionResponse,
): { valor: number; varianza: number | null } | null {
  const { bbox, filas, columnas, celdas } = response;
  if (
    filas <= 0 ||
    columnas <= 0 ||
    celdas.length !== filas * columnas
  ) {
    return null;
  }

  if (
    lat < bbox.minLat ||
    lat > bbox.maxLat ||
    lon < bbox.minLon ||
    lon > bbox.maxLon
  ) {
    return null;
  }

  const lonSpan = bbox.maxLon - bbox.minLon;
  const latSpan = bbox.maxLat - bbox.minLat;

  const u = lonSpan > 0 ? Math.max(0, Math.min(1, (lon - bbox.minLon) / lonSpan)) : 0;
  const v = latSpan > 0 ? Math.max(0, Math.min(1, (bbox.maxLat - lat) / latSpan)) : 0;

  const colF = u * Math.max(columnas - 1, 0);
  const rowF = v * Math.max(filas - 1, 0);

  const c0 = Math.floor(colF);
  const r0 = Math.floor(rowF);
  const c1 = Math.min(c0 + 1, columnas - 1);
  const r1 = Math.min(r0 + 1, filas - 1);

  const tx = colF - c0;
  const ty = rowF - r0;

  const cell00 = celdas[r0 * columnas + c0];
  const cell10 = celdas[r0 * columnas + c1];
  const cell01 = celdas[r1 * columnas + c0];
  const cell11 = celdas[r1 * columnas + c1];

  const topVal =
    cell00.valorEstimado + (cell10.valorEstimado - cell00.valorEstimado) * tx;
  const bottomVal =
    cell01.valorEstimado + (cell11.valorEstimado - cell01.valorEstimado) * tx;
  const valor = topVal + (bottomVal - topVal) * ty;

  let varianza: number | null = null;
  if (
    cell00.varianzaError !== null &&
    cell10.varianzaError !== null &&
    cell01.varianzaError !== null &&
    cell11.varianzaError !== null
  ) {
    const topVar =
      cell00.varianzaError + (cell10.varianzaError - cell00.varianzaError) * tx;
    const bottomVar =
      cell01.varianzaError + (cell11.varianzaError - cell01.varianzaError) * tx;
    varianza = topVar + (bottomVar - topVar) * ty;
  }

  return { valor, varianza };
}

/**
 * Construye los marcadores 3D de estaciones alineados con el terreno centrado.
 * Si una estación cae fuera del bbox del DEM, utiliza su `elevacionMsnm`.
 */
export function buildStationMarkers(
  malla: Malla3DResponse,
  estaciones: readonly PuntoEstacion[],
  response?: InterpolacionResponse | null,
  offset = 0,
): EstacionOverlay[] {
  if (estaciones.length === 0) {
    return [];
  }

  const center = computeTerrainCenter(malla);

  let minVal: number;
  let maxVal: number;
  if (response) {
    minVal = response.estadisticas.minimo;
    maxVal = response.estadisticas.maximo;
  } else {
    minVal = Infinity;
    maxVal = -Infinity;
    for (const est of estaciones) {
      if (est.valorReal < minVal) minVal = est.valorReal;
      if (est.valorReal > maxVal) maxVal = est.valorReal;
    }
  }

  const { bbox } = malla;

  return estaciones.map((estacion) => {
    const insideDem =
      estacion.latitud >= bbox.minLat &&
      estacion.latitud <= bbox.maxLat &&
      estacion.longitud >= bbox.minLon &&
      estacion.longitud <= bbox.maxLon;

    const elevacionBase = insideDem
      ? sampleDemElevation(malla, estacion.latitud, estacion.longitud)
      : estacion.elevacionMsnm;

    const projected = projectLonLatToMeters(
      estacion.longitud,
      estacion.latitud,
      elevacionBase + offset,
      bbox,
    );

    const colorRgb = contaminationToRgb(estacion.valorReal, minVal, maxVal);
    const colorHex = contaminationToHex(estacion.valorReal, minVal, maxVal);

    return {
      estacion,
      x: projected.x - center.x,
      y: projected.y - center.y,
      z: projected.z - center.z,
      elevacionBase,
      colorRgb,
      colorHex,
    };
  });
}
