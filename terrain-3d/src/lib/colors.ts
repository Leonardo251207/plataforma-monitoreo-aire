import type { ColorStop } from "../types";

export function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  const intVal = parseInt(clean, 16);
  const r = ((intVal >> 16) & 255) / 255;
  const g = ((intVal >> 8) & 255) / 255;
  const b = (intVal & 255) / 255;
  return [r, g, b];
}

export const ELEVATION_COLOR_STOPS: readonly ColorStop[] = [
  { t: 0.0, hex: "#2E7D32", rgb: hexToRgb01("#2E7D32") },
  { t: 0.35, hex: "#C8B560", rgb: hexToRgb01("#C8B560") },
  { t: 0.72, hex: "#A0522D", rgb: hexToRgb01("#A0522D") },
  { t: 1.0, hex: "#F5F5F5", rgb: hexToRgb01("#F5F5F5") },
];

export function normalizeElevation(
  elevacion: number,
  elevacionMin: number,
  elevacionMax: number,
): number {
  if (!Number.isFinite(elevacion)) {
    return 0;
  }
  const span = elevacionMax - elevacionMin;
  if (!Number.isFinite(span) || span <= 0) {
    return 0;
  }
  const raw = (elevacion - elevacionMin) / span;
  return Math.max(0, Math.min(1, raw));
}

export function interpolateColorRamp(
  t: number,
  stops: readonly ColorStop[] = ELEVATION_COLOR_STOPS,
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));

  if (clamped <= stops[0].t) {
    return [...stops[0].rgb];
  }
  const last = stops[stops.length - 1];
  if (clamped >= last.t) {
    return [...last.rgb];
  }

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (clamped >= a.t && clamped <= b.t) {
      const localT = b.t === a.t ? 0 : (clamped - a.t) / (b.t - a.t);
      return [
        a.rgb[0] + (b.rgb[0] - a.rgb[0]) * localT,
        a.rgb[1] + (b.rgb[1] - a.rgb[1]) * localT,
        a.rgb[2] + (b.rgb[2] - a.rgb[2]) * localT,
      ];
    }
  }

  return [...last.rgb];
}

export function elevationToRgb(
  elevacion: number,
  elevacionMin: number,
  elevacionMax: number,
): [number, number, number] {
  const t = normalizeElevation(elevacion, elevacionMin, elevacionMax);
  return interpolateColorRamp(t);
}

export function buildElevationColors(
  vertices: readonly number[],
  elevacionMin: number,
  elevacionMax: number,
): Float32Array {
  const vertexCount = Math.floor(vertices.length / 3);
  const colors = new Float32Array(vertexCount * 3);

  for (let i = 0; i < vertexCount; i++) {
    const elev = vertices[i * 3 + 2];
    const [r, g, b] = elevationToRgb(elev, elevacionMin, elevacionMax);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  return colors;
}
