import { describe, expect, it } from "vitest";
import {
  buildContaminationColors,
  buildElevationColors,
  CONTAMINATION_COLOR_STOPS,
  contaminationToHex,
  contaminationToRgb,
  ELEVATION_COLOR_STOPS,
  elevationToRgb,
  getContaminantUnit,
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
    // En t=0.5 está entre #6D8B3D (olivo) y #B8A265 (arena)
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

describe("paleta de contaminación", () => {
  it("devuelve verde en t=0, naranja en t=0.5 y púrpura en t=1", () => {
    const minRgb = contaminationToRgb(10, 10, 50);
    const midRgb = contaminationToRgb(30, 10, 50);
    const maxRgb = contaminationToRgb(50, 10, 50);

    expect(minRgb[0]).toBeCloseTo(CONTAMINATION_COLOR_STOPS[0].rgb[0], 4);
    expect(minRgb[1]).toBeCloseTo(CONTAMINATION_COLOR_STOPS[0].rgb[1], 4);
    expect(minRgb[2]).toBeCloseTo(CONTAMINATION_COLOR_STOPS[0].rgb[2], 4);

    // t = 0.5 corresponde exactamente a #FF7E00 (índice 2)
    expect(midRgb[0]).toBeCloseTo(CONTAMINATION_COLOR_STOPS[2].rgb[0], 4);
    expect(midRgb[1]).toBeCloseTo(CONTAMINATION_COLOR_STOPS[2].rgb[1], 4);
    expect(midRgb[2]).toBeCloseTo(CONTAMINATION_COLOR_STOPS[2].rgb[2], 4);

    const last = CONTAMINATION_COLOR_STOPS[CONTAMINATION_COLOR_STOPS.length - 1];
    expect(maxRgb[0]).toBeCloseTo(last.rgb[0], 4);
    expect(maxRgb[1]).toBeCloseTo(last.rgb[1], 4);
    expect(maxRgb[2]).toBeCloseTo(last.rgb[2], 4);
  });

  it("acota valores fuera de rango y evita NaN cuando min === max", () => {
    expect(contaminationToHex(-5, 10, 50).toUpperCase()).toBe("#00E400");
    expect(contaminationToHex(200, 10, 50).toUpperCase()).toBe("#8F3F97");

    const flatColors = buildContaminationColors([25, 25, 25], 25, 25);
    expect(flatColors.length).toBe(9);
    for (const c of flatColors) {
      expect(Number.isFinite(c)).toBe(true);
    }
  });

  it("devuelve la unidad adecuada por contaminante", () => {
    expect(getContaminantUnit("PM2.5")).toBe("µg/m³");
    expect(getContaminantUnit("NO2")).toBe("ppb");
    expect(getContaminantUnit("CO")).toBe("ppm");
  });
});
