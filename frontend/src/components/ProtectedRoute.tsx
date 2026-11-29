import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import type { RolUsuario } from '../types/contracts';

export default function ProtectedRoute({ children, roles }: { children: ReactNode; roles?: RolUsuario[] }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.rol)) return <Navigate to="/mapa" replace />;
  return <>{children}</>;
}
