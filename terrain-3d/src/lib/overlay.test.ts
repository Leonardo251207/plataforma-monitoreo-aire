import { describe, expect, it } from "vitest";
import type {
  BBox,
  InterpolacionResponse,
  Malla3DResponse,
  PuntoEstacion,
} from "../types";
import { CONTAMINATION_COLOR_STOPS } from "./colors";
import {
  buildContaminationGrid,
  buildContaminationTextureData,
  buildOverlayUvs,
  buildStationMarkers,
  sampleDemElevation,
  sampleGridAt,
} from "./overlay";

const bbox: BBox = {
  minLon: -99.2,
  minLat: 19.3,
  maxLon: -99.0,
  maxLat: 19.5,
};

const malla2x2: Malla3DResponse = {
  id: "dem-2x2",
  nombre: "Prueba 2x2",
  filas: 2,
  columnas: 2,
  bbox,
  resolucionM: 100,
  elevacionMin: 2200,
  elevacionMax: 2600,
  // Orden: norte→sur, oeste→este (NW=2200, NE=2400, SW=2400, SE=2600)
  vertices: [
    -99.2, 19.5, 2200,
    -99.0, 19.5, 2400,
    -99.2, 19.3, 2400,
    -99.0, 19.3, 2600,
  ],
  indices: [0, 1, 2, 1, 3, 2],
};

const interp2x2: InterpolacionResponse = {
  contaminante: "PM2.5",
  metodo: "KRIGING",
  fechaHora: "2026-11-22T18:00:00Z",
  esEstimacion: true,
  estadisticas: {
    minimo: 10,
    maximo: 40,
    promedio: 25,
    puntoMaximo: { latitud: 19.3, longitud: -99.0, valor: 40 },
  },
  // Orden: norte→sur, oeste→este
  celdas: [
    {
      latitud: 19.5,
      longitud: -99.2,
      elevacionMsnm: null,
      valorEstimado: 10,
      varianzaError: 2,
      esEstimacion: true,
    },
    {
      latitud: 19.5,
      longitud: -99.0,
      elevacionMsnm: null,
      valorEstimado: 20,
      varianzaError: 4,
      esEstimacion: true,
    },
    {
      latitud: 19.3,
      longitud: -99.2,
      elevacionMsnm: null,
      valorEstimado: 30,
      varianzaError: 6,
      esEstimacion: true,
    },
    {
      latitud: 19.3,
      longitud: -99.0,
      elevacionMsnm: null,
      valorEstimado: 40,
      varianzaError: 8,
      esEstimacion: true,
    },
  ],
  bbox,
  filas: 2,
  columnas: 2,
  resolucionGrid: 2,
  estacionesUsadas: 4,
  modeloVariograma: {
    tipo: "spherical",
    nugget: 0.5,
    sill: 25,
    rango: 5000,
    pares: 6,
    ajustado: true,
  },
  advertencias: [],
};

describe("buildContaminationGrid", () => {
  it("construye una matriz filas × columnas con los valores estimados", () => {
    const grid = buildContaminationGrid(interp2x2);
    expect(grid).toEqual([
      [10, 20],
      [30, 40],
    ]);
  });

  it("lanza error claro cuando celdas.length !== filas * columnas", () => {
    const broken: InterpolacionResponse = {
      ...interp2x2,
      celdas: interp2x2.celdas.slice(0, 3),
    };
    expect(() => buildContaminationGrid(broken)).toThrow(/inconsistente/i);
  });
});

describe("buildOverlayUvs", () => {
  it("asigna (0, 0) a la esquina noroeste y (1, 1) a la sureste", () => {
    const uvs = buildOverlayUvs(malla2x2, bbox);
    expect(uvs.length).toBe(8);

    // Vértice 0 = NW (-99.2, 19.5)
    expect(uvs[0]).toBeCloseTo(0, 6);
    expect(uvs[1]).toBeCloseTo(0, 6);

    // Vértice 1 = NE (-99.0, 19.5)
    expect(uvs[2]).toBeCloseTo(1, 6);
    expect(uvs[3]).toBeCloseTo(0, 6);

    // Vértice 2 = SW (-99.2, 19.3)
    expect(uvs[4]).toBeCloseTo(0, 6);
    expect(uvs[5]).toBeCloseTo(1, 6);

    // Vértice 3 = SE (-99.0, 19.3)
    expect(uvs[6]).toBeCloseTo(1, 6);
    expect(uvs[7]).toBeCloseTo(1, 6);
  });

  it("acota coordenadas fuera del bbox a [0, 1]", () => {
    const smallerBbox: BBox = {
      minLon: -99.15,
      minLat: 19.35,
      maxLon: -99.05,
      maxLat: 19.45,
    };
    const uvs = buildOverlayUvs(malla2x2, smallerBbox);
    for (const v of uvs) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(uvs[0]).toBe(0);
    expect(uvs[1]).toBe(0);
    expect(uvs[6]).toBe(1);
    expect(uvs[7]).toBe(1);
  });
});

describe("buildContaminationTextureData", () => {
  it("genera buffer RGBA de tamaño filas*columnas*4 y primer píxel igual al color mínimo", () => {
    const { data, width, height } = buildContaminationTextureData(interp2x2);
    expect(width).toBe(2);
    expect(height).toBe(2);
    expect(data.length).toBe(2 * 2 * 4);

    // Primer píxel = celda (0,0) con valor 10 (mínimo -> #00E400)
    const minStop = CONTAMINATION_COLOR_STOPS[0];
    expect(data[0]).toBe(Math.round(minStop.rgb[0] * 255));
    expect(data[1]).toBe(Math.round(minStop.rgb[1] * 255));
    expect(data[2]).toBe(Math.round(minStop.rgb[2] * 255));
    expect(data[3]).toBe(255);
  });
});

describe("sampleGridAt", () => {
  it("muestrea bilinealmente en el centro y en los bordes", () => {
    const center = sampleGridAt(19.4, -99.1, interp2x2);
    expect(center).not.toBeNull();
    expect(center!.valor).toBeCloseTo(25, 5);
    expect(center!.varianza).toBeCloseTo(5, 5);

    const nw = sampleGridAt(19.5, -99.2, interp2x2);
    expect(nw!.valor).toBeCloseTo(10, 5);
    expect(nw!.varianza).toBeCloseTo(2, 5);

    const se = sampleGridAt(19.3, -99.0, interp2x2);
    expect(se!.valor).toBeCloseTo(40, 5);
    expect(se!.varianza).toBeCloseTo(8, 5);
  });

  it("devuelve null fuera del bbox", () => {
    expect(sampleGridAt(19.6, -99.1, interp2x2)).toBeNull();
    expect(sampleGridAt(19.4, -98.9, interp2x2)).toBeNull();
  });
});

describe("sampleDemElevation", () => {
  it("muestrea correctamente centro, esquinas y acota fuera de rango", () => {
    expect(sampleDemElevation(malla2x2, 19.5, -99.2)).toBeCloseTo(2200, 4);
    expect(sampleDemElevation(malla2x2, 19.3, -99.0)).toBeCloseTo(2600, 4);
    expect(sampleDemElevation(malla2x2, 19.4, -99.1)).toBeCloseTo(2400, 4);
    // Clamping fuera del bbox
    expect(sampleDemElevation(malla2x2, 20.0, -100.0)).toBeCloseTo(2200, 4);
    expect(sampleDemElevation(malla2x2, 18.0, -98.0)).toBeCloseTo(2600, 4);
  });
});

describe("buildStationMarkers", () => {
  it("calcula posición local y altura muestreada del DEM, o elevacionMsnm fuera del bbox", () => {
    const estaciones: PuntoEstacion[] = [
      {
        estacionId: "EST-CENTRO",
        codigo: "CEN",
        latitud: 19.4,
        longitud: -99.1,
        elevacionMsnm: 2250,
        valorReal: 25,
      },
      {
        estacionId: "EST-FUERA",
        codigo: "FUE",
        latitud: 19.6,
        longitud: -99.1,
        elevacionMsnm: 2550,
        valorReal: 40,
      },
    ];

    const markers = buildStationMarkers(malla2x2, estaciones, interp2x2);
    expect(markers).toHaveLength(2);

    // Centro del DEM: x≈0, z≈0, elevacionBase=2400 (que es el centro Y de 2200..2600 -> y≈0)
    expect(markers[0].x).toBeCloseTo(0, 2);
    expect(markers[0].z).toBeCloseTo(0, 2);
    expect(markers[0].elevacionBase).toBeCloseTo(2400, 2);
    expect(markers[0].y).toBeCloseTo(0, 2);

    // Estación fuera del DEM: usa elevacionMsnm = 2550 -> y = 2550 - 2400 = 150
    expect(markers[1].elevacionBase).toBe(2550);
    expect(markers[1].y).toBeCloseTo(150, 2);
    expect(markers[1].colorHex.toUpperCase()).toBe("#8F3F97");
  });
});
