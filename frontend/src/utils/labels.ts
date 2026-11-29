import type { Contaminante, RolUsuario } from '../types/contracts';

// El backend/BD usan identificadores sin acentos (p. ej. "Danino"); aquí se traducen al texto visible.
const NIVELES: Record<string, string> = {
  Bueno: 'Bueno',
  Moderado: 'Moderado',
  Danino_Sensibles: 'Dañino para sensibles',
  Danino: 'Dañino',
  Muy_Danino: 'Muy dañino',
  Peligroso: 'Peligroso',
};
export const nivelLabel = (n: string) => NIVELES[n] ?? n.replace(/_/g, ' ');

const CONT: Record<Contaminante, string> = {
  'PM2.5': 'PM₂.₅', PM10: 'PM₁₀', NO2: 'NO₂', SO2: 'SO₂', CO: 'CO', O3: 'O₃',
};
const ROLES: Record<RolUsuario, string> = { Administrador: 'Administrador', Tecnico: 'Técnico', Analista: 'Analista', Consulta: 'Consulta' };
export const rolLabel = (r: RolUsuario) => ROLES[r] ?? r;

/** Nombre de persona: nombre + dos apellidos (mínimo 3 palabras) para distinguir homónimos. Devuelve error o null. */
export function validarNombrePersona(valor: string): string | null {
  const palabras = valor.trim().split(/\s+/).filter(Boolean);
  if (palabras.length < 3) return 'Escribe nombre y dos apellidos (mínimo 3 palabras)';
  if (palabras.some((p) => p.length < 2)) return 'Cada parte del nombre debe tener al menos 2 letras';
  return null;
}
export const normalizarNombre = (v: string) => v.trim().replace(/\s+/g, ' ');

export const contLabel = (c: Contaminante) => CONT[c];

/** Texto oscuro u claro según luminancia del fondo (amarillo + blanco no se lee). */
export function textOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l > 160 ? '#1f2937' : '#ffffff';
}
