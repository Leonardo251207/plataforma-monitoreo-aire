import { api, ApiError } from './client';
import { USE_MOCK } from '../config';
import type { EstacionMonitoreo, RolUsuario } from '../types/contracts';
import { mockEstaciones, mockUsers, newId, saveMockEstaciones, saveMockUsers, type MockUser } from '../data/mockStore';

export interface UsuarioAdmin {
  id: string; nombre: string; email: string; rol: RolUsuario; activo: boolean; ultimoAcceso: string | null;
}
export interface UsuarioInput { nombre: string; email: string; password: string; rol: RolUsuario; activo?: boolean }
export type UsuarioPatch = Partial<Pick<UsuarioAdmin, 'nombre' | 'email' | 'rol' | 'activo'>>;

export interface EstacionInput {
  codigo: string; nombre: string; descripcion?: string | null; ubicacionTexto: string;
  latitud: number; longitud: number; elevacionMsnm: number; activa?: boolean;
}
export type EstacionPatch = Partial<Omit<EstacionInput, 'codigo'>>;

const pub = ({ password: _p, ...u }: MockUser): UsuarioAdmin => u;
const delay = () => new Promise((r) => setTimeout(r, 120));

// ---------------- Usuarios (RF-10) ----------------
export async function listUsuarios(): Promise<UsuarioAdmin[]> {
  if (USE_MOCK) { await delay(); return mockUsers().map(pub); }
  return (await api.get<{ usuarios: UsuarioAdmin[] }>('/usuarios')).usuarios;
}

export async function createUsuario(input: UsuarioInput): Promise<UsuarioAdmin> {
  if (USE_MOCK) {
    await delay();
    const list = mockUsers();
    if (list.some((u) => u.email.toLowerCase() === input.email.toLowerCase()))
      throw new ApiError(409, 'Ya existe un usuario con ese correo electrónico');
    const u: MockUser = { id: newId(), nombre: input.nombre, email: input.email, rol: input.rol,
      activo: input.activo ?? true, ultimoAcceso: null, password: input.password };
    saveMockUsers([...list, u]);
    return pub(u);
  }
  return (await api.post<{ usuario: UsuarioAdmin }>('/usuarios', input)).usuario;
}

export async function updateUsuario(id: string, patch: UsuarioPatch): Promise<UsuarioAdmin> {
  if (USE_MOCK) {
    await delay();
    const list = mockUsers();
    if (patch.email && list.some((u) => u.id !== id && u.email.toLowerCase() === patch.email!.toLowerCase()))
      throw new ApiError(409, 'El correo ya está en uso por otro usuario');
    const next = list.map((u) => (u.id === id ? { ...u, ...patch } : u));
    saveMockUsers(next);
    return pub(next.find((u) => u.id === id)!);
  }
  return (await api.patch<{ usuario: UsuarioAdmin }>(`/usuarios/${id}`, patch)).usuario;
}

export async function resetPassword(id: string, newPassword: string): Promise<void> {
  if (USE_MOCK) {
    await delay();
    saveMockUsers(mockUsers().map((u) => (u.id === id ? { ...u, password: newPassword } : u)));
    return;
  }
  await api.patch(`/usuarios/${id}/password`, { newPassword });
}

// ---------------- Estaciones (RF-03) ----------------
export async function createEstacion(input: EstacionInput): Promise<EstacionMonitoreo> {
  if (USE_MOCK) {
    await delay();
    const list = mockEstaciones();
    if (list.some((e) => e.codigo.toLowerCase() === input.codigo.toLowerCase()))
      throw new ApiError(409, 'Ya existe una estación con ese código');
    const e: EstacionMonitoreo = { id: newId(), descripcion: null, activa: true, ...input };
    saveMockEstaciones([...list, e]);
    return e;
  }
  return (await api.post<{ estacion: EstacionMonitoreo }>('/estaciones', input)).estacion;
}

export async function updateEstacion(id: string, patch: EstacionPatch): Promise<EstacionMonitoreo> {
  if (USE_MOCK) {
    await delay();
    const next = mockEstaciones().map((e) => (e.id === id ? { ...e, ...patch } : e));
    saveMockEstaciones(next);
    return next.find((e) => e.id === id)!;
  }
  return (await api.patch<{ estacion: EstacionMonitoreo }>(`/estaciones/${id}`, patch)).estacion;
}

export async function setEstacionActiva(id: string, activa: boolean): Promise<EstacionMonitoreo> {
  if (USE_MOCK) return updateEstacion(id, { activa });
  return (await api.patch<{ estacion: EstacionMonitoreo }>(`/estaciones/${id}/estado`, { activa })).estacion;
}
