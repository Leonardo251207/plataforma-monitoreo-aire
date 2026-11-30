import type { RolUsuario } from '../types/contracts';

export interface NavItem {
  path: string;
  label: string;
  roles: RolUsuario[];
  tarea: string; // tarea del tablero que lo implementa
}

/** Matriz de navegación por rol (alineada con permisos_json del seed). */
export const NAV_ITEMS: NavItem[] = [
  { path: '/mapa', label: 'Mapa 2D', roles: ['Administrador', 'Tecnico', 'Analista', 'Consulta'], tarea: 'T03' },
  { path: '/usuarios', label: 'Usuarios', roles: ['Administrador'], tarea: 'T07' },
  { path: '/estaciones', label: 'Estaciones', roles: ['Administrador'], tarea: 'T07' },
  { path: '/captura', label: 'Captura de datos', roles: ['Administrador', 'Tecnico'], tarea: 'T08' },
  { path: '/mapas-contaminacion', label: 'Mapas de contaminación', roles: ['Administrador', 'Analista', 'Consulta'], tarea: 'T11' },
  { path: '/terreno-3d', label: 'Terreno 3D', roles: ['Administrador', 'Analista', 'Consulta'], tarea: 'T13' },
  { path: '/zonas-criticas', label: 'Zonas críticas', roles: ['Administrador', 'Analista', 'Consulta'], tarea: 'T14' },
  { path: '/comparacion', label: 'Comparación temporal', roles: ['Administrador', 'Analista'], tarea: 'T15' },
];

export const navForRole = (rol: RolUsuario) => NAV_ITEMS.filter((i) => i.roles.includes(rol));
