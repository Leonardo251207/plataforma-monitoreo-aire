import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { NAV_ITEMS } from './auth/roles';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import MapPage from './pages/MapPage';
import Placeholder from './pages/Placeholder';
import UsuariosPage from './pages/UsuariosPage';
import EstacionesPage from './pages/EstacionesPage';
import CapturaPage from './pages/captura/CapturaPage';
import MapasContaminacionPage from './pages/MapasContaminacionPage';
import Terreno3DPage from './pages/Terreno3DPage';
import ZonasCriticasPage from './pages/ZonasCriticasPage';
import ComparacionPage from './pages/comparacion/ComparacionPage';

const PAGES: Record<string, JSX.Element> = {
  '/usuarios': <UsuariosPage />,
  '/estaciones': <EstacionesPage />,
  '/captura': <CapturaPage />,
  '/mapas-contaminacion': <MapasContaminacionPage />,
  '/terreno-3d': <Terreno3DPage />,
  '/zonas-criticas': <ZonasCriticasPage />,
  '/comparacion': <ComparacionPage />,
};

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="center">Cargando…</div>;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/mapa" replace /> : <LoginPage />} />
      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/mapa" element={<MapPage />} />
        {NAV_ITEMS.filter((i) => i.path !== '/mapa').map((i) => (
          <Route
            key={i.path}
            path={i.path}
            element={<ProtectedRoute roles={i.roles}>{PAGES[i.path] ?? <Placeholder titulo={i.label} tarea={i.tarea} />}</ProtectedRoute>}
          />
        ))}
      </Route>
      <Route path="*" element={<Navigate to={user ? '/mapa' : '/login'} replace />} />
    </Routes>
  );
}
