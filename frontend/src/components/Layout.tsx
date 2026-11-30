import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Map, Users, RadioTower, ClipboardList, Layers, Mountain, TriangleAlert, GitCompareArrows, LogOut, Menu, X, Wind } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { navForRole } from '../auth/roles';
import { rolLabel } from '../utils/labels';

const ICONS: Record<string, typeof Map> = {
  '/mapa': Map, '/usuarios': Users, '/estaciones': RadioTower, '/captura': ClipboardList,
  '/mapas-contaminacion': Layers, '/terreno-3d': Mountain, '/zonas-criticas': TriangleAlert, '/comparacion': GitCompareArrows,
};

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  if (!user) return null;

  return (
    <div className="shell">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setOpen(true)} aria-label="Abrir menú"><Menu size={20} /></button>
        <span className="brand"><Wind size={18} /> AireMX</span>
      </header>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <div className="sidebar-head">
          <span className="brand"><Wind size={20} /> AireMX</span>
          <button className="icon-btn only-mobile" onClick={() => setOpen(false)} aria-label="Cerrar menú"><X size={18} /></button>
        </div>
        <nav>
          {navForRole(user.rol).map((i) => {
            const Icon = ICONS[i.path] ?? Map;
            return (
              <NavLink key={i.path} to={i.path} className={({ isActive }) => (isActive ? 'active' : '')}>
                <Icon size={18} strokeWidth={1.75} /> {i.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="user">
          <div className="avatar">{user.nombre.charAt(0)}</div>
          <div className="user-info"><strong>{user.nombre}</strong><small>{rolLabel(user.rol)}</small></div>
          <button className="icon-btn" onClick={logout} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={18} /></button>
        </div>
      </aside>
      <main><Outlet /></main>
    </div>
  );
}
