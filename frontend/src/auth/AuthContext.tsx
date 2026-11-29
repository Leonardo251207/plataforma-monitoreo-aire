import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { RolUsuario } from '../types/contracts';
import { api, setToken, getToken, ApiError } from '../api/client';
import { USE_MOCK } from '../config';
import { findMockUser, markMockLogin } from '../data/mockStore';

export interface SessionUser { id: string; nombre: string; email: string; rol: RolUsuario }

interface AuthCtx {
  user: SessionUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Ctx);

const USER_KEY = 'aire_user';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  // Restaura sesión validando el token con /auth/me
  useEffect(() => {
    const cached = localStorage.getItem(USER_KEY);
    if (!getToken() || !cached) { setLoading(false); return; }
    if (USE_MOCK) { setUser(JSON.parse(cached)); setLoading(false); return; }
    api.get<{ usuario?: SessionUser } & Partial<SessionUser>>('/auth/me')
      .then((r) => setUser(r.usuario ?? (r as SessionUser)))
      .catch(() => { setToken(null); localStorage.removeItem(USER_KEY); })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    if (USE_MOCK) {
      const u = findMockUser(email.trim().toLowerCase(), password);
      if (!u) throw new ApiError(401, 'Credenciales inválidas');
      if (!u.activo) throw new ApiError(403, 'Usuario inactivo');
      markMockLogin(u.id);
      const sesion: SessionUser = { id: u.id, nombre: u.nombre, email: u.email, rol: u.rol };
      setToken('mock-token');
      localStorage.setItem(USER_KEY, JSON.stringify(sesion));
      setUser(sesion);
      return;
    }
    const r = await api.post<{ token: string; usuario: SessionUser }>('/auth/login', { email, password });
    setToken(r.token);
    localStorage.setItem(USER_KEY, JSON.stringify(r.usuario));
    setUser(r.usuario);
  };

  const logout = async () => {
    try { if (!USE_MOCK) await api.post('/auth/logout'); } catch { /* token ya inválido */ }
    setToken(null);
    localStorage.removeItem(USER_KEY);
    setUser(null);
  };

  return <Ctx.Provider value={{ user, loading, login, logout }}>{children}</Ctx.Provider>;
}
