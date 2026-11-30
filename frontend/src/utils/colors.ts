import L from 'leaflet';
import { textOn } from './labels';
import { fmtValor } from './levels';

export { nivelDe, fmtValor, hexToRgb } from './levels';

/** Burbuja numérica estilo waqi.info (medición real de estación). */
export const bubbleIcon = (valor: number | undefined, color: string, critico = false) =>
  L.divIcon({
    className: 'aqi-bubble-wrap',
    html: `<div class="aqi-bubble${critico ? ' crit' : ''}" style="background:${color};color:${textOn(color)}">${valor === undefined ? '–' : fmtValor(valor)}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });

