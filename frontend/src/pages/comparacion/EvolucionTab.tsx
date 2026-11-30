import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChartConfiguration } from 'chart.js/auto';
import Chart, { PALETA } from '../../components/Chart';
import { evolucion, fechaInput, type Evolucion, type Gran } from '../../api/temporal';
import type { Contaminante, EstacionMonitoreo } from '../../types/contracts';
import { fmtValor } from '../../utils/levels';
import { contLabel } from '../../utils/labels';
import { unidadDefault, unidadLabel } from '../../utils/capture';

const GRANS: { id: Gran; label: string }[] = [
  { id: 'dia', label: 'Día' }, { id: 'semana', label: 'Semana' }, { id: 'mes', label: 'Mes' }, { id: 'anio', label: 'Año' },
];

export default function EvolucionTab({ cont, estaciones }: { cont: Contaminante; estaciones: EstacionMonitoreo[] }) {
  const hoy = new Date();
  const [gran, setGran] = useState<Gran>('semana');
  const [fecha, setFecha] = useState(fechaInput(hoy));
  const [mes, setMes] = useState(fechaInput(hoy).slice(0, 7));
  const [anio, setAnio] = useState(String(hoy.getFullYear()));
  const [estId, setEstId] = useState('');
  const [porEst, setPorEst] = useState(false);
  const [ev, setEv] = useState<Evolucion | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const seq = useRef(0);

  const ancla = gran === 'mes' ? mes : gran === 'anio' ? anio : fecha;
  const unidad = unidadLabel(unidadDefault(cont));

  useEffect(() => {
    if (!ancla || (gran === 'anio' && !/^\d{4}$/.test(ancla))) return;
    const id = ++seq.current;
    setLoading(true); setError('');
    evolucion(cont, gran, ancla, estaciones, estId || undefined)
      .then((r) => { if (id === seq.current) setEv(r); })
      .catch((e) => { if (id === seq.current) { setEv(null); setError(e.message); } })
      .finally(() => { if (id === seq.current) setLoading(false); });
  }, [cont, gran, ancla, estId, estaciones]);

  const config = useMemo<ChartConfiguration | null>(() => {
    if (!ev) return null;
    const estSel = estaciones.find((s) => s.id === estId);
    const datasets: ChartConfiguration['data']['datasets'] = [{
      label: estSel ? estSel.nombre : 'Promedio general', data: ev.global, borderColor: PALETA[0], backgroundColor: `${PALETA[0]}22`,
      fill: true, tension: 0.3, spanGaps: true, pointRadius: ev.etiquetas.length <= 31 ? 3 : 0, borderWidth: 2.5,
    }];
    if (porEst && !estId) ev.porEstacion.forEach((s, i) => datasets.push({
      label: s.nombre, data: s.valores, borderColor: PALETA[(i + 1) % PALETA.length], tension: 0.3, spanGaps: true, pointRadius: 0, borderWidth: 1.5,
    }));
    return {
      type: 'line', data: { labels: ev.etiquetas, datasets },
      options: {
        interaction: { mode: 'index', intersect: false },
        scales: { y: { beginAtZero: true, title: { display: true, text: `${contLabel(cont)} (${unidad})` } }, x: { grid: { display: false } } },
        plugins: { legend: { display: datasets.length > 1, position: 'bottom' } },
      },
    };
  }, [ev, porEst, estId, estaciones, cont, unidad]);

  return (
    <>
      <div className="card controls">
        <div className="controls-row">
          <div className="seg" role="group" aria-label="Granularidad">
            {GRANS.map((g) => <button key={g.id} className={g.id === gran ? 'on' : ''} onClick={() => setGran(g.id)}>{g.label}</button>)}
          </div>
          {(gran === 'dia' || gran === 'semana') && (
            <label className="inline">{gran === 'dia' ? 'Fecha' : 'Semana que contiene'}<input type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} /></label>
          )}
          {gran === 'mes' && <label className="inline">Mes<input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} /></label>}
          {gran === 'anio' && <label className="inline">Año<input type="number" className="num" min={2000} max={2100} value={anio} onChange={(e) => setAnio(e.target.value)} /></label>}
          <label className="inline">Estación
            <select value={estId} onChange={(e) => setEstId(e.target.value)}>
              <option value="">Todas (promedio)</option>
              {estaciones.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </label>
          {!estId && <label className="check"><input type="checkbox" checked={porEst} onChange={(e) => setPorEst(e.target.checked)} /> Ver cada estación</label>}
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      {loading && !ev && <p className="muted">Cargando…</p>}
      {ev && (
        ev.stats ? (
          <>
            <div className="stats four">
              <div className="stat"><b>{fmtValor(ev.stats.promedio)}</b><span>Promedio ({unidad})</span></div>
              <div className="stat"><b>{fmtValor(ev.stats.maximo)}</b><span>Máximo ({unidad})</span></div>
              <div className="stat"><b>{fmtValor(ev.stats.minimo)}</b><span>Mínimo ({unidad})</span></div>
              <div className="stat"><b>{ev.stats.picoEtiqueta}</b><span>Periodo con mayor promedio · {ev.stats.muestras} muestras</span></div>
            </div>
            <section className="card"><h2>Evolución de {contLabel(cont)}</h2>{config && <Chart config={config} />}</section>
            <section className="card">
              <h2>Detalle</h2>
              <table className="table inner">
                <thead><tr><th>{gran === 'dia' ? 'Hora' : gran === 'anio' ? 'Mes' : 'Día'}</th><th>Promedio</th><th>Máximo</th><th>Mínimo</th><th>Muestras</th></tr></thead>
                <tbody>
                  {ev.detalle.filter((d) => d.muestras > 0).map((d) => (
                    <tr key={d.etiqueta}>
                      <td data-label="Periodo"><strong>{d.etiqueta}</strong></td><td data-label="Promedio">{d.promedio}</td>
                      <td data-label="Máximo">{d.maximo}</td><td data-label="Mínimo">{d.minimo}</td><td data-label="Muestras">{d.muestras}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        ) : <div className="card"><p className="muted" style={{ margin: 0 }}>No hay mediciones de {contLabel(cont)} en ese periodo. Prueba con otra fecha o importa datos en Captura.</p></div>
      )}
    </>
  );
}
