import type { EstacionMonitoreo } from '../types/contracts';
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

const pm25Levels: [string, number, number, string][] = [
  ['Bueno', 0, 12, '#009966'], ['Moderado', 12.1, 35.4, '#FFDE33'], ['Danino_Sensibles', 35.5, 55.4, '#FF9933'],
  ['Danino', 55.5, 150.4, '#CC0033'], ['Muy_Danino', 150.5, 250.4, '#660099'], ['Peligroso', 250.5, 500, '#7E0023'],
];
export const MOCK_UMBRALES: Umbral[] = pm25Levels.map(([nivel, valorMin, valorMax, colorHex], i) => ({
  id: i + 1, contaminante: 'PM2.5', nivel, valorMin, valorMax, unidad: 'ug/m3', colorHex,
}));

// Usuarios demo para login sin backend (VITE_USE_MOCK=true). Misma contraseña que el seed.
export const MOCK_PASSWORD = 'Aire2026!';
export const MOCK_USERS = [
  { id: 'u1', nombre: 'Leonardo (Admin)', email: 'admin@aire.local', rol: 'Administrador' },
  { id: 'u2', nombre: 'Técnico Ambiental', email: 'tecnico@aire.local', rol: 'Tecnico' },
  { id: 'u3', nombre: 'Ian (Analista)', email: 'analista@aire.local', rol: 'Analista' },
  { id: 'u4', nombre: 'Santos (Consulta)', email: 'consulta@aire.local', rol: 'Consulta' },
] as const;
