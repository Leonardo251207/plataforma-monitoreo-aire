export type RolNombre = 'Administrador' | 'Tecnico' | 'Analista' | 'Consulta';

export interface RoleRecord {
  id: number;
  nombre: RolNombre;
  descripcion: string;
  permisosJson: Record<string, unknown>;
}

export interface UserRecord {
  id: string;
  nombre: string;
  email: string;
  passwordHash: string;
  rolId: number;
  rolNombre: RolNombre;
  permisosJson: Record<string, unknown>;
  activo: boolean;
  ultimoAcceso: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserData {
  nombre: string;
  email: string;
  passwordHash: string;
  rolId: number;
  activo?: boolean;
}

export interface UpdateUserData {
  nombre?: string;
  email?: string;
  rolId?: number;
  activo?: boolean;
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  findRoleByName(nombre: RolNombre): Promise<RoleRecord | null>;
  listRoles(): Promise<RoleRecord[]>;
  listUsers(): Promise<UserRecord[]>;
  createUser(data: CreateUserData): Promise<UserRecord>;
  updateUser(id: string, data: UpdateUserData): Promise<UserRecord | null>;
  updatePassword(id: string, passwordHash: string): Promise<void>;
  touchLastLogin(id: string): Promise<void>;
}
