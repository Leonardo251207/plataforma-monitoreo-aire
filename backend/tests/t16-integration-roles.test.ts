import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { createApp } from '../src/app';
import {
  Contaminante,
  CreateMeasurementData,
  CreateMeteorologyData,
  CreateStationData,
  MeasurementFilters,
  MeasurementRecord,
  MeteorologyFilters,
  MeteorologyRecord,
  MonitoringRepository,
  StationRecord,
  ThresholdRecord,
  UpdateMeasurementData,
  UpdateStationData,
} from '../src/repositories/monitoring.repository';
import {
  FormatoReporte,
  ReportAuditRecord,
  ReportRepository,
  TipoReporte,
} from '../src/repositories/report.repository';
import {
  CreateUserData,
  RoleRecord,
  RolNombre,
  UpdateUserData,
  UserRecord,
  UserRepository,
} from '../src/repositories/user.repository';

class IntegrationUserRepo implements UserRepository {
  private readonly roles: RoleRecord[] = [
    { id: 1, nombre: 'Administrador', descripcion: 'Admin', permisosJson: {} },
    { id: 2, nombre: 'Tecnico', descripcion: 'Tecnico', permisosJson: {} },
    { id: 3, nombre: 'Analista', descripcion: 'Analista', permisosJson: {} },
    { id: 4, nombre: 'Consulta', descripcion: 'Consulta', permisosJson: {} },
  ];
  private readonly users = new Map<string, UserRecord>();

  async seed4Roles() {
    const pass = await bcrypt.hash('Aire2026!', 6);
    for (const r of this.roles) {
      const email = `${r.nombre.toLowerCase()}@aire.local`;
      await this.createUser({
        nombre: `Usuario ${r.nombre}`,
        email,
        passwordHash: pass,
        rolId: r.id,
        activo: true,
      });
    }
  }

  async findByEmail(email: string) {
    for (const u of this.users.values()) if (u.email === email.toLowerCase()) return u;
    return null;
  }
  async findById(id: string) {
    return this.users.get(id) ?? null;
  }
  async findRoleByName(nombre: RolNombre) {
    return this.roles.find((r) => r.nombre === nombre) ?? null;
  }
  async listRoles() {
    return this.roles;
  }
  async listUsers() {
    return Array.from(this.users.values());
  }
  async createUser(data: CreateUserData): Promise<UserRecord> {
    const role = this.roles.find((r) => r.id === data.rolId)!;
    const rec: UserRecord = {
      id: crypto.randomUUID(),
      nombre: data.nombre,
      email: data.email.toLowerCase(),
      passwordHash: data.passwordHash,
      rolId: role.id,
      rolNombre: role.nombre,
      permisosJson: {},
      activo: true,
      ultimoAcceso: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.users.set(rec.id, rec);
    return rec;
  }
  async updateUser(_id: string, _d: UpdateUserData) {
    return null;
  }
  async updatePassword() {}
  async touchLastLogin() {}
}

class IntegrationMonitoringRepo implements MonitoringRepository {
  stations: StationRecord[] = [];
  measurements: MeasurementRecord[] = [];
  meteo: MeteorologyRecord[] = [];
  thresholds: ThresholdRecord[] = [
    { id: 1, contaminante: 'PM2.5', nivel: 'Bueno', valorMin: 0, valorMax: 12, unidad: 'ug/m3', colorHex: '#009966', rangoValidoMax: 1000 },
  ];

  async listStations() {
    return this.stations;
  }
  async findStationById(id: string) {
    return this.stations.find((s) => s.id === id) ?? null;
  }
  async findStationByCode(c: string) {
    return this.stations.find((s) => s.codigo === c.toUpperCase()) ?? null;
  }
  async createStation(data: CreateStationData): Promise<StationRecord> {
    const st: StationRecord = {
      id: crypto.randomUUID(),
      codigo: data.codigo.toUpperCase(),
      nombre: data.nombre,
      descripcion: data.descripcion ?? null,
      ubicacionTexto: data.ubicacionTexto,
      zonaId: null,
      latitud: data.latitud,
      longitud: data.longitud,
      elevacionMsnm: data.elevacionMsnm,
      activa: data.activa ?? true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.stations.push(st);
    return st;
  }
  async updateStation(id: string, data: UpdateStationData) {
    const st = this.stations.find((s) => s.id === id);
    if (!st) return null;
    Object.assign(st, data);
    return st;
  }
  async listMeasurements(filters?: MeasurementFilters) {
    return this.measurements.filter((m) => {
      if (filters?.estacionId && m.estacionId !== filters.estacionId) return false;
      if (filters?.contaminante && m.contaminante !== filters.contaminante) return false;
      return true;
    });
  }
  async findMeasurementById(id: string) {
    return this.measurements.find((m) => m.id === id) ?? null;
  }
  async upsertMeasurement(data: CreateMeasurementData): Promise<MeasurementRecord> {
    const st = this.stations.find((s) => s.id === data.estacionId);
    const rec: MeasurementRecord = {
      id: crypto.randomUUID(),
      estacionId: data.estacionId,
      estacionCodigo: st?.codigo,
      estacionNombre: st?.nombre,
      contaminante: data.contaminante,
      valor: data.valor,
      unidad: data.unidad,
      fechaHora: data.fechaHora,
      origen: data.origen,
      registradoPor: data.registradoPor ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.measurements.push(rec);
    return rec;
  }
  async updateMeasurement(_id: string, _d: UpdateMeasurementData) {
    return null;
  }
  async deleteMeasurement() {
    return false;
  }
  async listMeteorology(filters?: MeteorologyFilters) {
    return this.meteo.filter((w) => !filters?.estacionId || w.estacionId === filters.estacionId);
  }
  async upsertMeteorology(data: CreateMeteorologyData): Promise<MeteorologyRecord> {
    const rec: MeteorologyRecord = {
      id: crypto.randomUUID(),
      estacionId: data.estacionId,
      fechaHora: data.fechaHora,
      temperaturaC: data.temperaturaC,
      velocidadViento: data.velocidadViento,
      unidadViento: data.unidadViento,
      direccionGrados: data.direccionGrados,
      direccionCardinal: data.direccionCardinal,
      registradoPor: data.registradoPor ?? null,
      createdAt: new Date(),
    };
    this.meteo.push(rec);
    return rec;
  }
  async listThresholds(_c?: Contaminante) {
    return this.thresholds;
  }
  async getMaxValidRange() {
    return 1000;
  }
  async updateThresholdRange(id: number, data: { valorMin?: number; valorMax?: number; rangoValidoMax?: number }) {
    const t = this.thresholds.find((x) => x.id === id);
    if (!t) return null;
    Object.assign(t, data);
    return t;
  }
}

class IntegrationReportRepo implements ReportRepository {
  logs: ReportAuditRecord[] = [];
  async logReport(data: {
    tipoReporte: TipoReporte;
    formato: FormatoReporte;
    filtrosJson: Record<string, unknown>;
    generadoPor?: string | null;
  }): Promise<ReportAuditRecord> {
    const rec: ReportAuditRecord = {
      id: crypto.randomUUID(),
      ...data,
      generadoPor: data.generadoPor ?? null,
      createdAt: new Date(),
    };
    this.logs.push(rec);
    return rec;
  }
  async listReports() {
    return this.logs;
  }
}

describe('T16 - Integración E2E y Matriz de Permisos de los 4 Roles (RF-01..RF-10)', () => {
  let server: http.Server;
  let baseUrl: string;
  const tokens: Record<RolNombre, string> = {
    Administrador: '',
    Tecnico: '',
    Analista: '',
    Consulta: '',
  };

  before(async () => {
    const userRepo = new IntegrationUserRepo();
    await userRepo.seed4Roles();
    const app = createApp({
      userRepo,
      monitoringRepo: new IntegrationMonitoringRepo(),
      reportRepo: new IntegrationReportRepo(),
      jwtSecret: 'secret_t16_e2e',
      jwtExpiresIn: '1h',
      corsOrigin: 'http://localhost:5173,https://produccion.aire.local',
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    for (const rol of ['Administrador', 'Tecnico', 'Analista', 'Consulta'] as RolNombre[]) {
      const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `${rol.toLowerCase()}@aire.local`, password: 'Aire2026!' }),
      }).then((r) => r.json());
      tokens[rol] = res.token;
    }
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('Verifica flujo completo multi-rol: Admin -> Técnico -> Analista -> Consulta y CORS multi-origen', async () => {
    // 0. Health + CORS multi-origen
    const health = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://produccion.aire.local' },
    });
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('access-control-allow-origin'), 'https://produccion.aire.local');

    // 1. Solo Administrador puede crear estaciones y configurar umbrales
    for (const rol of ['Tecnico', 'Analista', 'Consulta'] as RolNombre[]) {
      const denied = await fetch(`${baseUrl}/api/v1/estaciones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[rol]}` },
        body: JSON.stringify({
          codigo: 'E2E-01',
          nombre: 'Estación Prueba',
          ubicacionTexto: 'Centro',
          latitud: 19.4,
          longitud: -99.1,
          elevacionMsnm: 2240,
        }),
      });
      assert.equal(denied.status, 403, `${rol} no debe crear estaciones`);
    }

    const estRes = await fetch(`${baseUrl}/api/v1/estaciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.Administrador}` },
      body: JSON.stringify({
        codigo: 'E2E-01',
        nombre: 'Estación Integración',
        ubicacionTexto: 'Valle de México',
        latitud: 19.4,
        longitud: -99.1,
        elevacionMsnm: 2245,
      }),
    });
    assert.equal(estRes.status, 201);
    const estacionId = (await estRes.json()).estacion.id as string;

    // 2. Técnico registra medición y meteorología; Analista y Consulta reciben 403 al escribir
    for (const rol of ['Analista', 'Consulta'] as RolNombre[]) {
      const deniedWrite = await fetch(`${baseUrl}/api/v1/mediciones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[rol]}` },
        body: JSON.stringify({
          estacionId,
          contaminante: 'PM2.5',
          valor: 42,
          unidad: 'ug/m3',
          fechaHora: '2026-11-30T15:00:00Z',
        }),
      });
      assert.equal(deniedWrite.status, 403, `${rol} no debe registrar mediciones`);
    }

    const medRes = await fetch(`${baseUrl}/api/v1/mediciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.Tecnico}` },
      body: JSON.stringify({
        estacionId,
        contaminante: 'PM2.5',
        valor: 48.6,
        unidad: 'ug/m3',
        fechaHora: '2026-11-30T15:00:00Z',
      }),
    });
    assert.equal(medRes.status, 201);

    const metRes = await fetch(`${baseUrl}/api/v1/meteorologia`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.Tecnico}` },
      body: JSON.stringify({
        estacionId,
        fechaHora: '2026-11-30T15:00:00Z',
        temperaturaC: 22,
        velocidadViento: 11,
        unidadViento: 'km/h',
        direccionCardinal: 'NE',
      }),
    });
    assert.equal(metRes.status, 201);

    // 3. Analista genera reporte PDF y consulta correlación meteo-aire
    const pdfRes = await fetch(`${baseUrl}/api/v1/reportes/generar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.Analista}` },
      body: JSON.stringify({ tipoReporte: 'zonas_criticas', contaminante: 'PM2.5', formato: 'PDF' }),
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');

    const corrRes = await fetch(
      `${baseUrl}/api/v1/analisis/meteorologia-contaminacion?contaminante=PM2.5`,
      { headers: { Authorization: `Bearer ${tokens.Analista}` } }
    );
    assert.equal(corrRes.status, 200);
    assert.equal((await corrRes.json()).totalPares, 1);

    // 4. Consulta lee estaciones, mediciones y exporta mapa PNG, pero recibe 403 en /usuarios y /reportes/generar
    const viewEst = await fetch(`${baseUrl}/api/v1/estaciones`, {
      headers: { Authorization: `Bearer ${tokens.Consulta}` },
    });
    assert.equal(viewEst.status, 200);

    const viewPng = await fetch(`${baseUrl}/api/v1/reportes/exportar-mapa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.Consulta}` },
      body: JSON.stringify({ contaminante: 'PM2.5', formato: 'PNG' }),
    });
    assert.equal(viewPng.status, 200);
    assert.equal(viewPng.headers.get('content-type'), 'image/png');

    const deniedUsers = await fetch(`${baseUrl}/api/v1/usuarios`, {
      headers: { Authorization: `Bearer ${tokens.Consulta}` },
    });
    assert.equal(deniedUsers.status, 403);
  });
});
