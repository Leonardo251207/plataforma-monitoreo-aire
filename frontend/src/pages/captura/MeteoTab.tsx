import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { createMeteo, listMeteo } from '../../api/capture';
import type { EstacionMonitoreo } from '../../types/contracts';
import type { DireccionCardinal, MeteoRow, UnidadViento } from '../../types/capture';
import { CARDINALES, cardinalToDeg, degToCardinal, fechaCorta, localInputToIso, nowLocalInput } from '../../utils/capture';

type Notify = (m: string, k?: 'ok' | 'err') => void;

export default function MeteoTab({ estaciones, notify }: { estaciones: EstacionMonitoreo[]; notify: Notify }) {
  const [rows, setRows] = useState<MeteoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [fEst, setFEst] = useState('');

  const cargar = useCallback(() => {
    setLoading(true);
    listMeteo({ estacionId: fEst || undefined }).then(setRows).catch((e) => notify(e.message, 'err')).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fEst]);
  useEffect(cargar, [cargar]);

  return (
    <>
      <section className="card">
        <h2>Registrar variables meteorológicas</h2>
        <MeteoForm estaciones={estaciones} onSaved={() => { cargar(); notify('Registro meteorológico guardado'); }} />
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Historial</h2>
          <div className="filters">
            <select value={fEst} onChange={(e) => setFEst(e.target.value)} aria-label="Filtrar por estación">
              <option value="">Todas las estaciones</option>
              {estaciones.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
          </div>
        </div>
        {loading ? <p className="muted">Cargando…</p> : (
          <table className="table inner">
            <thead><tr><th>Fecha y hora</th><th>Estación</th><th>Temperatura</th><th>Viento</th><th>Dirección</th></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td data-label="Fecha y hora">{fechaCorta(m.fechaHora)}</td>
                  <td data-label="Estación"><strong>{m.estacionNombre ?? m.estacionId}</strong>{m.estacionCodigo && <> <code>{m.estacionCodigo}</code></>}</td>
                  <td data-label="Temperatura">{m.temperaturaC} °C</td>
                  <td data-label="Viento">{m.velocidadViento} {m.unidadViento}</td>
                  <td data-label="Dirección">{m.direccionCardinal} · {m.direccionGrados}°</td>
                </tr>
              ))}
              {!rows.length && <tr className="empty"><td colSpan={5}>Aún no hay registros meteorológicos.</td></tr>}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function MeteoForm({ estaciones, onSaved }: { estaciones: EstacionMonitoreo[]; onSaved: () => void }) {
  const [estacionId, setEstacionId] = useState('');
  const [fecha, setFecha] = useState(nowLocalInput());
  const [temp, setTemp] = useState('');
  const [vel, setVel] = useState('');
  const [uv, setUv] = useState<UnidadViento>('km/h');
  const [grados, setGrados] = useState('');
  const [card, setCard] = useState<DireccionCardinal | ''>('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // Grados y punto cardinal se mantienen sincronizados; basta con llenar uno.
  const onGrados = (v: string) => {
    setGrados(v);
    const n = Number(v);
    setCard(v.trim() !== '' && Number.isFinite(n) && n >= 0 && n < 360 ? degToCardinal(n) : '');
  };
  const onCard = (v: DireccionCardinal | '') => { setCard(v); setGrados(v ? String(cardinalToDeg(v)) : ''); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = temp.trim() === '' ? NaN : Number(temp);
    const w = vel.trim() === '' ? NaN : Number(vel);
    const g = grados.trim() === '' ? undefined : Number(grados);
    if (!estacionId) return setErr('Selecciona una estación');
    if (!fecha || Number.isNaN(new Date(fecha).getTime())) return setErr('Fecha y hora inválidas');
    if (!Number.isFinite(t) || t < -60 || t > 65) return setErr('Temperatura fuera de rango (-60 a 65 °C)');
    if (!Number.isFinite(w) || w < 0 || w > 250) return setErr('Velocidad del viento inválida (0 a 250)');
    if (g === undefined && !card) return setErr('Indica la dirección del viento en grados o como punto cardinal');
    if (g !== undefined && (!Number.isFinite(g) || g < 0 || g >= 360)) return setErr('Dirección en grados inválida (0 a menos de 360)');
    setBusy(true); setErr('');
    try {
      await createMeteo({
        estacionId, fechaHora: localInputToIso(fecha), temperaturaC: t, velocidadViento: w, unidadViento: uv,
        direccionGrados: g, direccionCardinal: card || undefined,
      });
      setTemp(''); setVel(''); setGrados(''); setCard(''); onSaved();
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Error inesperado'); }
    setBusy(false);
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row">
        <label>Estación
          <select value={estacionId} onChange={(e) => setEstacionId(e.target.value)}>
            <option value="">Selecciona…</option>
            {estaciones.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </label>
        <label>Fecha y hora<input type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        <label>Temperatura (°C)<input inputMode="decimal" value={temp} onChange={(e) => setTemp(e.target.value)} placeholder="23.1" /></label>
        <label>Velocidad del viento<input inputMode="decimal" value={vel} onChange={(e) => setVel(e.target.value)} placeholder="8.5" /></label>
        <label>Unidad
          <select value={uv} onChange={(e) => setUv(e.target.value as UnidadViento)}><option value="km/h">km/h</option><option value="m/s">m/s</option></select>
        </label>
        <label>Dirección (°)<input inputMode="decimal" value={grados} onChange={(e) => onGrados(e.target.value)} placeholder="0 – 359" /></label>
        <label>Punto cardinal
          <select value={card} onChange={(e) => onCard(e.target.value as DireccionCardinal | '')}>
            <option value="">—</option>
            {CARDINALES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
      {err && <div className="error">{err}</div>}
      <div className="form-actions">
        <button className="primary with-icon" disabled={busy}><Plus size={16} />{busy ? 'Guardando…' : 'Registrar'}</button>
      </div>
    </form>
  );
}
