import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import Modal from '../../components/Modal';
import { ConfirmBody } from '../UsuariosPage';
import { createMedicion, deleteMedicion, listMediciones, updateMedicion } from '../../api/capture';
import type { Contaminante, EstacionMonitoreo, UnidadContaminante } from '../../types/contracts';
import type { MedicionInput, MedicionRow } from '../../types/capture';
import { contLabel } from '../../utils/labels';
import { CONTAMINANTES, UNIDADES, fechaCorta, localInputToIso, nowLocalInput, toLocalInput, unidadDefault, unidadLabel } from '../../utils/capture';

type Notify = (m: string, k?: 'ok' | 'err') => void;
const ORIGEN = { manual: 'Manual', csv: 'CSV', excel: 'Excel' } as const;

export default function MedicionesTab({ estaciones, notify }: { estaciones: EstacionMonitoreo[]; notify: Notify }) {
  const { user } = useAuth();
  const esAdmin = user?.rol === 'Administrador';
  const [rows, setRows] = useState<MedicionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [fEst, setFEst] = useState('');
  const [fCont, setFCont] = useState<Contaminante | ''>('');
  const [edit, setEdit] = useState<MedicionRow | null>(null);
  const [del, setDel] = useState<MedicionRow | null>(null);
  const close = useCallback(() => { setEdit(null); setDel(null); }, []);

  const cargar = useCallback(() => {
    setLoading(true);
    listMediciones({ estacionId: fEst || undefined, contaminante: fCont || undefined })
      .then(setRows).catch((e) => notify(e.message, 'err')).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fEst, fCont]);
  useEffect(cargar, [cargar]);

  return (
    <>
      <section className="card">
        <h2>Registrar medición</h2>
        <MedicionForm estaciones={estaciones} submitLabel="Registrar" icon onSubmit={async (d) => {
          await createMedicion(d); cargar(); notify('Medición registrada');
        }} keepAfterSubmit />
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Registros recientes</h2>
          <div className="filters">
            <select value={fEst} onChange={(e) => setFEst(e.target.value)} aria-label="Filtrar por estación">
              <option value="">Todas las estaciones</option>
              {estaciones.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
            <select value={fCont} onChange={(e) => setFCont(e.target.value as Contaminante | '')} aria-label="Filtrar por contaminante">
              <option value="">Todos los contaminantes</option>
              {CONTAMINANTES.map((c) => <option key={c} value={c}>{contLabel(c)}</option>)}
            </select>
          </div>
        </div>
        {loading ? <p className="muted">Cargando…</p> : (
          <table className="table inner">
            <thead><tr><th>Fecha y hora</th><th>Estación</th><th>Contaminante</th><th>Valor</th><th>Origen</th><th className="right">Acciones</th></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td data-label="Fecha y hora">{fechaCorta(m.fechaHora)}</td>
                  <td data-label="Estación"><strong>{m.estacionNombre ?? m.estacionId}</strong>{m.estacionCodigo && <> <code>{m.estacionCodigo}</code></>}</td>
                  <td data-label="Contaminante">{contLabel(m.contaminante)}</td>
                  <td data-label="Valor"><strong>{m.valor}</strong> {unidadLabel(m.unidad)}</td>
                  <td data-label="Origen"><span className="badge off">{ORIGEN[m.origen]}</span></td>
                  <td className="actions right">
                    <button className="icon-btn" title="Editar" onClick={() => setEdit(m)}><Pencil size={16} /></button>
                    {esAdmin && <button className="icon-btn" title="Eliminar" onClick={() => setDel(m)}><Trash2 size={16} /></button>}
                  </td>
                </tr>
              ))}
              {!rows.length && <tr className="empty"><td colSpan={6}>Aún no hay mediciones con esos filtros.</td></tr>}
            </tbody>
          </table>
        )}
      </section>

      {edit && (
        <Modal title="Editar medición" onClose={close}>
          <MedicionForm estaciones={estaciones} initial={edit} submitLabel="Guardar cambios" onCancel={close} onSubmit={async (d) => {
            await updateMedicion(edit.id, { contaminante: d.contaminante, valor: d.valor, unidad: d.unidad, fechaHora: d.fechaHora });
            close(); cargar(); notify('Medición actualizada');
          }} />
        </Modal>
      )}
      {del && (
        <Modal title="Eliminar medición" onClose={close}>
          <ConfirmBody danger confirmar="Eliminar" onCancel={close}
            texto={`Se eliminará ${contLabel(del.contaminante)} = ${del.valor} ${unidadLabel(del.unidad)} de ${del.estacionNombre ?? 'la estación'} (${fechaCorta(del.fechaHora)}). Esta acción no se puede deshacer.`}
            onConfirm={async () => { await deleteMedicion(del.id); close(); cargar(); notify('Medición eliminada'); }} />
        </Modal>
      )}
    </>
  );
}

function MedicionForm({ estaciones, initial, submitLabel, icon, keepAfterSubmit, onSubmit, onCancel }: {
  estaciones: EstacionMonitoreo[]; initial?: MedicionRow; submitLabel: string; icon?: boolean; keepAfterSubmit?: boolean;
  onSubmit: (d: MedicionInput) => Promise<void>; onCancel?: () => void;
}) {
  const [estacionId, setEstacionId] = useState(initial?.estacionId ?? '');
  const [cont, setCont] = useState<Contaminante>(initial?.contaminante ?? 'PM2.5');
  const [valor, setValor] = useState(initial ? String(initial.valor) : '');
  const [unidad, setUnidad] = useState<UnidadContaminante>(initial?.unidad ?? unidadDefault('PM2.5'));
  const [fecha, setFecha] = useState(initial ? toLocalInput(initial.fechaHora) : nowLocalInput());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = valor.trim() === '' ? NaN : Number(valor);
    if (!estacionId) return setErr('Selecciona una estación');
    if (!Number.isFinite(v) || v < 0) return setErr('El valor debe ser un número mayor o igual a 0');
    if (!fecha || Number.isNaN(new Date(fecha).getTime())) return setErr('Fecha y hora inválidas');
    setBusy(true); setErr('');
    try {
      await onSubmit({ estacionId, contaminante: cont, valor: v, unidad, fechaHora: localInputToIso(fecha) });
      if (keepAfterSubmit) { setValor(''); setBusy(false); }
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Error inesperado'); setBusy(false); }
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row">
        <label>Estación
          <select value={estacionId} onChange={(e) => setEstacionId(e.target.value)} disabled={!!initial}>
            <option value="">Selecciona…</option>
            {estaciones.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </label>
        <label>Contaminante
          <select value={cont} onChange={(e) => { const c = e.target.value as Contaminante; setCont(c); setUnidad(unidadDefault(c)); }}>
            {CONTAMINANTES.map((c) => <option key={c} value={c}>{contLabel(c)}</option>)}
          </select>
        </label>
        <label>Valor<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0.0" /></label>
        <label>Unidad
          <select value={unidad} onChange={(e) => setUnidad(e.target.value as UnidadContaminante)}>
            {UNIDADES.map((u) => <option key={u} value={u}>{unidadLabel(u)}</option>)}
          </select>
        </label>
        <label>Fecha y hora<input type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
      </div>
      {err && <div className="error">{err}</div>}
      <div className="form-actions">
        {onCancel && <button type="button" className="secondary" onClick={onCancel}>Cancelar</button>}
        <button className="primary with-icon" disabled={busy}>{icon && <Plus size={16} />}{busy ? 'Guardando…' : submitLabel}</button>
      </div>
    </form>
  );
}
