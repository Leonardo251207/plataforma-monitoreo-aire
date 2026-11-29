import { api } from './client';
import { USE_MOCK } from '../config';
import type { EstacionMonitoreo, Contaminante, UnidadContaminante } from '../types/contracts';
import { MOCK_ULTIMOS, MOCK_UMBRALES } from '../data/mock';
import { mockEstaciones } from '../data/mockStore';

export interface Umbral {
  id: number; contaminante: Contaminante; nivel: string;
  valorMin: number; valorMax: number; unidad: UnidadContaminante; colorHex: string;
}
export interface UltimaMedicion { estacionId: string; contaminante: Contaminante; valor: number; fechaHora: string }

/** soloActivas=true para el mapa; false para la administración de estaciones. */
export async function getEstaciones(soloActivas = true): Promise<EstacionMonitoreo[]> {
  if (USE_MOCK) { const l = mockEstaciones(); return soloActivas ? l.filter((e) => e.activa) : l; }
  return (await api.get<{ estaciones: EstacionMonitoreo[] }>(`/estaciones${soloActivas ? '?activa=true' : ''}`)).estaciones;
}

export async function getUmbrales(c?: Contaminante): Promise<Umbral[]> {
  try {
    return (await api.get<{ umbrales: Umbral[] }>(`/umbrales${c ? `?contaminante=${encodeURIComponent(c)}` : ''}`)).umbrales;
  } catch (e) { if (USE_MOCK) return MOCK_UMBRALES.filter((u) => !c || u.contaminante === c); throw e; }
}

/** Último valor por estación para un contaminante (pendiente: confirmar con Leonardo el formato exacto de /mediciones). */
export async function getUltimasMediciones(c: Contaminante): Promise<UltimaMedicion[]> {
  try {
    const r = await api.get<{ mediciones: UltimaMedicion[] }>(`/mediciones?contaminante=${encodeURIComponent(c)}&limit=500`);
    const last = new Map<string, UltimaMedicion>();
    for (const m of r.mediciones) {
      const prev = last.get(m.estacionId);
      if (!prev || m.fechaHora > prev.fechaHora) last.set(m.estacionId, m);
    }
    return [...last.values()];
  } catch (e) { if (USE_MOCK) return MOCK_ULTIMOS.filter((m) => m.contaminante === c); throw e; }
}
