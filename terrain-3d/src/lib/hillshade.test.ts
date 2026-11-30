import { describe, expect, it } from "vitest";
import type { Malla3DResponse } from "../types";
import { buildHillshade } from "./hillshade";

function makeGridMalla(
  filas: number,
  columnas: number,
  elevFn: (r: number, c: number) => number,
): Malla3DResponse {
  const bbox = {
    minLon: -99.2,
    minLat: 19.3,
    maxLon: -99.1,
    maxLat: 19.4,
  };
  const vertices: number[] = [];
  let minE = Infinity;
  let maxE = -Infinity;

  for (let r = 0; r < filas; r++) {
    const lat = bbox.maxLat - (r / (filas - 1)) * (bbox.maxLat - bbox.minLat);
    for (let c = 0; c < columnas; c++) {
      const lon = bbox.minLon + (c / (columnas - 1)) * (bbox.maxLon - bbox.minLon);
      const elev = elevFn(r, c);
      if (elev < minE) minE = elev;
      if (elev > maxE) maxE = elev;
      vertices.push(lon, lat, elev);
    }
  }

  return {
    id: "hs-test",
    nombre: "Hillshade test",
    filas,
    columnas,
    bbox,
    resolucionM: 200,
    elevacionMin: minE,
    elevacionMax: maxE,
    vertices,
    indices: [],
  };
}

describe("buildHillshade", () => {
  it("devuelve un factor uniforme igual a 1.0 en terreno plano", () => {
    const flat = makeGridMalla(5, 5, () => 2240);
    const factors = buildHillshade(flat);

    expect(factors.length).toBe(25);
    for (const f of factors) {
      expect(f).toBeCloseTo(1.0, 6);
    }
  });

  it("ilumina más la ladera orientada a la luz (NW) que la ladera opuesta (SE)", () => {
    // Cresta diagonal que sube hacia el centro y baja hacia NW y SE
    const ridge = makeGridMalla(7, 7, (r, c) => {
      const dist = Math.abs(r + c - 6);
      return 3000 - dist * 400;
    });
    const factors = buildHillshade(ridge, 315, 45);

    // (1, 1) está en la ladera que mira al NW (hacia la luz)
    const nwLit = factors[1 * 7 + 1];
    // (5, 5) está en la ladera opuesta que mira al SE (en sombra)
    const seShadow = factors[5 * 7 + 5];

    expect(nwLit).toBeGreaterThan(1.0);
    expect(seShadow).toBeLessThan(1.0);
    expect(nwLit).toBeGreaterThan(seShadow);
  });

  it("normaliza al rango [0.6, 1.12] (dentro de [0.55, 1.15]) incluso en relieve suave", () => {
    // Relieve muy suave (desnivel total de solo 20 m)
    const gentle = makeGridMalla(6, 6, (r, c) => 2240 + (r === 3 && c === 3 ? 20 : 0));
    const factors = buildHillshade(gentle);

    let minF = Infinity;
    let maxF = -Infinity;
    for (const f of factors) {
      expect(f).toBeGreaterThanOrEqual(0.55);
      expect(f).toBeLessThanOrEqual(1.15);
      if (f < minF) minF = f;
      if (f > maxF) maxF = f;
    }

    expect(minF).toBeCloseTo(0.6, 4);
    expect(maxF).toBeCloseTo(1.12, 4);
  });
});
