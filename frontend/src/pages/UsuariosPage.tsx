import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { KeyRound, Pencil, Plus, Power, Search } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import Modal from '../components/Modal';
import { useToast } from '../components/Toast';
import { createUsuario, listUsuarios, resetPassword, updateUsuario, type UsuarioAdmin } from '../api/admin';
import type { RolUsuario } from '../types/contracts';
import { normalizarNombre, rolLabel, validarNombrePersona } from '../utils/labels';

const ROLES: RolUsuario[] = ['Administrador', 'Tecnico', 'Analista', 'Consulta'];
type ModalState = null | { kind: 'crear' } | { kind: 'editar'; u: UsuarioAdmin } | { kind: 'password'; u: UsuarioAdmin } | { kind: 'estado'; u: UsuarioAdmin };

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export default function UsuariosPage() {
  const { user: yo } = useAuth();
  const { toast, notify } = useToast();
  const [lista, setLista] = useState<UsuarioAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [modal, setModal] = useState<ModalState>(null);
  const close = useCallback(() => setModal(null), []);

  const cargar = useCallback(() => {
    setLoading(true);
    listUsuarios().then(setLista).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, []);
  useEffect(cargar, [cargar]);

  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? lista.filter((u) => `${u.nombre} ${u.email} ${rolLabel(u.rol)}`.toLowerCase().includes(t)) : lista;
  }, [lista, q]);

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Usuarios</h1><p className="muted">Gestiona accesos y roles del sistema.</p></div>
        <button className="primary with-icon" onClick={() => setModal({ kind: 'crear' })}><Plus size={16} /> Nuevo usuario</button>
      </div>

      <div className="toolbar">
        <div className="search"><Search size={16} /><input placeholder="Buscar por nombre, correo o rol" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <span className="muted">{filtrados.length} de {lista.length}</span>
      </div>

      {error && <div className="error">{error}</div>}
      {loading ? <p className="muted">Cargando…</p> : (
        <table className="table">
          <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Último acceso</th><th className="right">Acciones</th></tr></thead>
          <tbody>
            {filtrados.map((u) => {
              const esYo = u.id === yo?.id;
              return (
                <tr key={u.id}>
                  <td data-label="Nombre"><strong>{u.nombre}</strong>{esYo && <span className="tag">Tú</span>}</td>
                  <td data-label="Correo">{u.email}</td>
                  <td data-label="Rol">{rolLabel(u.rol)}</td>
                  <td data-label="Estado"><span className={u.activo ? 'badge ok' : 'badge off'}>{u.activo ? 'Activo' : 'Inactivo'}</span></td>
                  <td data-label="Último acceso">{fecha(u.ultimoAcceso)}</td>
                  <td className="actions right">
                    <button className="icon-btn" title="Editar" onClick={() => setModal({ kind: 'editar', u })}><Pencil size={16} /></button>
                    <button className="icon-btn" title="Restablecer contraseña" onClick={() => setModal({ kind: 'password', u })}><KeyRound size={16} /></button>
                    <button className="icon-btn" disabled={esYo} title={esYo ? 'No puedes desactivar tu propia cuenta' : u.activo ? 'Desactivar' : 'Activar'}
                      onClick={() => setModal({ kind: 'estado', u })}><Power size={16} /></button>
                  </td>
                </tr>
              );
            })}
            {!filtrados.length && <tr className="empty"><td colSpan={6}>No hay usuarios que coincidan.</td></tr>}
          </tbody>
        </table>
      )}

      {modal?.kind === 'crear' && (
        <Modal title="Nuevo usuario" onClose={close}>
          <UserForm crear onCancel={close} onSubmit={async (d) => {
            await createUsuario({ nombre: d.nombre, email: d.email, password: d.password, rol: d.rol });
            close(); cargar(); notify('Usuario creado correctamente');
          }} />
        </Modal>
      )}
      {modal?.kind === 'editar' && (
        <Modal title="Editar usuario" onClose={close}>
          <UserForm initial={modal.u} onCancel={close} onSubmit={async (d) => {
            await updateUsuario(modal.u.id, { nombre: d.nombre, email: d.email, rol: d.rol });
            close(); cargar(); notify('Usuario actualizado');
          }} />
        </Modal>
      )}
      {modal?.kind === 'password' && (
        <Modal title={`Restablecer contraseña · ${modal.u.nombre}`} onClose={close}>
          <PasswordForm onCancel={close} onSubmit={async (pw) => {
            await resetPassword(modal.u.id, pw);
            close(); notify('Contraseña actualizada');
          }} />
        </Modal>
      )}
      {modal?.kind === 'estado' && (
        <Modal title={modal.u.activo ? 'Desactivar usuario' : 'Activar usuario'} onClose={close}>
          <ConfirmBody
            texto={modal.u.activo
              ? `${modal.u.nombre} ya no podrá iniciar sesión hasta que lo vuelvas a activar.`
              : `${modal.u.nombre} podrá iniciar sesión de nuevo.`}
            confirmar={modal.u.activo ? 'Desactivar' : 'Activar'} danger={modal.u.activo}
            onCancel={close}
            onConfirm={async () => {
              await updateUsuario(modal.u.id, { activo: !modal.u.activo });
              close(); cargar(); notify(modal.u.activo ? 'Usuario desactivado' : 'Usuario activado');
            }} />
        </Modal>
      )}
      {toast}
    </div>
  );
}

function useSubmit<T>(fn: (v: T) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (v: T) => {
    setBusy(true); setErr('');
    try { await fn(v); } catch (e) { setErr(e instanceof Error ? e.message : 'Error inesperado'); setBusy(false); }
  };
  return { busy, err, setErr, run };
}

function UserForm({ initial, crear, onSubmit, onCancel }: {
  initial?: UsuarioAdmin; crear?: boolean; onCancel: () => void;
  onSubmit: (d: { nombre: string; email: string; password: string; rol: RolUsuario }) => Promise<void>;
}) {
  const [nombre, setNombre] = useState(initial?.nombre ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [password, setPassword] = useState('');
  const [rol, setRol] = useState<RolUsuario>(initial?.rol ?? 'Consulta');
  const { busy, err, setErr, run } = useSubmit(onSubmit);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Cuentas existentes con nombre corto (p. ej. las semilla) se pueden editar sin renombrar.
    const sinCambio = !!initial && normalizarNombre(nombre) === initial.nombre;
    const errNombre = sinCambio ? null : validarNombrePersona(nombre);
    if (errNombre) return setErr(errNombre);
    if (!emailOk(email.trim())) return setErr('Correo inválido');
    if (crear && password.length < 6) return setErr('La contraseña debe tener mínimo 6 caracteres');
    run({ nombre: normalizarNombre(nombre), email: email.trim(), password, rol });
  };

  return (
    <form className="form" onSubmit={submit}>
      <label>Nombre completo<input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre y dos apellidos" autoFocus /><span className="hint">Nombre y dos apellidos, para distinguir homónimos.</span></label>
      <label>Correo electrónico<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      {crear && <label>Contraseña<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Mínimo 6 caracteres" autoComplete="new-password" /></label>}
      <label>Rol
        <select value={rol} onChange={(e) => setRol(e.target.value as RolUsuario)}>
          {ROLES.map((r) => <option key={r} value={r}>{rolLabel(r)}</option>)}
        </select>
      </label>
      {err && <div className="error">{err}</div>}
      <div className="form-actions">
        <button type="button" className="secondary" onClick={onCancel}>Cancelar</button>
        <button className="primary" disabled={busy}>{busy ? 'Guardando…' : crear ? 'Crear usuario' : 'Guardar cambios'}</button>
      </div>
    </form>
  );
}

function PasswordForm({ onSubmit, onCancel }: { onSubmit: (pw: string) => Promise<void>; onCancel: () => void }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const { busy, err, setErr, run } = useSubmit(onSubmit);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 6) return setErr('La contraseña debe tener mínimo 6 caracteres');
    if (pw !== pw2) return setErr('Las contraseñas no coinciden');
    run(pw);
  };
  return (
    <form className="form" onSubmit={submit}>
      <label>Nueva contraseña<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus autoComplete="new-password" /></label>
      <label>Confirmar contraseña<input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></label>
      {err && <div className="error">{err}</div>}
      <div className="form-actions">
        <button type="button" className="secondary" onClick={onCancel}>Cancelar</button>
        <button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Restablecer'}</button>
      </div>
    </form>
  );
}

export function ConfirmBody({ texto, confirmar, danger, onConfirm, onCancel }: {
  texto: string; confirmar: string; danger?: boolean; onConfirm: () => Promise<void>; onCancel: () => void;
}) {
  const { busy, err, run } = useSubmit<void>(onConfirm);
  return (
    <div className="form">
      <p style={{ margin: 0 }}>{texto}</p>
      {err && <div className="error">{err}</div>}
      <div className="form-actions">
        <button className="secondary" onClick={onCancel}>Cancelar</button>
        <button className={danger ? 'danger' : 'primary'} disabled={busy} onClick={() => run()}>{busy ? 'Procesando…' : confirmar}</button>
      </div>
    </div>
  );
}
