/**
 * Dataset semilla realista basado en estaciones SINAICA del Valle de México
 * (incluyendo Santiago Acahualtepec del PDF de referencia), terreno DEM 3D
 * y series históricas coherentes entre meteorología y contaminantes (T10).
 */

export const SEED_ZONE = {
  nombre: 'Valle de México - Cuenca Central y Oriente',
  descripcion: 'Polígono de estudio topográfico y atmosférico para monitoreo e interpolación 2D/3D.',
  areaKm2: 842.5,
  poligonoGeojson: {
    type: 'Polygon',
    coordinates: [
      [
        [-99.26, 19.24],
        [-98.96, 19.24],
        [-98.96, 19.56],
        [-99.26, 19.56],
        [-99.26, 19.24],
      ],
    ],
  },
};

export function buildSeedDemGrid() {
  const filas = 20;
  const columnas = 20;
  const minLat = 19.24;
  const maxLat = 19.56;
  const minLon = -99.26;
  const maxLon = -98.96;

  const malla: number[][] = [];
  let minElev = Infinity;
  let maxElev = -Infinity;

  for (let i = 0; i < filas; i++) {
    const lat = minLat + ((maxLat - minLat) * i) / (filas - 1);
    const row: number[] = [];
    for (let j = 0; j < columnas; j++) {
      const lon = minLon + ((maxLon - minLon) * j) / (columnas - 1);
      // Cuenca base (~2235 m) + elevación del Ajusco (SO) + Sierra de Santa Catarina (E)
      const ajusco = 890 * Math.exp(-(((lat - 19.24) / 0.09) ** 2 + ((lon + 99.23) / 0.11) ** 2));
      const staCatarina = 420 * Math.exp(-(((lat - 19.33) / 0.05) ** 2 + ((lon + 99.01) / 0.06) ** 2));
      const sierraGpe = 480 * Math.exp(-(((lat - 19.57) / 0.05) ** 2 + ((lon + 99.13) / 0.07) ** 2));
      const elev = Math.round((2235 + ajusco + staCatarina + sierraGpe) * 10) / 10;

      minElev = Math.min(minElev, elev);
      maxElev = Math.max(maxElev, elev);
      row.push(elev);
    }
    malla.push(row);
  }

  return {
    nombre: 'DEM Valle de México 20x20 (m.s.n.m.)',
    formatoOrigen: 'json',
    resolucionM: 1500,
    filas,
    columnas,
    bboxJson: { minLat, maxLat, minLon, maxLon },
    elevacionMin: minElev,
    elevacionMax: maxElev,
    mallaElevacion: malla,
  };
}

export interface SeedStation {
  codigo: string;
  nombre: string;
  descripcion: string;
  ubicacionTexto: string;
  latitud: number;
  longitud: number;
  elevacionMsnm: number;
  factorCarga: number;
}

export const SEED_STATIONS: SeedStation[] = [
  {
    codigo: 'SINAICA-SAC',
    nombre: 'Santiago Acahualtepec',
    descripcion: 'Estación de referencia mostrada en el documento del proyecto (SINAICA / INECC).',
    ubicacionTexto: 'Iztapalapa, Ciudad de México',
    latitud: 19.3456,
    longitud: -99.0094,
    elevacionMsnm: 2245,
    factorCarga: 1.28,
  },
  {
    codigo: 'SINAICA-MER',
    nombre: 'Merced',
    descripcion: 'Estación céntrica de alta densidad vehicular.',
    ubicacionTexto: 'Venustiano Carranza, Ciudad de México',
    latitud: 19.4246,
    longitud: -99.1196,
    elevacionMsnm: 2240,
    factorCarga: 1.18,
  },
  {
    codigo: 'SINAICA-XAL',
    nombre: 'Xalostoc',
    descripcion: 'Zona industrial norte con concentraciones elevadas de partículas.',
    ubicacionTexto: 'Ecatepec de Morelos, Estado de México',
    latitud: 19.526,
    longitud: -99.0824,
    elevacionMsnm: 2248,
    factorCarga: 1.42,
  },
  {
    codigo: 'SINAICA-TLA',
    nombre: 'Tlalnepantla',
    descripcion: 'Corredor industrial y carretero norponiente.',
    ubicacionTexto: 'Tlalnepantla de Baz, Estado de México',
    latitud: 19.5291,
    longitud: -99.2046,
    elevacionMsnm: 2285,
    factorCarga: 1.15,
  },
  {
    codigo: 'SINAICA-PED',
    nombre: 'Pedregal',
    descripcion: 'Zona residencial sur receptora de transporte por viento.',
    ubicacionTexto: 'Álvaro Obregón, Ciudad de México',
    latitud: 19.3251,
    longitud: -99.2041,
    elevacionMsnm: 2326,
    factorCarga: 0.92,
  },
  {
    codigo: 'SINAICA-AJM',
    nombre: 'Ajusco Medio',
    descripcion: 'Estación de altura en ladera sur con mejor dispersión.',
    ubicacionTexto: 'Tlalpan, Ciudad de México',
    latitud: 19.2722,
    longitud: -99.2077,
    elevacionMsnm: 2548,
    factorCarga: 0.65,
  },
];

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'] as const;

export function generateHistoricalSeries() {
  // 7 días (22 al 28 nov 2026), 4 cortes horarios por día (06:00, 12:00, 18:00, 23:00 UTC-6 -> +6h UTC)
  const baseDate = new Date('2026-11-22T12:00:00Z');
  const hoursOffsets = [0, 6, 12, 17]; // 06:00, 12:00, 18:00, 23:00 hora local

  const measurements: Array<{
    codigoEstacion: string;
    contaminante: 'PM2.5' | 'PM10' | 'NO2' | 'SO2' | 'CO' | 'O3';
    valor: number;
    unidad: 'ug/m3' | 'ppm';
    fechaHora: Date;
  }> = [];

  const meteorology: Array<{
    codigoEstacion: string;
    fechaHora: Date;
    temperaturaC: number;
    velocidadViento: number;
    unidadViento: 'km/h';
    direccionGrados: number;
    direccionCardinal: (typeof CARDINALS)[number];
  }> = [];

  for (let day = 0; day < 7; day++) {
    for (let hIdx = 0; hIdx < hoursOffsets.length; hIdx++) {
      const ts = new Date(baseDate.getTime() + (day * 24 + hoursOffsets[hIdx]) * 3600 * 1000);
      // Patrón físico: mañana fría con viento bajo (alta acumulación), tarde cálida con mayor viento
      const tempBase = [11.5, 22.8, 19.4, 13.8][hIdx] + (day % 3) * 0.9;
      const windBase = [5.2, 16.5, 13.0, 6.8][hIdx] + ((day + hIdx) % 3) * 1.4;
      const degBase = (45 * (day + hIdx)) % 360;
      const cardinal = CARDINALS[Math.round(degBase / 45) % 8];

      SEED_STATIONS.forEach((st, sIdx) => {
        const altAdjustment = (st.elevacionMsnm - 2240) * 0.015;
        const temp = Math.round((tempBase - altAdjustment + (sIdx % 2) * 0.6) * 10) / 10;
        const wind = Math.round((windBase + (sIdx === 5 ? 4.5 : sIdx * 0.4)) * 10) / 10;
        const deg = (degBase + sIdx * 12) % 360;
        const card = CARDINALS[Math.round(deg / 45) % 8];

        meteorology.push({
          codigoEstacion: st.codigo,
          fechaHora: ts,
          temperaturaC: temp,
          velocidadViento: wind,
          unidadViento: 'km/h',
          direccionGrados: deg,
          direccionCardinal: card || cardinal,
        });

        // A menor viento -> mayor PM2.5/PM10/NO2/CO; a mayor temperatura -> mayor O3
        const dispersionFactor = 18 / Math.max(wind, 4);
        const pm25 = Math.round(24 * st.factorCarga * dispersionFactor * 10) / 10;
        const pm10 = Math.round(pm25 * 1.85 * 10) / 10;
        const no2 = Math.round(32 * st.factorCarga * dispersionFactor * 10) / 10;
        const so2 = Math.round(14 * st.factorCarga * dispersionFactor * 10) / 10;
        const co = Math.round(1.1 * st.factorCarga * dispersionFactor * 100) / 100;
        const o3 = Math.round((45 + (temp - 10) * 6.2) * (st.codigo === 'SINAICA-PED' ? 1.15 : 0.95) * 10) / 10;

        measurements.push(
          { codigoEstacion: st.codigo, contaminante: 'PM2.5', valor: pm25, unidad: 'ug/m3', fechaHora: ts },
          { codigoEstacion: st.codigo, contaminante: 'PM10', valor: pm10, unidad: 'ug/m3', fechaHora: ts },
          { codigoEstacion: st.codigo, contaminante: 'NO2', valor: no2, unidad: 'ug/m3', fechaHora: ts },
          { codigoEstacion: st.codigo, contaminante: 'SO2', valor: so2, unidad: 'ug/m3', fechaHora: ts },
          { codigoEstacion: st.codigo, contaminante: 'CO', valor: co, unidad: 'ppm', fechaHora: ts },
          { codigoEstacion: st.codigo, contaminante: 'O3', valor: o3, unidad: 'ug/m3', fechaHora: ts }
        );
      });
    }
  }

  return { measurements, meteorology };
}
