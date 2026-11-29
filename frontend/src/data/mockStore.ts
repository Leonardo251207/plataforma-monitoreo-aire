import type { EstacionMonitoreo, RolUsuario } from '../types/contracts';
import { MOCK_ESTACIONES, MOCK_PASSWORD, MOCK_USERS } from './mock';

// Persistencia del modo demo (VITE_USE_MOCK=true) en localStorage.
export interface MockUser {
  id: string; nombre: string; email: string; rol: RolUsuario;
  activo: boolean; ultimoAcceso: string | null; password: string;
}

const KEY_U = 'aire_mock_usuarios';
const KEY_E = 'aire_mock_estaciones';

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
