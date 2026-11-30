import type { Umbral } from '../api/monitoring';
import { nivelLabel } from './labels';
/** Nivel de un valor según los umbrales: el de mayor valorMin que no lo supere (cubre huecos entre rangos como 12.0–12.1). */
export function nivelDe(valor: number | undefined, umbrales: Umbral[]) {
  if (valor === undefined || !umbrales.length) return { color: '#9ca3af', nivel: 'Sin dato' };
  const orden = [...umbrales].sort((a, b) => a.valorMin - b.valorMin);
  const u = [...orden].reverse().find((x) => valor >= x.valorMin) ?? orden[0];
  return { color: u.colorHex, nivel: nivelLabel(u.nivel) };
}

export const fmtValor = (v: number) => (Math.abs(v) >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));

export const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Valida el cambio de un umbral contra sus vecinos (sin traslapes y min < max). Devuelve el error o null. */
export function validarUmbral(todos: Umbral[], id: number, valorMin: number, valorMax: number): string | null {
  const u = todos.find((x) => x.id === id);
  if (!u) return 'Umbral no encontrado';
  if (!Number.isFinite(valorMin) || !Number.isFinite(valorMax)) return 'Los valores deben ser numéricos';
  if (valorMin < 0) return 'El mínimo no puede ser negativo';
  if (valorMax <= valorMin) return 'El máximo debe ser mayor que el mínimo';
  const orden = todos.filter((x) => x.contaminante === u.contaminante).sort((a, b) => a.valorMin - b.valorMin);
  const i = orden.findIndex((x) => x.id === id);
  const prev = orden[i - 1], next = orden[i + 1];
  if (prev && valorMin <= prev.valorMax) return `Se traslapa con el nivel anterior (termina en ${prev.valorMax})`;
  if (next && valorMax >= next.valorMin) return `Se traslapa con el nivel siguiente (empieza en ${next.valorMin})`;
  return null;
}
