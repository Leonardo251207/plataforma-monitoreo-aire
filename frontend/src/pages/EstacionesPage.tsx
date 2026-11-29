import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { MapContainer, Marker, TileLayer, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { Pencil, Plus, Power, Search } from 'lucide-react';
import Modal from '../components/Modal';
import { useToast } from '../components/Toast';
import { ConfirmBody } from './UsuariosPage';
import { getEstaciones } from '../api/monitoring';
import { createEstacion, setEstacionActiva, updateEstacion } from '../api/admin';
import type { EstacionMonitoreo } from '../types/contracts';

const CENTRO: [number, number] = [19.42, -99.12];
type ModalState = null | { kind: 'form'; e?: EstacionMonitoreo } | { kind: 'estado'; e: EstacionMonitoreo };

const pin = L.divIcon({ className: 'pin-wrap', html: '<div class="pin"></div>', iconSize: [20, 20], iconAnchor: [10, 10] });
const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

function ClickPicker({ onPick }: { onPick: (lat: number, lon: number) => void }) {
  useMapEvents({ click: (ev) => onPick(r5(ev.latlng.lat), r5(ev.latlng.lng)) });
  return null;
}

export default function EstacionesPage() {
  const { toast, notify } = useToast();
  const [lista, setLista] = useState<EstacionMonitoreo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [modal, setModal] = useState<ModalState>(null);
  const close = useCallback(() => setModal(null), []);

  const cargar = useCallback(() => {
    setLoading(true);
    getEstaciones(false).then(setLista).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, []);
  useEffect(cargar, [cargar]);

  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? lista.filter((s) => `${s.codigo} ${s.nombre} ${s.ubicacionTexto}`.toLowerCase().includes(t)) : lista;
  }, [lista, q]);

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Estaciones</h1><p className="muted">Administra las estaciones de monitoreo y su ubicación.</p></div>
        <button className="primary with-icon" onClick={() => setModal({ kind: 'form' })}><Plus size={16} /> Nueva estación</button>
      </div>

      <div className="toolbar">
        <div className="search"><Search size={16} /><input placeholder="Buscar por código, nombre o ubicación" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <span className="muted">{filtradas.length} de {lista.length}</span>
      </div>

      {error && <div className="error">{error}</div>}
      {loading ? <p className="muted">Cargando…</p> : (
        <table className="table">
          <thead><tr><th>Código</th><th>Nombre</th><th>Ubicación</th><th>Coordenadas</th><th>Elevación</th><th>Estado</th><th className="right">Acciones</th></tr></thead>
          <tbody>
            {filtradas.map((s) => (
              <tr key={s.id}>
                <td data-label="Código"><code>{s.codigo}</code></td>
                <td data-label="Nombre"><strong>{s.nombre}</strong></td>
                <td data-label="Ubicación">{s.ubicacionTexto}</td>
                <td data-label="Coordenadas">{s.latitud.toFixed(4)}, {s.longitud.toFixed(4)}</td>
                <td data-label="Elevación">{s.elevacionMsnm} m.s.n.m.</td>
                <td data-label="Estado"><span className={s.activa ? 'badge ok' : 'badge off'}>{s.activa ? 'Activa' : 'Inactiva'}</span></td>
                <td className="actions right">
                  <button className="icon-btn" title="Editar" onClick={() => setModal({ kind: 'form', e: s })}><Pencil size={16} /></button>
                  <button className="icon-btn" title={s.activa ? 'Desactivar' : 'Activar'} onClick={() => setModal({ kind: 'estado', e: s })}><Power size={16} /></button>
                </td>
              </tr>
            ))}
            {!filtradas.length && <tr className="empty"><td colSpan={7}>No hay estaciones que coincidan.</td></tr>}
          </tbody>
        </table>
      )}

      {modal?.kind === 'form' && (
        <Modal title={modal.e ? 'Editar estación' : 'Nueva estación'} onClose={close} wide>
          <StationForm initial={modal.e} onCancel={close} onSubmit={async (d) => {
            if (modal.e) { const { codigo: _c, ...patch } = d; await updateEstacion(modal.e.id, patch); }
            else await createEstacion(d);
            close(); cargar(); notify(modal.e ? 'Estación actualizada' : 'Estación creada correctamente');
          }} />
        </Modal>
      )}
      {modal?.kind === 'estado' && (
        <Modal title={modal.e.activa ? 'Desactivar estación' : 'Activar estación'} onClose={close}>
          <ConfirmBody
            texto={modal.e.activa
              ? `${modal.e.nombre} dejará de mostrarse en el mapa y de recibir mediciones nuevas.`
              : `${modal.e.nombre} volverá a mostrarse en el mapa.`}
            confirmar={modal.e.activa ? 'Desactivar' : 'Activar'} danger={modal.e.activa} onCancel={close}
            onConfirm={async () => {
              await setEstacionActiva(modal.e.id, !modal.e.activa);
              close(); cargar(); notify(modal.e.activa ? 'Estación desactivada' : 'Estación activada');
            }} />
        </Modal>
      )}
      {toast}
    </div>
  );
}

interface FormData {
  codigo: string; nombre: string; ubicacionTexto: string; descripcion: string | null;
  latitud: number; longitud: number; elevacionMsnm: number;
}

function StationForm({ initial, onSubmit, onCancel }: { initial?: EstacionMonitoreo; onCancel: () => void; onSubmit: (d: FormData) => Promise<void> }) {
  const [codigo, setCodigo] = useState(initial?.codigo ?? '');
  const [nombre, setNombre] = useState(initial?.nombre ?? '');
  const [ubic, setUbic] = useState(initial?.ubicacionTexto ?? '');
  const [desc, setDesc] = useState(initial?.descripcion ?? '');
  const [lat, setLat] = useState(initial ? String(initial.latitud) : '');
  const [lon, setLon] = useState(initial ? String(initial.longitud) : '');
  const [elev, setElev] = useState(initial ? String(initial.elevacionMsnm) : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const latN = lat.trim() === '' ? NaN : Number(lat);
  const lonN = lon.trim() === '' ? NaN : Number(lon);
  const hasPos = Number.isFinite(latN) && Number.isFinite(lonN) && Math.abs(latN) <= 90 && Math.abs(lonN) <= 180;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const elevN = Number(elev);
    if (codigo.trim().length < 2 || codigo.trim().length > 32) return setErr('El código debe tener entre 2 y 32 caracteres');
    if (nombre.trim().length < 2) return setErr('El nombre debe tener al menos 2 caracteres');
    if (ubic.trim().length < 2) return setErr('Indica la ubicación (municipio, colonia…)');
    if (!Number.isFinite(latN) || latN < -90 || latN > 90) return setErr('Latitud inválida (entre -90 y 90)');
    if (!Number.isFinite(lonN) || lonN < -180 || lonN > 180) return setErr('Longitud inválida (entre -180 y 180)');
    if (elev.trim() === '' || !Number.isFinite(elevN) || elevN < -500 || elevN > 9000) return setErr('Elevación inválida (entre -500 y 9000 m.s.n.m.)');
    setBusy(true); setErr('');
    try {
      await onSubmit({ codigo: codigo.trim(), nombre: nombre.trim(), ubicacionTexto: ubic.trim(),
        descripcion: desc.trim() || null, latitud: latN, longitud: lonN, elevacionMsnm: elevN });
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Error inesperado'); setBusy(false); }
  };

  return (
    <form className="form" onSubmit={submit}>
      <div className="grid-2">
        <label>Código<input value={codigo} onChange={(e) => setCodigo(e.target.value)} disabled={!!initial} placeholder="SINAICA-XXX" autoFocus={!initial} /></label>
        <label>Nombre<input value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
      </div>
      <label>Ubicación<input value={ubic} onChange={(e) => setUbic(e.target.value)} placeholder="Municipio, estado" /></label>
      <label>Descripción <span className="opt">(opcional)</span><textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
      <div className="grid-3">
        <label>Latitud<input inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="19.4326" /></label>
        <label>Longitud<input inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} placeholder="-99.1332" /></label>
        <label>Elevación (m.s.n.m.)<input inputMode="decimal" value={elev} onChange={(e) => setElev(e.target.value)} placeholder="2240" /></label>
      </div>
      <div>
        <span className="hint">Haz clic en el mapa para fijar la posición</span>
        <MapContainer center={hasPos ? [latN, lonN] : CENTRO} zoom={hasPos ? 12 : 9} className="minimap">
          <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <ClickPicker onPick={(la, lo) => { setLat(String(la)); setLon(String(lo)); }} />
          {hasPos && <Marker position={[latN, lonN]} icon={pin} />}
        </MapContainer>
      </div>
      {err && <div className="error">{err}</div>}
      <div className="form-actions">
        <button type="button" className="secondary" onClick={onCancel}>Cancelar</button>
        <button className="primary" disabled={busy}>{busy ? 'Guardando…' : initial ? 'Guardar cambios' : 'Crear estación'}</button>
      </div>
    </form>
  );
}
