import { api, ApiError } from './client';
import { USE_MOCK } from '../config';
import type { Contaminante } from '../types/contracts';
import type {
  ImportResult, MedicionInput, MedicionPatch, MedicionRow, MeteoInput, MeteoRow, OrigenMedicion, UnidadViento,
} from '../types/capture';
import { mockEstaciones, mockMediciones, mockMeteo, newId, saveMockMediciones, saveMockMeteo } from '../data/mockStore';
import { CARDINALES, RANGO_MAX, cardinalToDeg, degToCardinal } from '../utils/capture';
import { parseCsv } from '../utils/csv';

const delay = () => new Promise((r) => setTimeout(r, 120));
const byFechaDesc = <T extends { fechaHora: string }>(a: T, b: T) => b.fechaHora.localeCompare(a.fechaHora);

// ---------- helpers del modo demo (replican las reglas del backend) ----------
function estacionActiva(id: string) {
  const s = mockEstaciones().find((e) => e.id === id);
  if (!s) throw new ApiError(404, 'Estación asociada no encontrada');
  if (!s.activa) throw new ApiError(400, `La estación ${s.codigo} está desactivada`);
  return s;
}
function validarRango(c: Contaminante, v: number) {
  if (!Number.isFinite(v) || v < 0) throw new ApiError(400, `Valor numérico inválido para ${c}: ${v}`);
  if (v > RANGO_MAX[c]) throw new ApiError(400, `Valor ${v} fuera del rango configurable para ${c} (0 - ${RANGO_MAX[c]})`);
}
const decorar = <T extends { estacionId: string }>(r: T) => {
  const s = mockEstaciones().find((e) => e.id === r.estacionId);
  return { ...r, estacionCodigo: s?.codigo, estacionNombre: s?.nombre };
};

function mockInsertMedicion(i: MedicionInput, origen: OrigenMedicion): MedicionRow {
  estacionActiva(i.estacionId);
  validarRango(i.contaminante, i.valor);
  const list = mockMediciones();
  const t = new Date(i.fechaHora).getTime();
  const idx = list.findIndex((m) => m.estacionId === i.estacionId && m.contaminante === i.contaminante && new Date(m.fechaHora).getTime() === t);
  const row: MedicionRow = { id: idx >= 0 ? list[idx].id : newId(), ...i, fechaHora: new Date(t).toISOString(), origen };
  if (idx >= 0) list[idx] = row; else list.push(row);
  saveMockMediciones(list);
  return row;
}

function mockInsertMeteo(i: MeteoInput): MeteoRow {
  estacionActiva(i.estacionId);
  if (i.direccionGrados === undefined && i.direccionCardinal === undefined)
    throw new ApiError(400, 'Debe indicar direccionGrados o direccionCardinal');
  const grados = i.direccionGrados ?? cardinalToDeg(i.direccionCardinal!);
  const row: MeteoRow = {
    id: newId(), estacionId: i.estacionId, fechaHora: new Date(i.fechaHora).toISOString(), temperaturaC: i.temperaturaC,
    velocidadViento: i.velocidadViento, unidadViento: i.unidadViento,
    direccionGrados: grados, direccionCardinal: i.direccionCardinal ?? degToCardinal(grados),
  };
  const t = new Date(row.fechaHora).getTime();
  const list = mockMeteo().filter((m) => !(m.estacionId === row.estacionId && new Date(m.fechaHora).getTime() === t));
  saveMockMeteo([...list, row]);
  return row;
}

// ---------- Mediciones (RF-04) ----------
export interface Filtros { estacionId?: string; contaminante?: Contaminante; desde?: string; hasta?: string; limit?: number }

export async function listMediciones(f: Filtros = {}): Promise<MedicionRow[]> {
  const limit = f.limit ?? 200;
  if (USE_MOCK) {
    await delay();
    return mockMediciones()
      .filter((m) => (!f.estacionId || m.estacionId === f.estacionId) && (!f.contaminante || m.contaminante === f.contaminante)
        && (!f.desde || m.fechaHora >= f.desde) && (!f.hasta || m.fechaHora <= f.hasta))
      .map(decorar).sort(byFechaDesc).slice(0, limit);
  }
  const qs = new URLSearchParams({ limit: String(limit) });
  if (f.estacionId) qs.set('estacionId', f.estacionId);
  if (f.contaminante) qs.set('contaminante', f.contaminante);
  if (f.desde) qs.set('desde', f.desde);
  if (f.hasta) qs.set('hasta', f.hasta);
  return (await api.get<{ mediciones: MedicionRow[] }>(`/mediciones?${qs}`)).mediciones.sort(byFechaDesc);
}

export async function createMedicion(i: MedicionInput): Promise<MedicionRow> {
  if (USE_MOCK) { await delay(); return decorar(mockInsertMedicion(i, 'manual')); }
  return (await api.post<{ medicion: MedicionRow }>('/mediciones', { ...i, origen: 'manual' })).medicion;
}

export async function updateMedicion(id: string, p: MedicionPatch): Promise<MedicionRow> {
  if (USE_MOCK) {
    await delay();
    const list = mockMediciones();
    const cur = list.find((m) => m.id === id);
    if (!cur) throw new ApiError(404, 'Medición no encontrada');
    const next = { ...cur, ...p };
    validarRango(next.contaminante, next.valor);
    saveMockMediciones(list.map((m) => (m.id === id ? next : m)));
    return decorar(next);
  }
  return (await api.patch<{ medicion: MedicionRow }>(`/mediciones/${id}`, p)).medicion;
}

export async function deleteMedicion(id: string): Promise<void> {
  if (USE_MOCK) { await delay(); saveMockMediciones(mockMediciones().filter((m) => m.id !== id)); return; }
  await api.del(`/mediciones/${id}`);
}

// ---------- Meteorología (RF-05) ----------
export async function listMeteo(f: { estacionId?: string; limit?: number } = {}): Promise<MeteoRow[]> {
  const limit = f.limit ?? 200;
  if (USE_MOCK) {
    await delay();
    return mockMeteo().filter((m) => !f.estacionId || m.estacionId === f.estacionId).map(decorar).sort(byFechaDesc).slice(0, limit);
  }
  const qs = new URLSearchParams({ limit: String(limit) });
  if (f.estacionId) qs.set('estacionId', f.estacionId);
  return (await api.get<{ meteorologia: MeteoRow[] }>(`/meteorologia?${qs}`)).meteorologia.sort(byFechaDesc);
}

export async function createMeteo(i: MeteoInput): Promise<MeteoRow> {
  if (USE_MOCK) { await delay(); return decorar(mockInsertMeteo(i)); }
  return (await api.post<{ registro: MeteoRow }>('/meteorologia', i)).registro;
}

// ---------- Importación CSV / Excel (RF-04.4 y RF-04.5) ----------
export async function importarArchivo(tipo: 'mediciones' | 'meteorologia', file: File): Promise<ImportResult> {
  if (!USE_MOCK) {
    const fd = new FormData();
    fd.append('archivo', file);
    return api.postForm<ImportResult>(`/${tipo}/importar`, fd);
  }
  // Modo demo: solo CSV (el .xlsx lo procesa el backend real).
  await delay();
  const nombre = file.name.toLowerCase();
  if (nombre.endsWith('.xlsx')) throw new ApiError(400, 'En modo demo solo se leen archivos .csv. El .xlsx se procesa con el backend real.');
  if (!nombre.endsWith('.csv')) throw new ApiError(400, 'Formato no soportado. Usa archivos .csv o .xlsx');
  let rows: Record<string, string>[];
  try { rows = parseCsv(await file.text()); } catch (e) { throw new ApiError(400, (e as Error).message); }

  const errores: ImportResult['errores'] = [];
  let importados = 0;
  rows.forEach((r, i) => {
    try {
      const codigo = (r.codigo_estacion || r.codigo || r.estacion || '').trim();
      const st = mockEstaciones().find((e) => e.id === r.estacion_id) ?? mockEstaciones().find((e) => e.codigo.toLowerCase() === codigo.toLowerCase());
      if (!r.estacion_id && !codigo) throw new Error('Falta estacionId o codigoEstacion');
      if (!st) throw new Error(`Código de estación no encontrado: ${codigo}`);
      if (!st.activa) throw new Error(`Estación ${st.codigo} desactivada`);
      const fechaHora = new Date(r.fecha_hora || r.fechahora || r.fecha);
      if (Number.isNaN(fechaHora.getTime())) throw new Error(`Fecha/hora inválida: ${r.fecha_hora || r.fecha}`);

      if (tipo === 'mediciones') {
        const c = (r.contaminante || '').toUpperCase() as Contaminante;
        if (!(c in RANGO_MAX)) throw new Error(`Contaminante inválido: ${r.contaminante}`);
        const unidad = r.unidad === 'µg/m³' ? 'ug/m3' : r.unidad;
        if (unidad !== 'ug/m3' && unidad !== 'ppm') throw new Error(`Unidad inválida (use ug/m3 o ppm): ${r.unidad}`);
        mockInsertMedicion({ estacionId: st.id, contaminante: c, valor: Number(r.valor), unidad, fechaHora: fechaHora.toISOString() }, 'csv');
      } else {
        const temp = Number(r.temperatura_c ?? r.temperatura);
        const vel = Number(r.velocidad_viento ?? r.velocidad);
        if (!Number.isFinite(temp) || temp < -60 || temp > 65) throw new Error(`Temperatura fuera de rango (-60 a 65 °C): ${r.temperatura_c}`);
        if (!Number.isFinite(vel) || vel < 0 || vel > 250) throw new Error(`Velocidad del viento inválida (0 a 250): ${r.velocidad_viento}`);
        const uv = (r.unidad_viento || 'km/h') as UnidadViento;
        if (uv !== 'm/s' && uv !== 'km/h') throw new Error(`Unidad de viento inválida (m/s o km/h): ${r.unidad_viento}`);
        const rawDeg = r.direccion_grados ?? r.grados;
        const deg = rawDeg !== undefined && rawDeg !== '' ? Number(rawDeg) : undefined;
        if (deg !== undefined && (!Number.isFinite(deg) || deg < 0 || deg >= 360)) throw new Error(`Dirección en grados inválida (0 a <360): ${rawDeg}`);
        const card = (r.direccion_cardinal ?? r.cardinal ?? '').toUpperCase();
        mockInsertMeteo({
          estacionId: st.id, fechaHora: fechaHora.toISOString(), temperaturaC: temp, velocidadViento: vel, unidadViento: uv,
          direccionGrados: deg, direccionCardinal: card ? (card as (typeof CARDINALES)[number]) : undefined,
        });
      }
      importados++;
    } catch (e) {
      errores.push({ fila: i + 2, motivo: e instanceof Error ? e.message : 'Error al procesar fila' });
    }
  });
  return { totalFilas: rows.length, importados, errores };
}
