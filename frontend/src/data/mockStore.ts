import type { Contaminante, EstacionMonitoreo, RolUsuario } from '../types/contracts';
import type { MedicionRow, MeteoRow } from '../types/capture';
import type { Umbral } from '../api/monitoring';
import { MOCK_ESTACIONES, MOCK_PASSWORD, MOCK_UMBRALES, MOCK_USERS } from './mock';

// Persistencia del modo demo (VITE_USE_MOCK=true) en localStorage.
export interface MockUser {
  id: string; nombre: string; email: string; rol: RolUsuario;
  activo: boolean; ultimoAcceso: string | null; password: string;
}

const KEY_U = 'aire_mock_usuarios';
const KEY_E = 'aire_mock_estaciones';
const KEY_M = 'aire_mock_mediciones';
const KEY_W = 'aire_mock_meteo';
const KEY_T = 'aire_mock_umbrales';

function load<T>(key: string, seed: () => T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T[];
  } catch { /* datos corruptos: se re-siembran */ }
  const data = seed();
  localStorage.setItem(key, JSON.stringify(data));
  return data;
}

export const mockUsers = () =>
  load<MockUser>(KEY_U, () =>
    MOCK_USERS.map((u) => ({ ...u, activo: true, ultimoAcceso: null, password: MOCK_PASSWORD })));
export const saveMockUsers = (l: MockUser[]) => localStorage.setItem(KEY_U, JSON.stringify(l));

export const mockEstaciones = () => load<EstacionMonitoreo>(KEY_E, () => MOCK_ESTACIONES);
export const saveMockEstaciones = (l: EstacionMonitoreo[]) => localStorage.setItem(KEY_E, JSON.stringify(l));

export const newId = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto) ? crypto.randomUUID() : `m-${Date.now()}-${Math.random().toString(16).slice(2)}`;

export function findMockUser(email: string, password: string): MockUser | undefined {
  return mockUsers().find((u) => u.email.toLowerCase() === email && u.password === password);
}
export function markMockLogin(id: string) {
  saveMockUsers(mockUsers().map((u) => (u.id === id ? { ...u, ultimoAcceso: new Date().toISOString() } : u)));
}

// ---- Mediciones y meteorología (T08) ----
const BASE: Record<Contaminante, number[]> = {
  'PM2.5': [38, 31, 62, 29, 14, 9], PM10: [72, 60, 110, 58, 30, 20], NO2: [48, 52, 66, 44, 22, 12],
  SO2: [14, 18, 30, 12, 6, 4], CO: [1.8, 2.1, 3.2, 1.6, 0.8, 0.5], O3: [88, 76, 64, 92, 110, 98],
};
const hourAgo = () => { const d = new Date(Date.now() - 3600_000); d.setMinutes(0, 0, 0); return d.toISOString(); };

export const mockMediciones = () =>
  load<MedicionRow>(KEY_M, () => {
    const fechaHora = hourAgo();
    return (Object.keys(BASE) as Contaminante[]).flatMap((c) =>
      MOCK_ESTACIONES.map((s, i) => ({
        id: newId(), estacionId: s.id, contaminante: c, valor: BASE[c][i],
        unidad: c === 'CO' ? ('ppm' as const) : ('ug/m3' as const), fechaHora, origen: 'manual' as const,
      })));
  });
export const saveMockMediciones = (l: MedicionRow[]) => localStorage.setItem(KEY_M, JSON.stringify(l));

const CARD = ['NE', 'N', 'E', 'NO', 'SO', 'O'] as const;
export const mockMeteo = () =>
  load<MeteoRow>(KEY_W, () => {
    const fechaHora = hourAgo();
    return MOCK_ESTACIONES.map((s, i) => ({
      id: newId(), estacionId: s.id, fechaHora, temperaturaC: [23.1, 23.5, 22.9, 21.8, 20.4, 17.2][i],
      velocidadViento: [8.5, 9.2, 7.1, 6.4, 10.3, 12.8][i], unidadViento: 'km/h' as const,
      direccionGrados: [45, 0, 90, 315, 225, 270][i], direccionCardinal: CARD[i],
    }));
  });
export const saveMockMeteo = (l: MeteoRow[]) => localStorage.setItem(KEY_W, JSON.stringify(l));

// ---- Umbrales configurables (T14) ----
export const mockUmbrales = () => load<Umbral>(KEY_T, () => MOCK_UMBRALES);
export const saveMockUmbrales = (l: Umbral[]) => localStorage.setItem(KEY_T, JSON.stringify(l));
