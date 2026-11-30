import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import { Download, FileText, Save, TriangleAlert, CircleCheck } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/Toast';
import HeatLayer from '../components/HeatLayer';
import { getEstaciones, getUmbrales, updateUmbral, type Umbral } from '../api/monitoring';
import { analizar, descargarReporte, type Analisis } from '../api/analysis';
import { interpolar } from '../api/interpolation';
import type { Contaminante, EstacionMonitoreo } from '../types/contracts';
import type { InterpolacionResponse } from '../types/interpolation';
import { contLabel, nivelLabel } from '../utils/labels';
import { bubbleIcon, fmtValor } from '../utils/colors';
import { validarUmbral } from '../utils/levels';
import { CONTAMINANTES, fechaCorta, localInputToIso, toLocalInput, unidadDefault, unidadLabel } from '../utils/capture';

type Periodo = '24h' | '7d' | '30d' | 'todo' | 'custom';
const CENTRO: [number, number] = [19.42, -99.12];

function rango(p: Periodo, ini: string, fin: string): { desde?: string; hasta?: string } {
  if (p === 'todo') return {};
  if (p === 'custom') return { desde: ini ? localInputToIso(ini) : undefined, hasta: fin ? localInputToIso(fin) : undefined };
  const horas = p === '24h' ? 24 : p === '7d' ? 168 : 720;
  return { desde: new Date(Date.now() - horas * 3600_000).toISOString() };
}

export default function ZonasCriticasPage() {
  const { user } = useAuth();
  const { toast, notify } = useToast();
  const puedeReporte = user?.rol !== 'Consulta'; // el backend solo permite generar reportes a Admin, Analista y Técnico
  const [cont, setCont] = useState<Contaminante>('PM2.5');
  const [periodo, setPeriodo] = useState<Periodo>('7d');
  const [ini, setIni] = useState(toLocalInput(new Date(Date.now() - 7 * 86400_000)));
  const [fin, setFin] = useState(toLocalInput(new Date()));
  const [corteNivel, setCorteNivel] = useState('Danino_Sensibles');
  const [estaciones, setEstaciones] = useState<EstacionMonitoreo[]>([]);
  const [umbrales, setUmbrales] = useState<Umbral[]>([]);
  const [recarga, setRecarga] = useState(0);
  const [analisis, setAnalisis] = useState<Analisis | null>(null);
  const [calor, setCalor] = useState<InterpolacionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const seq = useRef(0);

  useEffect(() => { getEstaciones(true).then(setEstaciones).catch((e) => setError(e.message)); }, []);
  useEffect(() => { getUmbrales(cont).then(setUmbrales).catch((e) => setError(e.message)); }, [cont, recarga]);

  const ordenados = useMemo(() => [...umbrales].sort((a, b) => a.valorMin - b.valorMin), [umbrales]);
  const corteU = ordenados.find((u) => u.nivel === corteNivel) ?? ordenados[Math.min(2, ordenados.length - 1)];
  const corte = corteU?.valorMin;
  const unidad = unidadLabel(unidadDefault(cont));

  useEffect(() => {
    if (!estaciones.length || !ordenados.length) return;
    const id = ++seq.current;
    setLoading(true); setError('');
    const t = setTimeout(async () => {
      try {
        const { desde, hasta } = rango(periodo, ini, fin);
        const a = await analizar(cont, estaciones, ordenados, corte, desde, hasta);
        let heat: InterpolacionResponse | null = null;
        if (a.ranking.length >= 2) {
          const puntos = a.ranking.map((r) => {
            const s = estaciones.find((e) => e.id === r.estacionId)!;
            return { estacionId: r.estacionId, codigo: r.codigo, latitud: r.latitud, longitud: r.longitud, elevacionMsnm: s.elevacionMsnm, valorReal: r.promedio };
          });
          heat = (await interpolar(cont, hasta ?? new Date().toISOString(), puntos, { metodo: 'IDW', resolucionGrid: 40, potenciaIdw: 2 })).data;
        }
        if (id !== seq.current) return;
        setAnalisis(a); setCalor(heat);
      } catch (e) {
        if (id !== seq.current) return;
        setAnalisis(null); setCalor(null); setError(e instanceof Error ? e.message : 'Error al analizar');
      } finally { if (id === seq.current) setLoading(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [estaciones, ordenados, cont, periodo, ini, fin, corte]);

  const criticas = analisis?.ranking.filter((r) => r.critica) ?? [];
  const pctCritico = useMemo(() => {
    if (!calor || corte === undefined) return null;
    return Math.round((calor.celdas.filter((c) => c.valorEstimado >= corte).length / calor.celdas.length) * 100);
  }, [calor, corte]);
  const maxProm = Math.max(1, ...(analisis?.ranking.map((r) => r.promedio) ?? [1]));

  const exportar = async (f: 'PDF' | 'CSV') => {
    if (!analisis) return;
    try { const { desde, hasta } = rango(periodo, ini, fin); await descargarReporte(cont, f, analisis, desde, hasta); notify(`Reporte ${f} generado`); }
    catch (e) { notify(e instanceof Error ? e.message : 'No se pudo generar el reporte', 'err'); }
  };

  return (
    <div className="page wide">
      <div className="page-head">
        <div><h1>Zonas críticas</h1><p className="muted">Concentraciones más altas, ranking de estaciones y umbrales de riesgo.</p></div>
        {puedeReporte && (
          <div className="btn-group">
            <button className="secondary with-icon" disabled={!analisis?.ranking.length} onClick={() => exportar('CSV')}><Download size={16} /> CSV</button>
            <button className="secondary with-icon" disabled={!analisis?.ranking.length} onClick={() => exportar('PDF')}><FileText size={16} /> PDF</button>
          </div>
        )}
      </div>

      <div className="card controls">
        <div className="chips">
          {CONTAMINANTES.map((c) => <button key={c} className={c === cont ? 'chip on' : 'chip'} onClick={() => setCont(c)}>{contLabel(c)}</button>)}
        </div>
        <div className="controls-row">
          <label className="inline">Periodo
            <select value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)}>
              <option value="24h">Últimas 24 horas</option><option value="7d">Últimos 7 días</option>
              <option value="30d">Últimos 30 días</option><option value="todo">Todo el historial</option><option value="custom">Personalizado</option>
            </select>
          </label>
          {periodo === 'custom' && (
            <>
              <label className="inline">Desde<input type="datetime-local" value={ini} onChange={(e) => setIni(e.target.value)} /></label>
              <label className="inline">Hasta<input type="datetime-local" value={fin} onChange={(e) => setFin(e.target.value)} /></label>
            </>
          )}
          <label className="inline">Crítico desde
            <select value={corteU?.nivel ?? ''} onChange={(e) => setCorteNivel(e.target.value)}>
              {ordenados.map((u) => <option key={u.id} value={u.nivel}>{nivelLabel(u.nivel)} (≥ {u.valorMin})</option>)}
            </select>
          </label>
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      {loading && !analisis && <p className="muted">Calculando…</p>}

      {analisis && (
        <>
          {analisis.global ? (
            <div className="stats four">
              <div className="stat"><b>{fmtValor(analisis.global.maximo)}</b><span>Máximo ({unidad}) · {analisis.global.estacionMax}</span></div>
              <div className="stat"><b>{fmtValor(analisis.global.minimo)}</b><span>Mínimo ({unidad}) · {analisis.global.estacionMin}</span></div>
              <div className="stat"><b>{fmtValor(analisis.global.promedio)}</b><span>Promedio ({unidad}) · {analisis.muestras} muestras</span></div>
              <div className={criticas.length ? 'stat bad' : 'stat ok'}><b>{criticas.length}/{analisis.ranking.length}</b><span>Estaciones críticas</span></div>
            </div>
          ) : <div className="card"><p className="muted" style={{ margin: 0 }}>No hay mediciones de {contLabel(cont)} en ese periodo.</p></div>}

          {!!analisis.ranking.length && (
            <div className="zc-grid">
              <section className="card zc-map-card">
                <h2>Mapa de calor</h2>
                <p className="muted small">Estimación por interpolación del promedio del periodo. Las zonas por debajo del umbral crítico se atenúan; los círculos con aro rojo son estaciones críticas.</p>
                <MapContainer center={CENTRO} zoom={10} className="zc-map">
                  <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  {calor && <HeatLayer celdas={calor.celdas} umbrales={ordenados} corte={corte} />}
                  {analisis.ranking.map((r) => (
                    <Marker key={r.estacionId} position={[r.latitud, r.longitud]} icon={bubbleIcon(r.promedio, r.color, r.critica)}>
                      <Popup>
                        <strong>{r.nombre}</strong><br />
                        Promedio: <b>{r.promedio} {unidad}</b> — {r.nivel}<br />
                        Máx {r.maximo} · Mín {r.minimo} · {r.muestras} muestras
                      </Popup>
                    </Marker>
                  ))}
                </MapContainer>
              </section>

              <section className="card">
                <h2>Ranking de estaciones</h2>
                <table className="table inner">
                  <thead><tr><th>#</th><th>Estación</th><th>Promedio</th><th>Máx.</th><th>Nivel</th></tr></thead>
                  <tbody>
                    {analisis.ranking.map((r, i) => (
                      <tr key={r.estacionId}>
                        <td data-label="#">{i + 1}</td>
                        <td data-label="Estación"><strong>{r.nombre}</strong><br /><code>{r.codigo}</code></td>
                        <td data-label="Promedio">
                          <div className="bar-cell"><div className="bar"><i style={{ width: `${(r.promedio / maxProm) * 100}%`, background: r.color }} /></div><b>{r.promedio}</b></div>
                        </td>
                        <td data-label="Máx.">{r.maximo}</td>
                        <td data-label="Nivel"><span className="level"><i style={{ background: r.color }} />{r.nivel}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>
          )}

          <section className="card">
            <h2>Puntos críticos y zonas de riesgo</h2>
            {criticas.length ? (
              <>
                <p className="bad-line"><TriangleAlert size={16} />
                  {criticas.length} de {analisis.ranking.length} estaciones superan el nivel «{nivelLabel(corteU?.nivel ?? '')}» ({corte} {unidad}).
                  {pctCritico !== null && <> Aprox. <b>{pctCritico}%</b> del área estimada está por encima del umbral.</>}
                </p>
                <ul className="crit-list">
                  {criticas.map((r) => (
                    <li key={r.estacionId}><span className="level"><i style={{ background: r.color }} /><strong>{r.nombre}</strong></span>
                      <span>promedio {r.promedio} {unidad} · máx. {r.maximo} · {r.nivel}</span></li>
                  ))}
                </ul>
              </>
            ) : <p className="ok-line"><CircleCheck size={16} /> Ninguna estación supera el nivel «{nivelLabel(corteU?.nivel ?? '')}» en este periodo.</p>}
            {calor && <p className="muted small">Punto de mayor concentración estimada: {fmtValor(calor.estadisticas.puntoMaximo.valor)} {unidad} en {calor.estadisticas.puntoMaximo.latitud.toFixed(4)}, {calor.estadisticas.puntoMaximo.longitud.toFixed(4)} (hasta {fechaCorta(localInputToIso(periodo === 'custom' ? fin : toLocalInput(new Date())))}).</p>}
            {!!analisis.sinDatos.length && <div className="notice warn"><TriangleAlert size={16} /> Sin mediciones en el periodo: {analisis.sinDatos.join(', ')}.</div>}
          </section>
        </>
      )}

      <UmbralesCard umbrales={ordenados} unidad={unidad} esAdmin={user?.rol === 'Administrador'} notify={notify} onSaved={() => setRecarga((n) => n + 1)} />
      {toast}
    </div>
  );
}

function UmbralesCard({ umbrales, unidad, esAdmin, notify, onSaved }: {
  umbrales: Umbral[]; unidad: string; esAdmin: boolean; notify: (m: string, k?: 'ok' | 'err') => void; onSaved: () => void;
}) {
  const [edit, setEdit] = useState<Record<number, { min: string; max: string }>>({});
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => setEdit({}), [umbrales]);

  const guardar = async (u: Umbral) => {
    const e = edit[u.id]; if (!e) return;
    const min = Number(e.min), max = Number(e.max);
    const err = validarUmbral(umbrales, u.id, min, max);
    if (err) return notify(err, 'err');
    setBusy(u.id);
    try { await updateUmbral(u.id, { valorMin: min, valorMax: max }); notify(`Umbral «${nivelLabel(u.nivel)}» actualizado`); onSaved(); }
    catch (ex) { notify(ex instanceof Error ? ex.message : 'No se pudo guardar', 'err'); }
    setBusy(null);
  };

  return (
    <section className="card">
      <h2>Umbrales configurables</h2>
      <p className="muted small">{esAdmin ? 'Ajusta los rangos de cada nivel; la clasificación y los mapas se actualizan al guardar.' : 'Rangos vigentes por nivel. Solo un administrador puede modificarlos.'} Unidad: {unidad}.</p>
      <table className="table inner">
        <thead><tr><th>Nivel</th><th>Desde</th><th>Hasta</th>{esAdmin && <th className="right">Acción</th>}</tr></thead>
        <tbody>
          {umbrales.map((u) => {
            const e = edit[u.id]; const dirty = !!e && (Number(e.min) !== u.valorMin || Number(e.max) !== u.valorMax);
            return (
              <tr key={u.id}>
                <td data-label="Nivel"><span className="level"><i style={{ background: u.colorHex }} />{nivelLabel(u.nivel)}</span></td>
                <td data-label="Desde">{esAdmin ? <input className="num" inputMode="decimal" value={e?.min ?? u.valorMin} onChange={(ev) => setEdit({ ...edit, [u.id]: { min: ev.target.value, max: e?.max ?? String(u.valorMax) } })} /> : u.valorMin}</td>
                <td data-label="Hasta">{esAdmin ? <input className="num" inputMode="decimal" value={e?.max ?? u.valorMax} onChange={(ev) => setEdit({ ...edit, [u.id]: { min: e?.min ?? String(u.valorMin), max: ev.target.value } })} /> : u.valorMax}</td>
                {esAdmin && <td className="actions right"><button className="primary sm with-icon" disabled={!dirty || busy === u.id} onClick={() => guardar(u)}><Save size={14} />Guardar</button></td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
