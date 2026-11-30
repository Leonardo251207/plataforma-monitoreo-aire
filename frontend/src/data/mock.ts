import type { Contaminante, EstacionMonitoreo, UnidadContaminante } from '../types/contracts';
import type { Umbral, UltimaMedicion } from '../api/monitoring';

const e = (i: number, codigo: string, nombre: string, lat: number, lon: number, elev: number, ubic: string): EstacionMonitoreo =>
  ({ id: `mock-${i}`, codigo, nombre, ubicacionTexto: ubic, latitud: lat, longitud: lon, elevacionMsnm: elev, activa: true });

export const MOCK_ESTACIONES: EstacionMonitoreo[] = [
  e(1, 'SINAICA-SAC', 'Santiago Acahualtepec', 19.3456, -99.0094, 2245, 'Iztapalapa, CDMX'),
  e(2, 'SINAICA-MER', 'Merced', 19.4246, -99.1196, 2240, 'Venustiano Carranza, CDMX'),
  e(3, 'SINAICA-XAL', 'Xalostoc', 19.526, -99.0824, 2248, 'Ecatepec, Edomex'),
  e(4, 'SINAICA-TLA', 'Tlalnepantla', 19.5291, -99.2046, 2285, 'Tlalnepantla, Edomex'),
  e(5, 'SINAICA-PED', 'Pedregal', 19.3251, -99.2041, 2326, 'Álvaro Obregón, CDMX'),
  e(6, 'SINAICA-AJM', 'Ajusco Medio', 19.2722, -99.2077, 2548, 'Tlalpan, CDMX'),
];

const pm25 = [38, 31, 62, 29, 14, 9];
export const MOCK_ULTIMOS: UltimaMedicion[] = MOCK_ESTACIONES.map((s, i) => ({
  estacionId: s.id, contaminante: 'PM2.5', valor: pm25[i], fechaHora: new Date().toISOString(),
}));

const NIVELES = ['Bueno', 'Moderado', 'Danino_Sensibles', 'Danino', 'Muy_Danino', 'Peligroso'];
const COLORES = ['#009966', '#FFDE33', '#FF9933', '#CC0033', '#660099', '#7E0023'];
// Mismos rangos que database/002_seed_defaults.sql
const BANDAS: Record<Contaminante, { unidad: UnidadContaminante; maxValido: number; rangos: [number, number][] }> = {
  'PM2.5': { unidad: 'ug/m3', maxValido: 1000, rangos: [[0, 12], [12.1, 35.4], [35.5, 55.4], [55.5, 150.4], [150.5, 250.4], [250.5, 500]] },
  PM10: { unidad: 'ug/m3', maxValido: 2000, rangos: [[0, 54], [54.1, 154], [154.1, 254], [254.1, 354], [354.1, 424], [424.1, 604]] },
  NO2: { unidad: 'ug/m3', maxValido: 2000, rangos: [[0, 40], [40.1, 100], [100.1, 200], [200.1, 400]] },
  SO2: { unidad: 'ug/m3', maxValido: 2000, rangos: [[0, 40], [40.1, 80], [80.1, 380], [380.1, 800]] },
  CO: { unidad: 'ppm', maxValido: 100, rangos: [[0, 4.4], [4.5, 9.4], [9.5, 12.4], [12.5, 15.4]] },
  O3: { unidad: 'ug/m3', maxValido: 1000, rangos: [[0, 100], [100.1, 160], [160.1, 215], [215.1, 265]] },
};
let umbralId = 0;
export const MOCK_UMBRALES: Umbral[] = (Object.keys(BANDAS) as Contaminante[]).flatMap((c) =>
  BANDAS[c].rangos.map(([valorMin, valorMax], i) => ({
    id: ++umbralId, contaminante: c, nivel: NIVELES[i], valorMin, valorMax,
    unidad: BANDAS[c].unidad, colorHex: COLORES[i], rangoValidoMax: BANDAS[c].maxValido,
  })));

// Usuarios demo para login sin backend (VITE_USE_MOCK=true). Misma contraseña que el seed.
export const MOCK_PASSWORD = 'Aire2026!';
export const MOCK_USERS = [
  { id: 'u1', nombre: 'Leonardo (Admin)', email: 'admin@aire.local', rol: 'Administrador' },
  { id: 'u2', nombre: 'Técnico Ambiental', email: 'tecnico@aire.local', rol: 'Tecnico' },
  { id: 'u3', nombre: 'Ian (Analista)', email: 'analista@aire.local', rol: 'Analista' },
  { id: 'u4', nombre: 'Santos (Consulta)', email: 'consulta@aire.local', rol: 'Consulta' },
] as const;
