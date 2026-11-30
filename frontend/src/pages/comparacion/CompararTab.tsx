import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChartConfiguration } from 'chart.js/auto';
import { Plus, X, ArrowUp, ArrowDown, Minus } from 'lucide-react';
import Chart, { PALETA } from '../../components/Chart';
import { compararFechas, fechaInput, type CompFecha } from '../../api/temporal';
import type { Contaminante, EstacionMonitoreo } from '../../types/contracts';
import { fmtValor } from '../../utils/levels';
import { contLabel } from '../../utils/labels';
import { unidadDefault, unidadLabel } from '../../utils/capture';

const dia = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return fechaInput(d); };
const etiqueta = (f: string) => new Date(`${f}T00:00`).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' });

export default function CompararTab({ cont, estaciones }: { cont: Contaminante; estaciones: EstacionMonitoreo[] }) {
  const [fechas, setFechas] = useState<string[]>([dia(-1), dia(-2)]);
  const [datos, setDatos] = useState<CompFecha[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const unidad = unidadLabel(unidadDefault(cont));

  const duplicadas = new Set(fechas).size !== fechas.length;
  const incompletas = fechas.some((f) => !f);

  useEffect(() => {
    if (duplicadas || incompletas) return;
    const id = ++seq.current;
    setLoading(true); setError('');
    compararFechas(cont, fechas, estaciones)
      .then((r) => { if (id === seq.current) setDatos(r); })
      .catch((e) => { if (id === seq.current) { setDatos(null); setError(e.message); } })
      .finally(() => { if (id === seq.current) setLoading(false); });
  }, [cont, fechas, estaciones, duplicadas, incompletas]);

  const perfil = useMemo<ChartConfiguration | null>(() => datos && {
    type: 'line',
    data: {
      labels: Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}h`),
      datasets: datos.map((d, i) => ({ label: etiqueta(d.fecha), data: d.perfilHorario, borderColor: PALETA[i], backgroundColor: PALETA[i], tension: 0.3, spanGaps: true, pointRadius: 2, borderWidth: 2 })),
    },
    options: {
      interaction: { mode: 'index', intersect: false },
      scales: { y: { beginAtZero: true, title: { display: true, text: `${contLabel(cont)} (${unidad})` } }, x: { grid: { display: false } } },
      plugins: { legend: { position: 'bottom' } },
    },
  }, [datos, cont, unidad]);

  const barras = useMemo<ChartConfiguration | null>(() => {
    if (!datos) return null;
    const nombres = [...new Set(datos.flatMap((d) => Object.keys(d.porEstacion)))];
    return {
      type: 'bar',
      data: { labels: nombres, datasets: datos.map((d, i) => ({ label: etiqueta(d.fecha), data: nombres.map((n) => d.porEstacion[n] ?? null), backgroundColor: PALETA[i], borderRadius: 4 })) },
      options: {
        scales: { y: { beginAtZero: true, title: { display: true, text: `Promedio (${unidad})` } }, x: { grid: { display: false } } },
        plugins: { legend: { position: 'bottom' } },
      },
    };
  }, [datos, unidad]);

  const base = datos?.[0]?.stats?.promedio;

  return (
    <>
      <div className="card">
        <h2>Fechas a comparar</h2>
        <div className="date-list">
          {fechas.map((f, i) => (
            <div key={i} className="date-item" style={{ borderColor: PALETA[i] }}>
              <i style={{ background: PALETA[i] }} />
              <input type="date" value={f} max={fechaInput(new Date())} onChange={(e) => setFechas(fechas.map((x, k) => (k === i ? e.target.value : x)))} />
              {fechas.length > 2 && <button className="icon-btn" aria-label="Quitar fecha" onClick={() => setFechas(fechas.filter((_, k) => k !== i))}><X size={16} /></button>}
            </div>
          ))}
          {fechas.length < 4 && (
            <button className="secondary with-icon" onClick={() => setFechas([...fechas, dia(-fechas.length - 1)])}><Plus size={16} /> Agregar fecha</button>
          )}
        </div>
        {duplicadas && <div className="error" style={{ marginTop: 10 }}>Las fechas deben ser distintas.</div>}
        <p className="muted small" style={{ marginTop: 10 }}>Compara de 2 a 4 días. La variación se calcula respecto a la primera fecha.</p>
      </div>

      {error && <div className="error">{error}</div>}
      {loading && !datos && <p className="muted">Cargando…</p>}
      {datos && !duplicadas && (
        datos.every((d) => !d.stats)
          ? <div className="card"><p className="muted" style={{ margin: 0 }}>No hay mediciones de {contLabel(cont)} en esas fechas.</p></div>
          : (
            <>
              <section className="card"><h2>Perfil horario</h2><p className="muted small">Promedio de todas las estaciones por hora del día.</p>{perfil && <Chart config={perfil} />}</section>
              <section className="card"><h2>Promedio por estación</h2>{barras && <Chart config={barras} height={300} />}</section>
              <section className="card">
                <h2>Resumen</h2>
                <table className="table inner">
                  <thead><tr><th>Fecha</th><th>Promedio</th><th>Máximo</th><th>Mínimo</th><th>Muestras</th><th>Variación</th></tr></thead>
                  <tbody>
                    {datos.map((d, i) => {
                      const v = d.stats && base ? ((d.stats.promedio - base) / base) * 100 : null;
                      return (
                        <tr key={d.fecha}>
                          <td data-label="Fecha"><span className="level"><i style={{ background: PALETA[i] }} /><strong>{etiqueta(d.fecha)}</strong></span></td>
                          <td data-label="Promedio">{d.stats ? fmtValor(d.stats.promedio) : '—'}</td>
                          <td data-label="Máximo">{d.stats ? fmtValor(d.stats.maximo) : '—'}</td>
                          <td data-label="Mínimo">{d.stats ? fmtValor(d.stats.minimo) : '—'}</td>
                          <td data-label="Muestras">{d.stats?.muestras ?? 0}</td>
                          <td data-label="Variación">
                            {i === 0 ? <span className="muted">referencia</span> : v === null ? '—'
                              : <span className={v > 0.5 ? 'delta up' : v < -0.5 ? 'delta down' : 'delta'}>
                                {v > 0.5 ? <ArrowUp size={14} /> : v < -0.5 ? <ArrowDown size={14} /> : <Minus size={14} />}{Math.abs(v).toFixed(1)}%
                              </span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="muted small" style={{ marginTop: 8 }}>Un aumento (rojo) significa mayor concentración que la fecha de referencia; una disminución (verde), menor.</p>
              </section>
            </>
          )
      )}
    </>
  );
}
