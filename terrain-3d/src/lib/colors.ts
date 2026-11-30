import type { ColorStop } from "../types";

export function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  const intVal = parseInt(clean, 16);
  const r = ((intVal >> 16) & 255) / 255;
  const g = ((intVal >> 8) & 255) / 255;
  const b = (intVal & 255) / 255;
  return [r, g, b];
}

export function rgb01ToHex(rgb: [number, number, number]): string {
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${toByte(rgb[0])}${toByte(rgb[1])}${toByte(rgb[2])}`;
}

/** Paleta natural de elevación (5 paradas: valle, olivo, arena, marrón, nieve). */
export const ELEVATION_COLOR_STOPS: readonly ColorStop[] = [
  { t: 0.0, hex: "#1B5E20", rgb: hexToRgb01("#1B5E20") },
  { t: 0.3, hex: "#6D8B3D", rgb: hexToRgb01("#6D8B3D") },
  { t: 0.55, hex: "#B8A265", rgb: hexToRgb01("#B8A265") },
  { t: 0.78, hex: "#8D6E63", rgb: hexToRgb01("#8D6E63") },
  { t: 1.0, hex: "#E8E4DC", rgb: hexToRgb01("#E8E4DC") },
];

/** Paleta de concentración tipo AQI (verde → amarillo → naranja → rojo → púrpura). */
export const CONTAMINATION_COLOR_STOPS: readonly ColorStop[] = [
  { t: 0.0, hex: "#00E400", rgb: hexToRgb01("#00E400") },
  { t: 0.25, hex: "#FFFF00", rgb: hexToRgb01("#FFFF00") },
  { t: 0.5, hex: "#FF7E00", rgb: hexToRgb01("#FF7E00") },
  { t: 0.75, hex: "#FF0000", rgb: hexToRgb01("#FF0000") },
  { t: 1.0, hex: "#8F3F97", rgb: hexToRgb01("#8F3F97") },
];

export const CONTAMINANT_UNITS: Record<string, string> = {
  "PM2.5": "µg/m³",
  PM10: "µg/m³",
  NO2: "ppb",
  SO2: "ppb",
  O3: "ppb",
  CO: "ppm",
};

export function getContaminantUnit(contaminante: string): string {
  return CONTAMINANT_UNITS[contaminante] ?? "µg/m³";
}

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
  return interpolateColorRamp(t, ELEVATION_COLOR_STOPS);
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

export function contaminationToRgb(
  valor: number,
  min: number,
  max: number,
  stops: readonly ColorStop[] = CONTAMINATION_COLOR_STOPS,
): [number, number, number] {
  const t = normalizeElevation(valor, min, max);
  return interpolateColorRamp(t, stops);
}

export function contaminationToHex(
  valor: number,
  min: number,
  max: number,
  stops: readonly ColorStop[] = CONTAMINATION_COLOR_STOPS,
): string {
  return rgb01ToHex(contaminationToRgb(valor, min, max, stops));
}

export function buildContaminationColors(
  valores: readonly number[] | Float32Array,
  min: number,
  max: number,
  stops: readonly ColorStop[] = CONTAMINATION_COLOR_STOPS,
): Float32Array {
  const colors = new Float32Array(valores.length * 3);

  for (let i = 0; i < valores.length; i++) {
    const [r, g, b] = contaminationToRgb(valores[i], min, max, stops);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  return colors;
}
