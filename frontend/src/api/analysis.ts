import { api, ApiError } from './client';
import { USE_MOCK } from '../config';
import type { Contaminante, EstacionMonitoreo } from '../types/contracts';
import type { Umbral } from './monitoring';
import { listMediciones } from './capture';
import { nivelDe } from '../utils/levels';
import { descargarBlob, descargarTexto } from '../utils/capture';

export interface EstacionStat {
  estacionId: string; codigo: string; nombre: string; latitud: number; longitud: number;
  muestras: number; minimo: number; maximo: number; promedio: number; nivel: string; color: string; critica: boolean;
}
export interface Analisis {
  muestras: number;
  global: { minimo: number; maximo: number; promedio: number; estacionMax: string; estacionMin: string; fechaMax: string } | null;
  ranking: EstacionStat[];
  sinDatos: string[];
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/**
 * RF-07.1, 07.3, 07.5 y 07.6: estadísticas y ranking por estación en el periodo elegido.
 * El backend aún no expone /analisis/zonas-criticas (solo está en el contrato), así que se calcula aquí con las
 * mediciones, con la misma lógica que el reporte "zonas_criticas" de Leonardo (promedio por estación, de mayor a menor).
 */
export async function analizar(c: Contaminante, estaciones: EstacionMonitoreo[], umbrales: Umbral[], corte: number | undefined,
  desde?: string, hasta?: string): Promise<Analisis> {
  const filas = await listMediciones({ contaminante: c, desde, hasta, limit: 5000 });
  const activas = new Map(estaciones.map((s) => [s.id, s]));
  const porEst = new Map<string, typeof filas>();
  for (const m of filas) if (activas.has(m.estacionId)) porEst.set(m.estacionId, [...(porEst.get(m.estacionId) ?? []), m]);

  const ranking: EstacionStat[] = [];
  const sinDatos: string[] = [];
  for (const s of estaciones) {
    const l = porEst.get(s.id);
    if (!l?.length) { sinDatos.push(s.nombre); continue; }
    const v = l.map((x) => x.valor);
    const prom = v.reduce((a, b) => a + b, 0) / v.length;
    const { color, nivel } = nivelDe(prom, umbrales);
    ranking.push({
      estacionId: s.id, codigo: s.codigo, nombre: s.nombre, latitud: s.latitud, longitud: s.longitud, muestras: v.length,
      minimo: r2(Math.min(...v)), maximo: r2(Math.max(...v)), promedio: r2(prom), nivel, color,
      critica: corte !== undefined && prom >= corte,
    });
  }
  ranking.sort((a, b) => b.promedio - a.promedio);

  const usadas = filas.filter((m) => activas.has(m.estacionId));
  let global: Analisis['global'] = null;
  if (usadas.length) {
    const mx = usadas.reduce((a, b) => (b.valor > a.valor ? b : a));
    const mn = usadas.reduce((a, b) => (b.valor < a.valor ? b : a));
    global = {
      minimo: r2(mn.valor), maximo: r2(mx.valor), promedio: r2(usadas.reduce((a, b) => a + b.valor, 0) / usadas.length),
      estacionMax: activas.get(mx.estacionId)!.nombre, estacionMin: activas.get(mn.estacionId)!.nombre, fechaMax: mx.fechaHora,
    };
  }
  return { muestras: usadas.length, global, ranking, sinDatos };
}

/** RF-07.7: reporte de zonas con mayor concentración. Real: lo genera el backend (PDF/CSV). Demo: CSV local. */
export async function descargarReporte(c: Contaminante, formato: 'PDF' | 'CSV', a: Analisis, desde?: string, hasta?: string) {
  if (!USE_MOCK) {
    const { blob, filename } = await api.postBlob('/reportes/generar', { tipoReporte: 'zonas_criticas', formato, contaminante: c, desde, hasta });
    return descargarBlob(blob, filename);
  }
  if (formato === 'PDF') throw new ApiError(400, 'En modo demo solo se genera CSV. El PDF lo produce el backend real.');
  const esc = (t: string) => `"${t.replace(/"/g, '""')}"`;
  const filas = a.ranking.map((r, i) => [i + 1, r.codigo, esc(r.nombre), r.promedio, r.maximo, r.minimo, r.muestras, esc(r.nivel), r.critica ? 'Sí' : 'No'].join(','));
  descargarTexto(`zonas_criticas_${c}.csv`, ['posicion,codigo,estacion,promedio,maximo,minimo,muestras,nivel,critica', ...filas].join('\n') + '\n');
}
