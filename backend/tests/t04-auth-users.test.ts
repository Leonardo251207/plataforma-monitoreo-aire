import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { createApp } from '../src/app';
import {
  CreateUserData,
  RoleRecord,
  RolNombre,
  UpdateUserData,
  UserRecord,
  UserRepository,
} from '../src/repositories/user.repository';

class InMemoryUserRepository implements UserRepository {
  private readonly roles: RoleRecord[] = [
    { id: 1, nombre: 'Administrador', descripcion: 'Admin', permisosJson: { all: true } },
    { id: 2, nombre: 'Tecnico', descripcion: 'Tecnico', permisosJson: { mediciones: ['write'] } },
    { id: 3, nombre: 'Analista', descripcion: 'Analista', permisosJson: { mapas: ['generate'] } },
    { id: 4, nombre: 'Consulta', descripcion: 'Consulta', permisosJson: { mapas: ['read'] } },
  ];
  private readonly users = new Map<string, UserRecord>();

  async seedAdmin(email: string, password: string): Promise<UserRecord> {
    const role = this.roles[0];
    return this.createUser({
      nombre: 'Leonardo Admin',
      email,
      passwordHash: await bcrypt.hash(password, 8),
      rolId: role.id,
      activo: true,
    });
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const target = email.toLowerCase();
    for (const u of this.users.values()) {
      if (u.email === target) return u;
    }
    return null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.users.get(id) ?? null;
  }

  async findRoleByName(nombre: RolNombre): Promise<RoleRecord | null> {
    return this.roles.find((r) => r.nombre === nombre) ?? null;
  }

  async listRoles(): Promise<RoleRecord[]> {
    return this.roles;
  }

  async listUsers(): Promise<UserRecord[]> {
    return Array.from(this.users.values());
  }

  async createUser(data: CreateUserData): Promise<UserRecord> {
    const role = this.roles.find((r) => r.id === data.rolId)!;
    const now = new Date();
    const record: UserRecord = {
      id: crypto.randomUUID(),
      nombre: data.nombre,
      email: data.email.toLowerCase(),
      passwordHash: data.passwordHash,
      rolId: role.id,
      rolNombre: role.nombre,
      permisosJson: role.permisosJson,
      activo: data.activo ?? true,
      ultimoAcceso: null,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(record.id, record);
    return record;
  }

  async updateUser(id: string, data: UpdateUserData): Promise<UserRecord | null> {
    const existing = this.users.get(id);
    if (!existing) return null;
    const role = data.rolId ? this.roles.find((r) => r.id === data.rolId)! : undefined;
    const updated: UserRecord = {
      ...existing,
      ...(data.nombre !== undefined ? { nombre: data.nombre } : {}),
      ...(data.email !== undefined ? { email: data.email.toLowerCase() } : {}),
      ...(role ? { rolId: role.id, rolNombre: role.nombre, permisosJson: role.permisosJson } : {}),
      ...(data.activo !== undefined ? { activo: data.activo } : {}),
      updatedAt: new Date(),
    };
    this.users.set(id, updated);
    return updated;
  }

  async updatePassword(id: string, passwordHash: string): Promise<void> {
    const existing = this.users.get(id);
    if (existing) {
      existing.passwordHash = passwordHash;
      existing.updatedAt = new Date();
    }
  }

  async touchLastLogin(id: string): Promise<void> {
    const existing = this.users.get(id);
    if (existing) existing.ultimoAcceso = new Date();
  }
}

describe('T04 - RF-10 Auth, Usuarios y Permisos de 4 Roles', () => {
  let server: http.Server;
  let baseUrl: string;
  let repo: InMemoryUserRepository;

  before(async () => {
    repo = new InMemoryUserRepository();
    await repo.seedAdmin('admin@aire.local', 'Admin123!');
    const app = createApp({ userRepo: repo, jwtSecret: 'test_secret_rf10', jwtExpiresIn: '1h' });
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function req(method: string, path: string, body?: unknown, token?: string) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, json };
  }

  it('RF-10.1: Rechaza credenciales inválidas y permite login + consulta /me + logout con revocación', async () => {
    const bad = await req('POST', '/api/v1/auth/login', {
      email: 'admin@aire.local',
      password: 'WrongPassword',
    });
    assert.equal(bad.status, 401);

    const login = await req('POST', '/api/v1/auth/login', {
      email: 'admin@aire.local',
      password: 'Admin123!',
    });
    assert.equal(login.status, 200);
    assert.ok(login.json.token);
    assert.equal(login.json.usuario.rol, 'Administrador');

    const me = await req('GET', '/api/v1/auth/me', undefined, login.json.token);
    assert.equal(me.status, 200);
    assert.equal(me.json.usuario.email, 'admin@aire.local');

    const logout = await req('POST', '/api/v1/auth/logout', undefined, login.json.token);
    assert.equal(logout.status, 200);

    const afterLogout = await req('GET', '/api/v1/auth/me', undefined, login.json.token);
    assert.equal(afterLogout.status, 401);
  });

  it('RF-10.2 y RF-10.3: Admin crea usuario, cambia rol/contraseña, y bloquea acceso sin rol Admin (403)', async () => {
    const adminLogin = await req('POST', '/api/v1/auth/login', {
      email: 'admin@aire.local',
      password: 'Admin123!',
    });
    const adminToken = adminLogin.json.token as string;

    const createRes = await req(
      'POST',
      '/api/v1/usuarios',
      {
        nombre: 'Ian Investigador',
        email: 'ian@aire.local',
        password: 'IanPassword1!',
        rol: 'Tecnico',
      },
      adminToken
    );
    assert.equal(createRes.status, 201);
    const ianId = createRes.json.usuario.id as string;
    assert.equal(createRes.json.usuario.rol, 'Tecnico');

    // Tecnico inicia sesión y NO puede gestionar usuarios (403)
    const ianLogin = await req('POST', '/api/v1/auth/login', {
      email: 'ian@aire.local',
      password: 'IanPassword1!',
    });
    assert.equal(ianLogin.status, 200);

    const forbidden = await req('GET', '/api/v1/usuarios', undefined, ianLogin.json.token);
    assert.equal(forbidden.status, 403);

    // Admin reasigna rol de Tecnico -> Analista y resetea contraseña
    const patchRole = await req(
      'PATCH',
      `/api/v1/usuarios/${ianId}`,
      { rol: 'Analista' },
      adminToken
    );
    assert.equal(patchRole.status, 200);
    assert.equal(patchRole.json.usuario.rol, 'Analista');

    const patchPass = await req(
      'PATCH',
      `/api/v1/usuarios/${ianId}/password`,
      { newPassword: 'NuevaClave2026!' },
      adminToken
    );
    assert.equal(patchPass.status, 200);

    const ianNewLogin = await req('POST', '/api/v1/auth/login', {
      email: 'ian@aire.local',
      password: 'NuevaClave2026!',
    });
    assert.equal(ianNewLogin.status, 200);
    assert.equal(ianNewLogin.json.usuario.rol, 'Analista');
  });
});
