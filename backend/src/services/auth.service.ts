import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { TokenBlacklist } from '../middleware/auth';
import {
  RoleRecord,
  RolNombre,
  UserRecord,
  UserRepository,
} from '../repositories/user.repository';

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
  }
}

export interface PublicUserDto {
  id: string;
  nombre: string;
  email: string;
  rol: RolNombre;
  permisos: Record<string, unknown>;
  activo: boolean;
  ultimoAcceso: Date | null;
}

function toPublicUser(user: UserRecord): PublicUserDto {
  return {
    id: user.id,
    nombre: user.nombre,
    email: user.email,
    rol: user.rolNombre,
    permisos: user.permisosJson,
    activo: user.activo,
    ultimoAcceso: user.ultimoAcceso,
  };
}

export class AuthService {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly blacklist: TokenBlacklist,
    private readonly jwtSecret: string,
    private readonly jwtExpiresIn: string
  ) {}

  async login(email: string, password: string): Promise<{ token: string; usuario: PublicUserDto }> {
    const user = await this.userRepo.findByEmail(email.trim().toLowerCase());
    if (!user) {
      throw new AppError(401, 'Credenciales inválidas');
    }
    if (!user.activo) {
      throw new AppError(403, 'La cuenta está desactivada');
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      throw new AppError(401, 'Credenciales inválidas');
    }

    await this.userRepo.touchLastLogin(user.id);

    const jti = crypto.randomUUID();
    const token = jwt.sign(
      {
        sub: user.id,
        email: user.email,
        rol: user.rolNombre,
        jti,
      },
      this.jwtSecret,
      { expiresIn: this.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
    );

    return {
      token,
      usuario: toPublicUser({ ...user, ultimoAcceso: new Date() }),
    };
  }

  logout(jti: string, exp?: number): void {
    this.blacklist.revoke(jti, exp);
  }

  async getProfile(userId: string): Promise<PublicUserDto> {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new AppError(404, 'Usuario no encontrado');
    }
    return toPublicUser(user);
  }

  async listRoles(): Promise<RoleRecord[]> {
    return this.userRepo.listRoles();
  }

  async listUsers(): Promise<PublicUserDto[]> {
    const users = await this.userRepo.listUsers();
    return users.map(toPublicUser);
  }

  async createUser(input: {
    nombre: string;
    email: string;
    password: string;
    rol: RolNombre;
    activo?: boolean;
  }): Promise<PublicUserDto> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.userRepo.findByEmail(normalizedEmail);
    if (existing) {
      throw new AppError(409, 'Ya existe un usuario con ese correo electrónico');
    }

    const role = await this.userRepo.findRoleByName(input.rol);
    if (!role) {
      throw new AppError(400, `Rol inválido: ${input.rol}`);
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const created = await this.userRepo.createUser({
      nombre: input.nombre.trim(),
      email: normalizedEmail,
      passwordHash,
      rolId: role.id,
      activo: input.activo ?? true,
    });
    return toPublicUser(created);
  }

  async updateUser(
    id: string,
    input: {
      nombre?: string;
      email?: string;
      rol?: RolNombre;
      activo?: boolean;
    }
  ): Promise<PublicUserDto> {
    const existing = await this.userRepo.findById(id);
    if (!existing) {
      throw new AppError(404, 'Usuario no encontrado');
    }

    let rolId: number | undefined;
    if (input.rol) {
      const role = await this.userRepo.findRoleByName(input.rol);
      if (!role) {
        throw new AppError(400, `Rol inválido: ${input.rol}`);
      }
      rolId = role.id;
    }

    if (input.email && input.email.trim().toLowerCase() !== existing.email) {
      const emailTaken = await this.userRepo.findByEmail(input.email.trim().toLowerCase());
      if (emailTaken) {
        throw new AppError(409, 'El correo ya está en uso por otro usuario');
      }
    }

    const updated = await this.userRepo.updateUser(id, {
      ...(input.nombre !== undefined ? { nombre: input.nombre.trim() } : {}),
      ...(input.email !== undefined ? { email: input.email.trim().toLowerCase() } : {}),
      ...(rolId !== undefined ? { rolId } : {}),
      ...(input.activo !== undefined ? { activo: input.activo } : {}),
    });

    if (!updated) {
      throw new AppError(404, 'Usuario no encontrado');
    }
    return toPublicUser(updated);
  }

  async changePassword(
    targetUserId: string,
    newPassword: string,
    currentPassword?: string
  ): Promise<void> {
    const user = await this.userRepo.findById(targetUserId);
    if (!user) {
      throw new AppError(404, 'Usuario no encontrado');
    }

    if (currentPassword !== undefined) {
      const matches = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!matches) {
        throw new AppError(400, 'La contraseña actual no coincide');
      }
    }

    const hash = await bcrypt.hash(newPassword, 10);
    await this.userRepo.updatePassword(targetUserId, hash);
  }
}
