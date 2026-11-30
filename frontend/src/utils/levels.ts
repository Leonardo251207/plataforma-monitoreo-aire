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
