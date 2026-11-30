import type { Contaminante, EstacionMonitoreo } from '../types/contracts';
import { listMediciones } from './capture';

/**
 * RF-08: consulta por día/semana/mes/año y comparación entre fechas.
 * El backend aún no expone /analisis/comparar-fechas (solo está en el contrato), así que se agrupa aquí a partir de
 * GET /mediciones con rango de fechas. Las fechas se interpretan en hora local.
 */
export type Gran = 'dia' | 'semana' | 'mes' | 'anio';

export interface Detalle { etiqueta: string; promedio: number | null; maximo: number | null; minimo: number | null; muestras: number }
export interface Evolucion {
  etiquetas: string[]; global: (number | null)[]; porEstacion: { nombre: string; valores: (number | null)[] }[];
  detalle: Detalle[]; stats: { promedio: number; maximo: number; minimo: number; muestras: number; picoEtiqueta: string } | null;
}
export interface CompFecha {
  fecha: string; perfilHorario: (number | null)[]; porEstacion: Record<string, number>;
  stats: { promedio: number; maximo: number; minimo: number; muestras: number } | null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const r2 = (x: number) => Math.round(x * 100) / 100;
const utcDay = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());

export const fechaInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDia = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

/** `ancla`: 'YYYY-MM-DD' (día y semana), 'YYYY-MM' (mes) o 'YYYY' (año). */
export function rangoDe(gran: Gran, ancla: string) {
  if (gran === 'dia') {
    const inicio = parseDia(ancla);
    return { inicio, fin: new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 1), etiquetas: Array.from({ length: 24 }, (_, i) => `${pad(i)}h`), idx: (d: Date) => d.getHours() };
  }
  if (gran === 'semana') {
    const a = parseDia(ancla);
    const inicio = new Date(a.getFullYear(), a.getMonth(), a.getDate() - ((a.getDay() + 6) % 7)); // lunes
    return {
      inicio, fin: new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 7),
      etiquetas: Array.from({ length: 7 }, (_, i) => `${DIAS[i]} ${new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i).getDate()}`),
      idx: (d: Date) => Math.round((utcDay(d) - utcDay(inicio)) / 864e5),
    };
  }
  if (gran === 'mes') {
    const [y, m] = ancla.split('-').map(Number);
    const inicio = new Date(y, m - 1, 1), fin = new Date(y, m, 1);
    const n = new Date(y, m, 0).getDate();
    return { inicio, fin, etiquetas: Array.from({ length: n }, (_, i) => String(i + 1)), idx: (d: Date) => d.getDate() - 1 };
  }
  const y = Number(ancla);
  return { inicio: new Date(y, 0, 1), fin: new Date(y + 1, 0, 1), etiquetas: MESES.map((m) => m), idx: (d: Date) => d.getMonth() };
}

interface Acum { s: number; n: number; mx: number; mn: number }
const nuevo = (): Acum => ({ s: 0, n: 0, mx: -Infinity, mn: Infinity });
const sumar = (a: Acum, v: number) => { a.s += v; a.n++; a.mx = Math.max(a.mx, v); a.mn = Math.min(a.mn, v); };
const prom = (a?: Acum) => (a && a.n ? r2(a.s / a.n) : null);

export async function evolucion(c: Contaminante, gran: Gran, ancla: string, estaciones: EstacionMonitoreo[], estacionId?: string): Promise<Evolucion> {
  const { inicio, fin, etiquetas, idx } = rangoDe(gran, ancla);
  const filas = await listMediciones({ contaminante: c, estacionId, desde: inicio.toISOString(), hasta: new Date(fin.getTime() - 1).toISOString(), limit: 20000 });
  const n = etiquetas.length;
  const glob = Array.from({ length: n }, nuevo);
  const todo = nuevo();
  const porEst = new Map<string, Acum[]>();
  for (const m of filas) {
    const i = idx(new Date(m.fechaHora));
    if (i < 0 || i >= n) continue;
    sumar(glob[i], m.valor); sumar(todo, m.valor);
    if (!porEst.has(m.estacionId)) porEst.set(m.estacionId, Array.from({ length: n }, nuevo));
    sumar(porEst.get(m.estacionId)![i], m.valor);
  }
  const detalle: Detalle[] = glob.map((a, i) => ({
    etiqueta: etiquetas[i], promedio: prom(a), maximo: a.n ? r2(a.mx) : null, minimo: a.n ? r2(a.mn) : null, muestras: a.n,
  }));
  let pico = -1;
  detalle.forEach((d, i) => { if (d.promedio !== null && (pico < 0 || d.promedio > detalle[pico].promedio!)) pico = i; });
  return {
    etiquetas, global: detalle.map((d) => d.promedio),
    porEstacion: estaciones.filter((s) => porEst.has(s.id)).map((s) => ({ nombre: s.nombre, valores: porEst.get(s.id)!.map(prom) })),
    detalle,
    stats: todo.n ? { promedio: r2(todo.s / todo.n), maximo: r2(todo.mx), minimo: r2(todo.mn), muestras: todo.n, picoEtiqueta: etiquetas[pico] } : null,
  };
}

/** RF-08.2: perfil horario y promedio por estación de cada fecha (YYYY-MM-DD). */
export async function compararFechas(c: Contaminante, fechas: string[], estaciones: EstacionMonitoreo[]): Promise<CompFecha[]> {
  const nombre = new Map(estaciones.map((s) => [s.id, s.nombre]));
  return Promise.all(fechas.map(async (f) => {
    const inicio = parseDia(f), fin = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 1);
    const filas = await listMediciones({ contaminante: c, desde: inicio.toISOString(), hasta: new Date(fin.getTime() - 1).toISOString(), limit: 5000 });
    const horas = Array.from({ length: 24 }, nuevo), todo = nuevo(), est = new Map<string, Acum>();
    for (const m of filas) {
      sumar(horas[new Date(m.fechaHora).getHours()], m.valor); sumar(todo, m.valor);
      if (!est.has(m.estacionId)) est.set(m.estacionId, nuevo());
      sumar(est.get(m.estacionId)!, m.valor);
    }
    const porEstacion: Record<string, number> = {};
    est.forEach((a, id) => { porEstacion[nombre.get(id) ?? id] = r2(a.s / a.n); });
    return {
      fecha: f, perfilHorario: horas.map(prom), porEstacion,
      stats: todo.n ? { promedio: r2(todo.s / todo.n), maximo: r2(todo.mx), minimo: r2(todo.mn), muestras: todo.n } : null,
    };
  }));
}
