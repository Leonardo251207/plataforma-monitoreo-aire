import { api, ApiError } from './client';
import { USE_MOCK } from '../config';
import type { EstacionMonitoreo, Contaminante, UnidadContaminante } from '../types/contracts';
import { mockEstaciones, mockMediciones, mockUmbrales, saveMockUmbrales } from '../data/mockStore';
import { validarUmbral } from '../utils/levels';

export interface Umbral {
  rangoValidoMax?: number;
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
  if (USE_MOCK) return mockUmbrales().filter((u) => !c || u.contaminante === c);
  return (await api.get<{ umbrales: Umbral[] }>(`/umbrales${c ? `?contaminante=${encodeURIComponent(c)}` : ''}`)).umbrales;
}

/** RF-07.2: configurar rangos de un nivel (solo Administrador). */
export async function updateUmbral(id: number, patch: { valorMin?: number; valorMax?: number }): Promise<Umbral> {
  if (USE_MOCK) {
    const todos = mockUmbrales();
    const cur = todos.find((u) => u.id === id);
    if (!cur) throw new ApiError(404, 'Umbral no encontrado');
    const err = validarUmbral(todos, id, patch.valorMin ?? cur.valorMin, patch.valorMax ?? cur.valorMax);
    if (err) throw new ApiError(400, err);
    const next = { ...cur, ...patch };
    saveMockUmbrales(todos.map((u) => (u.id === id ? next : u)));
    return next;
  }
  return (await api.patch<{ umbral: Umbral }>(`/umbrales/${id}`, patch)).umbral;
}

/** Último valor por estación para un contaminante (pendiente: confirmar con Leonardo el formato exacto de /mediciones). */
export async function getUltimasMediciones(c: Contaminante): Promise<UltimaMedicion[]> {
  const ultimas = (lista: { estacionId: string; contaminante: Contaminante; valor: number; fechaHora: string }[]) => {
    const last = new Map<string, UltimaMedicion>();
    for (const m of lista) {
      const prev = last.get(m.estacionId);
      if (!prev || m.fechaHora > prev.fechaHora) last.set(m.estacionId, m);
    }
    return [...last.values()];
  };
  // Modo demo: usa las mediciones guardadas (incluye las capturadas o importadas).
  if (USE_MOCK) return ultimas(mockMediciones().filter((x) => x.contaminante === c));
  const r = await api.get<{ mediciones: UltimaMedicion[] }>(`/mediciones?contaminante=${encodeURIComponent(c)}&limit=500`);
  return ultimas(r.mediciones);
}
