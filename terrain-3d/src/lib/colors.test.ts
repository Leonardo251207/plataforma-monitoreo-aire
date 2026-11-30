import { describe, expect, it } from "vitest";
import {
  buildElevationColors,
  ELEVATION_COLOR_STOPS,
  elevationToRgb,
  normalizeElevation,
} from "./colors";

describe("normalizeElevation", () => {
  it("normaliza valores en min, punto medio y max", () => {
    expect(normalizeElevation(2235, 2235, 3125)).toBe(0);
    expect(normalizeElevation(2680, 2235, 3125)).toBeCloseTo(0.5, 6);
    expect(normalizeElevation(3125, 2235, 3125)).toBe(1);
  });

  it("evita división por cero cuando min === max", () => {
    const t = normalizeElevation(2500, 2500, 2500);
    expect(Number.isFinite(t)).toBe(true);
    expect(t).toBe(0);
  });

  it("acota valores fuera de rango a [0, 1]", () => {
    expect(normalizeElevation(1000, 2235, 3125)).toBe(0);
    expect(normalizeElevation(5000, 2235, 3125)).toBe(1);
  });
});

describe("elevationToRgb", () => {
  it("devuelve el color inicial en min y el final en max", () => {
    const minRgb = elevationToRgb(2235, 2235, 3125);
    const maxRgb = elevationToRgb(3125, 2235, 3125);

    expect(minRgb[0]).toBeCloseTo(ELEVATION_COLOR_STOPS[0].rgb[0], 4);
    expect(minRgb[1]).toBeCloseTo(ELEVATION_COLOR_STOPS[0].rgb[1], 4);
    expect(minRgb[2]).toBeCloseTo(ELEVATION_COLOR_STOPS[0].rgb[2], 4);

    const last = ELEVATION_COLOR_STOPS[ELEVATION_COLOR_STOPS.length - 1];
    expect(maxRgb[0]).toBeCloseTo(last.rgb[0], 4);
    expect(maxRgb[1]).toBeCloseTo(last.rgb[1], 4);
    expect(maxRgb[2]).toBeCloseTo(last.rgb[2], 4);
  });

  it("interpola un color válido en el punto medio", () => {
    const midRgb = elevationToRgb(2680, 2235, 3125);
    for (const channel of midRgb) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    // En t=0.5 está entre #C8B560 (amarillo) y #A0522D (marrón)
    expect(midRgb[0]).toBeGreaterThan(midRgb[2]);
  });

  it("construye colores para un arreglo plano de vértices sin NaN cuando min === max", () => {
    const vertices = [-99.2, 19.5, 2240, -99.1, 19.4, 2240];
    const colors = buildElevationColors(vertices, 2240, 2240);

    expect(colors.length).toBe(6);
    for (const v of colors) {
      expect(Number.isFinite(v)).toBe(true);
    }
  });
});
