import { describe, expect, it } from "vitest";
import type { BBox, Malla3DResponse } from "../types";
import {
  buildTerrainGeometryData,
  computeTerrainStats,
  METERS_PER_DEG_LAT,
  projectLonLatToMeters,
} from "./terrain";

const sampleBBox: BBox = {
  minLon: -99.26,
  minLat: 19.24,
  maxLon: -98.96,
  maxLat: 19.56,
};

const sampleMalla: Malla3DResponse = {
  id: "dem-test-1",
  nombre: "DEM Prueba 2x2",
  filas: 2,
  columnas: 2,
  bbox: sampleBBox,
  resolucionM: 280,
  elevacionMin: 2235,
  elevacionMax: 3125,
  // Orden: norte a sur, oeste a este
  vertices: [
    -99.26, 19.56, 2235,
    -98.96, 19.56, 2500,
    -99.26, 19.24, 2800,
    -98.96, 19.24, 3125,
  ],
  indices: [0, 1, 2, 1, 3, 2],
};

describe("projectLonLatToMeters", () => {
  it("proyecta el centro del bbox en x=0, z=0 manteniendo la elevación en y", () => {
    const lon0 = (sampleBBox.minLon + sampleBBox.maxLon) / 2;
    const lat0 = (sampleBBox.minLat + sampleBBox.maxLat) / 2;
    const pt = projectLonLatToMeters(lon0, lat0, 2240, sampleBBox);

    expect(pt.x).toBeCloseTo(0, 6);
    expect(pt.z).toBeCloseTo(0, 6);
    expect(pt.y).toBe(2240);
  });

  it("respeta los signos cardinales: este es +x, norte es -z", () => {
    const lon0 = (sampleBBox.minLon + sampleBBox.maxLon) / 2;
    const lat0 = (sampleBBox.minLat + sampleBBox.maxLat) / 2;

    const northeast = projectLonLatToMeters(
      sampleBBox.maxLon,
      sampleBBox.maxLat,
      2500,
      sampleBBox,
    );
    const southwest = projectLonLatToMeters(
      sampleBBox.minLon,
      sampleBBox.minLat,
      2300,
      sampleBBox,
    );

    expect(northeast.x).toBeGreaterThan(0);
    expect(northeast.z).toBeLessThan(0);
    expect(southwest.x).toBeLessThan(0);
    expect(southwest.z).toBeGreaterThan(0);

    const expectedHalfDepth =
      ((sampleBBox.maxLat - lat0) * METERS_PER_DEG_LAT);
    expect(Math.abs(northeast.z)).toBeCloseTo(expectedHalfDepth, 2);

    const expectedHalfWidth =
      (sampleBBox.maxLon - lon0) *
      METERS_PER_DEG_LAT *
      Math.cos((lat0 * Math.PI) / 180);
    expect(northeast.x).toBeCloseTo(expectedHalfWidth, 2);
  });
});

describe("buildTerrainGeometryData", () => {
  it("construye positions, indices y colors centrados en (0, 0, 0)", () => {
    const data = buildTerrainGeometryData(sampleMalla);

    expect(data.positions).toBeInstanceOf(Float32Array);
    expect(data.indices).toBeInstanceOf(Uint32Array);
    expect(data.colors).toBeInstanceOf(Float32Array);

    expect(data.vertexCount).toBe(4);
    expect(data.triangleCount).toBe(2);
    expect(data.positions.length).toBe(12);
    expect(Array.from(data.indices)).toEqual([0, 1, 2, 1, 3, 2]);
    expect(data.colors.length).toBe(12);

    // Geometría centrada en el origen
    expect((data.bounds.minX + data.bounds.maxX) / 2).toBeCloseTo(0, 2);
    expect((data.bounds.minY + data.bounds.maxY) / 2).toBeCloseTo(0, 2);
    expect((data.bounds.minZ + data.bounds.maxZ) / 2).toBeCloseTo(0, 2);

    // Escala vertical en metros reales
    expect(data.bounds.height).toBeCloseTo(3125 - 2235, 2);
    expect(data.bounds.width).toBeGreaterThan(30_000);
    expect(data.bounds.depth).toBeGreaterThan(35_000);
    expect(data.bounds.radius).toBeGreaterThan(0);
  });
});

describe("computeTerrainStats", () => {
  it("calcula estadísticas consistentes con la malla", () => {
    const data = buildTerrainGeometryData(sampleMalla);
    const stats = computeTerrainStats(sampleMalla, data.bounds);

    expect(stats.nombre).toBe("DEM Prueba 2x2");
    expect(stats.filas).toBe(2);
    expect(stats.columnas).toBe(2);
    expect(stats.resolucionM).toBe(280);
    expect(stats.elevacionMin).toBe(2235);
    expect(stats.elevacionMax).toBe(3125);
    expect(stats.desnivel).toBe(890);
    expect(stats.vertexCount).toBe(4);
    expect(stats.triangleCount).toBe(2);
    expect(stats.anchoKm).toBeGreaterThan(30);
    expect(stats.altoKm).toBeGreaterThan(35);
    expect(stats.bbox).toEqual(sampleBBox);
  });
});
