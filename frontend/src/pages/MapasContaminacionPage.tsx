import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMapEvents } from 'react-leaflet';
import HeatLayer from '../components/HeatLayer';
import { Clock, Download, Info, TriangleAlert } from 'lucide-react';
import { api } from '../api/client';
import { USE_MOCK } from '../config';
import { getEstaciones, getUmbrales, type Umbral } from '../api/monitoring';
import { datosParaInterpolar, interpolar, type DatosEstaciones } from '../api/interpolation';
import type { Contaminante, EstacionMonitoreo, MetodoInterpolacion } from '../types/contracts';
import type { Celda, InterpolacionResponse } from '../types/interpolation';
import { contLabel, nivelLabel } from '../utils/labels';
import { bubbleIcon, fmtValor, nivelDe } from '../utils/colors';
import { CONTAMINANTES, descargarBlob, fechaCorta, localInputToIso, nowLocalInput, unidadDefault, unidadLabel } from '../utils/capture';

const CENTRO: [number, number] = [19.42, -99.12];
interface Sonda { lat: number; lon: number; valor: number; varianza?: number | null }

/** Clic sobre el mapa → valor estimado de la celda más cercana. */
function ClickProbe({ celdas, onProbe }: { celdas: Celda[]; onProbe: (s: Sonda | null) => void }) {
  useMapEvents({
    click: (e) => {
      if (!celdas.length) return;
      let best = celdas[0], bd = Infinity;
      for (const c of celdas) {
        const d = (c.latitud - e.latlng.lat) ** 2 + (c.longitud - e.latlng.lng) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      const lats = celdas.map((c) => c.latitud);
      const paso = (Math.max(...lats) - Math.min(...lats)) / Math.sqrt(celdas.length);
      if (Math.sqrt(bd) > paso * 1.5) return onProbe(null); // fuera de la malla
      onProbe({ lat: e.latlng.lat, lon: e.latlng.lng, valor: best.valorEstimado, varianza: best.varianzaError });
    },
  });
  return null;
}

export default function MapasContaminacionPage() {
  const [cont, setCont] = useState<Contaminante>('PM2.5');
  const [metodo, setMetodo] = useState<MetodoInterpolacion>('IDW');
  const [fecha, setFecha] = useState(nowLocalInput());
  const [res, setRes] = useState(40);
  const [pot, setPot] = useState(2);
  const [estaciones, setEstaciones] = useState<EstacionMonitoreo[]>([]);
  const [umbrales, setUmbrales] = useState<Umbral[]>([]);
  const [datos, setDatos] = useState<DatosEstaciones | null>(null);
  const [out, setOut] = useState<{ data: InterpolacionResponse; respaldo: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sonda, setSonda] = useState<Sonda | null>(null);
  const [exportando, setExportando] = useState<'PNG' | 'PDF' | null>(null);
  const seq = useRef(0);

  async function exportarMapa(formato: 'PNG' | 'PDF') {
    if (USE_MOCK) {
      setError('La exportación de mapas PNG/PDF requiere el backend activo.');
      return;
    }
    setExportando(formato);
    setError('');
    try {
      const muestraCeldas = celdas.slice(0, 400).map((c) => ({
        latitud: c.latitud,
        longitud: c.longitud,
        valorEstimado: c.valorEstimado,
      }));
      const { blob, filename } = await api.postBlob('/reportes/exportar-mapa', {
        contaminante: cont,
        formato,
        titulo: `Mapa ${contLabel(cont)} (${metodo}) - ${fechaCorta(localInputToIso(fecha))}`,
        celdasInterpoladas: muestraCeldas,
      });
      descargarBlob(blob, filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al exportar mapa');
    } finally {
      setExportando(null);
    }
  }

  useEffect(() => { getEstaciones(true).then(setEstaciones).catch((e) => setError(e.message)); }, []);
  useEffect(() => { getUmbrales(cont).then(setUmbrales).catch((e) => setError(e.message)); }, [cont]);

  useEffect(() => {
    if (!estaciones.length) return;
    const id = ++seq.current;
    setLoading(true); setError(''); setSonda(null);
    const t = setTimeout(async () => {
      try {
        const iso = localInputToIso(fecha);
        const d = await datosParaInterpolar(estaciones, cont, iso);
        const r = await interpolar(cont, iso, d.puntos, { metodo, resolucionGrid: res, potenciaIdw: pot });
        if (id !== seq.current) return;
        setDatos(d); setOut(r);
      } catch (e) {
        if (id !== seq.current) return;
        setOut(null); setError(e instanceof Error ? e.message : 'Error al generar el mapa');
      } finally { if (id === seq.current) setLoading(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [estaciones, cont, metodo, fecha, res, pot]);

  const unidad = unidadLabel(unidadDefault(cont));
  const celdas = useMemo(() => out?.data.celdas ?? [], [out]);
  const st = out?.data.estadisticas;

  return (
    <div className="maps-page">
      <div className="map-toolbar">
        {CONTAMINANTES.map((c) => (
          <button key={c} className={c === cont ? 'chip on' : 'chip'} onClick={() => setCont(c)}>{contLabel(c)}</button>
        ))}
      </div>
      <div className="map-toolbar sub">
        <div className="seg" role="group" aria-label="Método de interpolación">
          {(['IDW', 'KRIGING'] as const).map((m) => (
            <button key={m} className={m === metodo ? 'on' : ''} onClick={() => setMetodo(m)}>{m === 'KRIGING' ? 'Kriging' : 'IDW'}</button>
          ))}
        </div>
        <label className="inline"><Clock size={15} />
          <input type="datetime-local" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} />
        </label>
        <button className="secondary sm" onClick={() => setFecha(nowLocalInput())}>Ahora</button>
        <label className="inline">Resolución
          <select value={res} onChange={(e) => setRes(Number(e.target.value))}>{[20, 40, 60, 80].map((n) => <option key={n} value={n}>{n}×{n}</option>)}</select>
        </label>
        {metodo === 'IDW' && (
          <label className="inline">Potencia
            <select value={pot} onChange={(e) => setPot(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
        )}
      </div>

      <div className="maps-layout">
        <div className="map-wrap">
          <MapContainer center={CENTRO} zoom={10} className="map">
            <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <HeatLayer celdas={celdas} umbrales={umbrales} />
            <ClickProbe celdas={celdas} onProbe={setSonda} />
            {datos && estaciones.filter((s) => datos.fechas[s.id]).map((s) => {
              const p = datos.puntos.find((x) => x.estacionId === s.id)!;
              const { color, nivel } = nivelDe(p.valorReal, umbrales);
              return (
                <Marker key={s.id} position={[s.latitud, s.longitud]} icon={bubbleIcon(p.valorReal, color)}>
                  <Popup>
                    <strong>{s.nombre}</strong><br />
                    {contLabel(cont)}: <b>{p.valorReal} {unidad}</b> — {nivel}<br />
                    <small>Medición real · {fechaCorta(datos.fechas[s.id])}</small>
                  </Popup>
                </Marker>
              );
            })}
            {sonda && (
              <Popup position={[sonda.lat, sonda.lon]} eventHandlers={{ remove: () => setSonda(null) }}>
                <strong>Valor estimado</strong><br />
                {contLabel(cont)}: <b>{fmtValor(sonda.valor)} {unidad}</b> — {nivelDe(sonda.valor, umbrales).nivel}<br />
                {sonda.varianza != null && <small>Varianza del error: {sonda.varianza.toFixed(2)}<br /></small>}
                <small>Estimación por interpolación, no es una medición directa</small>
              </Popup>
            )}
          </MapContainer>
          {loading && <div className="map-badge">Calculando…</div>}
          <div className="legend">
            {[...umbrales].sort((a, b) => a.valorMin - b.valorMin).map((u) => (
              <span key={u.id}><i style={{ background: u.colorHex }} />{nivelLabel(u.nivel)}</span>
            ))}
          </div>
        </div>

        <aside className="maps-panel">
          {error && <div className="error">{error}</div>}
          {out?.respaldo && (
            <div className="notice"><Info size={16} /> Cálculo local de respaldo: el motor de interpolación (puerto 8000) no respondió. {metodo === 'KRIGING' && 'En este modo Kriging se aproxima con IDW.'}</div>
          )}
          <h2>{contLabel(cont)} · {metodo === 'KRIGING' ? 'Kriging' : 'IDW'}</h2>
          <p className="muted small">Superficie <b>estimada</b> por interpolación a las {fechaCorta(localInputToIso(fecha))}. Los círculos con número son <b>mediciones reales</b> de las estaciones.</p>
          {st ? (
            <div className="stats two">
              <div className="stat"><b>{fmtValor(st.minimo)}</b><span>Mínimo ({unidad})</span></div>
              <div className="stat"><b>{fmtValor(st.maximo)}</b><span>Máximo ({unidad})</span></div>
              <div className="stat"><b>{fmtValor(st.promedio)}</b><span>Promedio ({unidad})</span></div>
              <div className="stat"><b>{datos?.puntos.length ?? 0}</b><span>Estaciones usadas</span></div>
            </div>
          ) : !loading && !error && <p className="muted">Sin datos para mostrar.</p>}
          {st && (
            <p className="small">Punto máximo: <b>{fmtValor(st.puntoMaximo.valor)} {unidad}</b> en {st.puntoMaximo.latitud.toFixed(4)}, {st.puntoMaximo.longitud.toFixed(4)}</p>
          )}
          {!!datos?.sinDatos.length && (
            <div className="notice warn"><TriangleAlert size={16} /> Sin medición hasta esa fecha: {datos.sinDatos.join(', ')}.</div>
          )}
          <p className="muted small">Haz clic en el mapa para ver el valor estimado en ese punto.</p>
          <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
            <button className="secondary sm" disabled={exportando !== null} onClick={() => exportarMapa('PNG')}>
              <Download size={14} /> {exportando === 'PNG' ? 'Exportando…' : 'Exportar PNG'}
            </button>
            <button className="secondary sm" disabled={exportando !== null} onClick={() => exportarMapa('PDF')}>
              <Download size={14} /> {exportando === 'PDF' ? 'Exportando…' : 'Exportar PDF'}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
