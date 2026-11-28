import { prisma } from '../lib/prisma';
import {
  CreateUserData,
  RoleRecord,
  RolNombre,
  UpdateUserData,
  UserRecord,
  UserRepository,
} from './user.repository';

function mapUser(row: {
  id: string;
  nombre: string;
  email: string;
  passwordHash: string;
  rolId: number;
  activo: boolean;
  ultimoAcceso: Date | null;
  createdAt: Date;
  updatedAt: Date;
  rol: {
    nombre: string;
    permisosJson: unknown;
  };
}): UserRecord {
  return {
    id: row.id,
    nombre: row.nombre,
    email: row.email,
    passwordHash: row.passwordHash,
    rolId: row.rolId,
    rolNombre: row.rol.nombre as RolNombre,
    permisosJson: (row.rol.permisosJson ?? {}) as Record<string, unknown>,
    activo: row.activo,
    ultimoAcceso: row.ultimoAcceso,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class PrismaUserRepository implements UserRepository {
  async findByEmail(email: string): Promise<UserRecord | null> {
    const user = await prisma.usuario.findUnique({
      where: { email: email.toLowerCase() },
      include: { rol: true },
    });
    return user ? mapUser(user) : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const user = await prisma.usuario.findUnique({
      where: { id },
      include: { rol: true },
    });
    return user ? mapUser(user) : null;
  }

  async findRoleByName(nombre: RolNombre): Promise<RoleRecord | null> {
    const role = await prisma.role.findUnique({ where: { nombre } });
    if (!role) return null;
    return {
      id: role.id,
      nombre: role.nombre as RolNombre,
      descripcion: role.descripcion,
      permisosJson: (role.permisosJson ?? {}) as Record<string, unknown>,
    };
  }

  async listRoles(): Promise<RoleRecord[]> {
    const roles = await prisma.role.findMany({ orderBy: { id: 'asc' } });
    return roles.map((r) => ({
      id: r.id,
      nombre: r.nombre as RolNombre,
      descripcion: r.descripcion,
      permisosJson: (r.permisosJson ?? {}) as Record<string, unknown>,
    }));
  }

  async listUsers(): Promise<UserRecord[]> {
    const users = await prisma.usuario.findMany({
      include: { rol: true },
      orderBy: { createdAt: 'asc' },
    });
    return users.map(mapUser);
  }

  async createUser(data: CreateUserData): Promise<UserRecord> {
    const created = await prisma.usuario.create({
      data: {
        nombre: data.nombre,
        email: data.email.toLowerCase(),
        passwordHash: data.passwordHash,
        rolId: data.rolId,
        activo: data.activo ?? true,
      },
      include: { rol: true },
    });
    return mapUser(created);
  }

  async updateUser(id: string, data: UpdateUserData): Promise<UserRecord | null> {
    const updated = await prisma.usuario.update({
      where: { id },
      data: {
        ...(data.nombre !== undefined ? { nombre: data.nombre } : {}),
        ...(data.email !== undefined ? { email: data.email.toLowerCase() } : {}),
        ...(data.rolId !== undefined ? { rolId: data.rolId } : {}),
        ...(data.activo !== undefined ? { activo: data.activo } : {}),
      },
      include: { rol: true },
    });
    return mapUser(updated);
  }

  async updatePassword(id: string, passwordHash: string): Promise<void> {
    await prisma.usuario.update({
      where: { id },
      data: { passwordHash },
    });
  }

  async touchLastLogin(id: string): Promise<void> {
    await prisma.usuario.update({
      where: { id },
      data: { ultimoAcceso: new Date() },
    });
  }
}
