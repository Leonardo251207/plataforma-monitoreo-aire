import type { InterpolacionRequest, InterpolacionResponse, Celda } from '../types/interpolation';

/**
 * IDW local (solo modo demo / respaldo cuando el motor de Ian aún no responde).
 * Misma forma de respuesta que POST /calc/interpolar. Para KRIGING devuelve IDW con una
 * varianza aproximada, y así la interfaz es utilizable; el cálculo real lo hace el motor.
 */
export function idwLocal(req: InterpolacionRequest): InterpolacionResponse {
  const pts = req.estaciones;
  if (pts.length < 2) throw new Error('Se necesitan al menos 2 estaciones con datos para interpolar');
  const lats = pts.map((p) => p.latitud), lons = pts.map((p) => p.longitud);
  const padLat = Math.max((Math.max(...lats) - Math.min(...lats)) * 0.25, 0.03);
  const padLon = Math.max((Math.max(...lons) - Math.min(...lons)) * 0.25, 0.03);
  const minLat = Math.min(...lats) - padLat, maxLat = Math.max(...lats) + padLat;
  const minLon = Math.min(...lons) - padLon, maxLon = Math.max(...lons) + padLon;
  const n = req.resolucionGrid;
  const celdas: Celda[] = [];
  let min = Infinity, max = -Infinity, sum = 0, pmax = { latitud: 0, longitud: 0, valor: -Infinity };

  for (let i = 0; i < n; i++) {
    const lat = maxLat - ((maxLat - minLat) * i) / (n - 1); // norte → sur
    for (let j = 0; j < n; j++) {
      const lon = minLon + ((maxLon - minLon) * j) / (n - 1);
      let num = 0, den = 0, dmin = Infinity;
      for (const p of pts) {
        const dx = (lon - p.longitud) * Math.cos((lat * Math.PI) / 180), dy = lat - p.latitud;
        const d = Math.hypot(dx, dy);
        dmin = Math.min(dmin, d);
        if (d < 1e-9) { num = p.valorReal; den = 1; break; }
        const w = 1 / Math.pow(d, req.potenciaIdw);
        num += w * p.valorReal; den += w;
      }
      const v = num / den;
      celdas.push({ latitud: lat, longitud: lon, valorEstimado: v, esEstimacion: true,
        varianzaError: req.metodo === 'KRIGING' ? dmin * dmin * 1e3 : null });
      min = Math.min(min, v); max = Math.max(max, v); sum += v;
      if (v > pmax.valor) pmax = { latitud: lat, longitud: lon, valor: v };
    }
  }
  const r = (x: number) => Math.round(x * 100) / 100;
  return {
    contaminante: req.contaminante, metodo: req.metodo, fechaHora: req.fechaHora, esEstimacion: true,
    estadisticas: { minimo: r(min), maximo: r(max), promedio: r(sum / celdas.length), puntoMaximo: { ...pmax, valor: r(pmax.valor) } },
    celdas,
  };
}
