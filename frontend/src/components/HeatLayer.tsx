import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { Umbral } from '../api/monitoring';
import type { Celda } from '../types/interpolation';
import { hexToRgb, nivelDe } from '../utils/colors';

const key = (x: number) => x.toFixed(6);

/**
 * Pinta la malla estimada como una imagen (una celda = un píxel) coloreada con los umbrales.
 * Con `corte`, las celdas por debajo se atenúan para resaltar las zonas críticas (mapa de calor, RF-07.4).
 */
export default function HeatLayer({ celdas, umbrales, corte }: { celdas: Celda[]; umbrales: Umbral[]; corte?: number }) {
  const map = useMap();
  const fitted = useRef(false);
  useEffect(() => {
    if (!celdas.length || !umbrales.length) return;
    const latKeys = [...new Set(celdas.map((c) => key(c.latitud)))].sort((a, b) => Number(b) - Number(a)); // norte → sur
    const lonKeys = [...new Set(celdas.map((c) => key(c.longitud)))].sort((a, b) => Number(a) - Number(b));
    const ri = new Map(latKeys.map((k, i) => [k, i]));
    const ci = new Map(lonKeys.map((k, i) => [k, i]));
    const w = lonKeys.length, h = latKeys.length;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    for (const c of celdas) {
      const i = ri.get(key(c.latitud))!, j = ci.get(key(c.longitud))!;
      const [r, g, b] = hexToRgb(nivelDe(c.valorEstimado, umbrales).color);
      const o = (i * w + j) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b;
      img.data[o + 3] = corte !== undefined && c.valorEstimado < corte ? 55 : 255;
    }
    ctx.putImageData(img, 0, 0);
    const maxLat = Number(latKeys[0]), minLat = Number(latKeys[h - 1]);
    const minLon = Number(lonKeys[0]), maxLon = Number(lonKeys[w - 1]);
    const dLat = h > 1 ? (maxLat - minLat) / (h - 1) : 0.01, dLon = w > 1 ? (maxLon - minLon) / (w - 1) : 0.01;
    const bounds = L.latLngBounds([minLat - dLat / 2, minLon - dLon / 2], [maxLat + dLat / 2, maxLon + dLon / 2]);
    const overlay = L.imageOverlay(canvas.toDataURL(), bounds, { opacity: 0.7, interactive: false });
    overlay.addTo(map);
    if (!fitted.current) { map.fitBounds(bounds, { padding: [24, 24] }); fitted.current = true; }
    return () => { overlay.remove(); };
  }, [celdas, umbrales, corte, map]);
  return null;
}
