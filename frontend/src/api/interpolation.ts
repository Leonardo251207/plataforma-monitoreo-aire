import { CALC_URL, USE_MOCK } from '../config';
import { ApiError, getToken } from './client';
import type { Contaminante, EstacionMonitoreo, MetodoInterpolacion } from '../types/contracts';
import type { InterpolacionRequest, InterpolacionResponse, PuntoEstacion } from '../types/interpolation';
import { listMediciones } from './capture';
import { idwLocal } from '../utils/idw';

export interface DatosEstaciones { puntos: PuntoEstacion[]; fechas: Record<string, string>; sinDatos: string[] }

/** Para cada estación activa toma la medición más reciente a la fecha/hora elegida (<= fechaHora). */
export async function datosParaInterpolar(estaciones: EstacionMonitoreo[], c: Contaminante, fechaHoraIso: string): Promise<DatosEstaciones> {
  const filas = await listMediciones({ contaminante: c, limit: 500 });
  const tope = new Date(fechaHoraIso).getTime();
  const puntos: PuntoEstacion[] = [];
  const fechas: Record<string, string> = {};
  const sinDatos: string[] = [];
  for (const s of estaciones) {
    const m = filas.filter((x) => x.estacionId === s.id && new Date(x.fechaHora).getTime() <= tope)
      .sort((a, b) => b.fechaHora.localeCompare(a.fechaHora))[0];
    if (!m) { sinDatos.push(s.nombre); continue; }
    puntos.push({ estacionId: s.id, codigo: s.codigo, latitud: s.latitud, longitud: s.longitud, elevacionMsnm: s.elevacionMsnm, valorReal: m.valor });
    fechas[s.id] = m.fechaHora;
  }
  return { puntos, fechas, sinDatos };
}

/** FastAPI devuelve `detail` como texto (errores de negocio) o como lista de objetos {msg, loc} (422 de validación). */
function detalleError(data: unknown): string | undefined {
  const d = (data as { detail?: unknown }).detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d)) return d.map((x) => (x as { msg?: string }).msg ?? JSON.stringify(x)).join('; ');
  return (data as { error?: string }).error;
}

export interface OpcionesInterp { metodo: MetodoInterpolacion; resolucionGrid: number; potenciaIdw: number }

export async function interpolar(c: Contaminante, fechaHoraIso: string, puntos: PuntoEstacion[], o: OpcionesInterp): Promise<{ data: InterpolacionResponse; respaldo: boolean }> {
  const body: InterpolacionRequest = {
    contaminante: c, metodo: o.metodo, fechaHora: fechaHoraIso, resolucionGrid: o.resolucionGrid,
    potenciaIdw: o.potenciaIdw, variograma: 'spherical', estaciones: puntos,
  };
  if (puntos.length < 2) throw new ApiError(400, 'Se necesitan al menos 2 estaciones con datos para generar el mapa');
  if (USE_MOCK) return { data: idwLocal(body), respaldo: true };

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  // Si el motor de Ian aún no expone /calc/interpolar (404/405/501/502/503/504) o no está levantado, se usa el cálculo local
  // de respaldo y la interfaz lo avisa con una etiqueta visible.
  const respaldo = () => ({ data: idwLocal(body), respaldo: true });
  let res: Response;
  try { res = await fetch(`${CALC_URL}/interpolar`, { method: 'POST', headers, body: JSON.stringify(body) }); }
  catch { return respaldo(); }
  // 502/503/504: el proxy HTTPS (Caddy/nginx) no alcanza al motor, es decir, el motor aún no está desplegado o está caído.
  if ([404, 405, 501, 502, 503, 504].includes(res.status)) return respaldo();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, detalleError(data) ?? `Error ${res.status} del motor de cálculo`);
  return { data: data as InterpolacionResponse, respaldo: false };
}
