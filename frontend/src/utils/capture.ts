import type { Contaminante, UnidadContaminante } from '../types/contracts';
import type { DireccionCardinal } from '../types/capture';

export const CONTAMINANTES: Contaminante[] = ['PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3'];
export const UNIDADES: UnidadContaminante[] = ['ug/m3', 'ppm'];
export const unidadLabel = (u: string) => (u === 'ug/m3' ? 'µg/m³' : u);
/** Unidad habitual por contaminante (el usuario puede cambiarla). */
export const unidadDefault = (c: Contaminante): UnidadContaminante => (c === 'CO' ? 'ppm' : 'ug/m3');
/** Espejo de rango_valido_max del seed; solo lo usa el modo demo (el backend valida con su BD). */
export const RANGO_MAX: Record<Contaminante, number> = { 'PM2.5': 1000, PM10: 2000, NO2: 2000, SO2: 2000, CO: 100, O3: 1000 };

export const CARDINALES: DireccionCardinal[] = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const CARD_DEG: Record<DireccionCardinal, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SO: 225, O: 270, NO: 315 };
export const cardinalToDeg = (c: DireccionCardinal) => CARD_DEG[c];
export const degToCardinal = (deg: number): DireccionCardinal =>
  CARDINALES[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

const pad = (n: number) => String(n).padStart(2, '0');
/** ISO → valor para <input type="datetime-local"> en hora local. */
export const toLocalInput = (iso: string | Date) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const nowLocalInput = () => toLocalInput(new Date());
export const localInputToIso = (v: string) => new Date(v).toISOString();
export const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

const nowHourIso = () => { const d = new Date(); d.setMinutes(0, 0, 0); return d.toISOString(); };
export const PLANTILLAS = {
  mediciones: () => `codigo_estacion,contaminante,valor,unidad,fecha_hora\nSINAICA-SAC,PM2.5,52.4,ug/m3,${nowHourIso()}\nSINAICA-SAC,CO,2.1,ppm,${nowHourIso()}\n`,
  meteorologia: () => `codigo_estacion,fecha_hora,temperatura_c,velocidad_viento,unidad_viento,direccion_grados,direccion_cardinal\nSINAICA-SAC,${nowHourIso()},23.1,8.5,km/h,45,NE\n`,
};
export function descargarTexto(nombre: string, texto: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + texto], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}

export function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
