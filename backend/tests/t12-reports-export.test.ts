import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { createApp } from '../src/app';
import {
  generateHistoricalSeries,
  SEED_STATIONS,
} from '../src/db/realistic-seed-data';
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

class ReportTestUserRepo implements UserRepository {
  private readonly roles: RoleRecord[] = [
    { id: 1, nombre: 'Administrador', descripcion: 'Admin', permisosJson: {} },
    { id: 2, nombre: 'Tecnico', descripcion: 'Tecnico', permisosJson: {} },
    { id: 3, nombre: 'Analista', descripcion: 'Analista', permisosJson: {} },
    { id: 4, nombre: 'Consulta', descripcion: 'Consulta', permisosJson: {} },
  ];
  private readonly users = new Map<string, UserRecord>();

  async addUser(nombre: string, email: string, password: string, rol: RolNombre) {
    const role = this.roles.find((r) => r.nombre === rol)!;
    return this.createUser({
      nombre,
      email,
      passwordHash: await bcrypt.hash(password, 6),
      rolId: role.id,
      activo: true,
    });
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

class ReportTestMonitoringRepo implements MonitoringRepository {
  stations: StationRecord[] = [];
  measurements: MeasurementRecord[] = [];
  meteo: MeteorologyRecord[] = [];

  seed() {
    const byCode = new Map<string, StationRecord>();
    for (const s of SEED_STATIONS) {
      const st: StationRecord = {
        id: crypto.randomUUID(),
        codigo: s.codigo,
        nombre: s.nombre,
        descripcion: s.descripcion,
        ubicacionTexto: s.ubicacionTexto,
        zonaId: null,
        latitud: s.latitud,
        longitud: s.longitud,
        elevacionMsnm: s.elevacionMsnm,
        activa: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      this.stations.push(st);
      byCode.set(s.codigo, st);
    }

    const { measurements, meteorology } = generateHistoricalSeries();
    for (const m of measurements.slice(0, 60)) {
      const st = byCode.get(m.codigoEstacion)!;
      this.measurements.push({
        id: crypto.randomUUID(),
        estacionId: st.id,
        estacionCodigo: st.codigo,
        estacionNombre: st.nombre,
        contaminante: m.contaminante,
        valor: m.valor,
        unidad: m.unidad,
        fechaHora: m.fechaHora,
        origen: 'csv',
        registradoPor: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
    for (const w of meteorology.slice(0, 12)) {
      const st = byCode.get(w.codigoEstacion)!;
      this.meteo.push({
        id: crypto.randomUUID(),
        estacionId: st.id,
        estacionCodigo: st.codigo,
        estacionNombre: st.nombre,
        fechaHora: w.fechaHora,
        temperaturaC: w.temperaturaC,
        velocidadViento: w.velocidadViento,
        unidadViento: w.unidadViento,
        direccionGrados: w.direccionGrados,
        direccionCardinal: w.direccionCardinal,
        registradoPor: null,
        createdAt: new Date(),
      });
    }
  }

  async listStations() {
    return this.stations;
  }
  async findStationById(id: string) {
    return this.stations.find((s) => s.id === id) ?? null;
  }
  async findStationByCode(c: string) {
    return this.stations.find((s) => s.codigo === c.toUpperCase()) ?? null;
  }
  async createStation(_d: CreateStationData): Promise<StationRecord> {
    throw new Error('not used');
  }
  async updateStation(_id: string, _d: UpdateStationData) {
    return null;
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
  async upsertMeasurement(_d: CreateMeasurementData): Promise<MeasurementRecord> {
    throw new Error('not used');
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
  async upsertMeteorology(_d: CreateMeteorologyData): Promise<MeteorologyRecord> {
    throw new Error('not used');
  }
  async listThresholds(_c?: Contaminante): Promise<ThresholdRecord[]> {
    return [];
  }
  async getMaxValidRange() {
    return 1000;
  }
  async updateThresholdRange() {
    return null;
  }
}

class MemoryReportRepo implements ReportRepository {
  logs: ReportAuditRecord[] = [];
  async logReport(data: {
    tipoReporte: TipoReporte;
    formato: FormatoReporte;
    filtrosJson: Record<string, unknown>;
    generadoPor?: string | null;
  }): Promise<ReportAuditRecord> {
    const rec: ReportAuditRecord = {
      id: crypto.randomUUID(),
      tipoReporte: data.tipoReporte,
      formato: data.formato,
      filtrosJson: data.filtrosJson,
      generadoPor: data.generadoPor ?? null,
      createdAt: new Date(),
    };
    this.logs.unshift(rec);
    return rec;
  }
  async listReports(limit = 50) {
    return this.logs.slice(0, limit);
  }
}

describe('T12 - RF-06.9 Exportación de Mapas PNG/PDF y RF-09 Reportes por Contaminante/Estación', () => {
  let server: http.Server;
  let baseUrl: string;
  let analystToken: string;
  let viewerToken: string;
  let monitoringRepo: ReportTestMonitoringRepo;

  before(async () => {
    const userRepo = new ReportTestUserRepo();
    await userRepo.addUser('Ian Analista', 'analista@aire.local', 'Pass123!', 'Analista');
    await userRepo.addUser('Usuario Consulta', 'consulta@aire.local', 'Pass123!', 'Consulta');

    monitoringRepo = new ReportTestMonitoringRepo();
    monitoringRepo.seed();
    const reportRepo = new MemoryReportRepo();

    const app = createApp({
      userRepo,
      monitoringRepo,
      reportRepo,
      jwtSecret: 'secret_t12',
      jwtExpiresIn: '1h',
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    analystToken = (
      await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'analista@aire.local', password: 'Pass123!' }),
      }).then((r) => r.json())
    ).token;

    viewerToken = (
      await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'consulta@aire.local', password: 'Pass123!' }),
      }).then((r) => r.json())
    ).token;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('RF-09.1 y RF-09.2: Genera reportes por contaminante y por estación en JSON, CSV y PDF binario válido', async () => {
    // Usuario de consulta no puede generar nuevos reportes (403)
    const forbidden = await fetch(`${baseUrl}/api/v1/reportes/generar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
      body: JSON.stringify({ tipoReporte: 'por_contaminante', contaminante: 'PM2.5', formato: 'PDF' }),
    });
    assert.equal(forbidden.status, 403);

    // Reporte JSON por contaminante
    const jsonRes = await fetch(`${baseUrl}/api/v1/reportes/generar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analystToken}` },
      body: JSON.stringify({ tipoReporte: 'por_contaminante', contaminante: 'PM2.5', formato: 'JSON' }),
    });
    assert.equal(jsonRes.status, 200);
    const jsonData = await jsonRes.json();
    assert.ok(jsonData.reporte.porEstacion.length > 0);

    // Reporte PDF por contaminante
    const pdfRes = await fetch(`${baseUrl}/api/v1/reportes/generar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analystToken}` },
      body: JSON.stringify({ tipoReporte: 'por_contaminante', contaminante: 'PM2.5', formato: 'PDF' }),
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');

    // Reporte CSV por estación
    const estacionId = monitoringRepo.stations[0].id;
    const csvRes = await fetch(`${baseUrl}/api/v1/reportes/generar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analystToken}` },
      body: JSON.stringify({ tipoReporte: 'por_estacion', estacionId, formato: 'CSV' }),
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('Contaminante,Muestras,Minimo,Maximo,Promedio'));
  });

  it('RF-06.9: Exporta mapa de contaminación como imagen PNG válida y documento PDF con historial registrado', async () => {
    const pngRes = await fetch(`${baseUrl}/api/v1/reportes/exportar-mapa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` },
      body: JSON.stringify({
        contaminante: 'PM2.5',
        formato: 'PNG',
        celdasInterpoladas: [{ latitud: 19.39, longitud: -99.1, valorEstimado: 45.2 }],
      }),
    });
    assert.equal(pngRes.status, 200);
    assert.equal(pngRes.headers.get('content-type'), 'image/png');
    const pngBuf = Buffer.from(await pngRes.arrayBuffer());
    assert.deepEqual(Array.from(pngBuf.subarray(0, 4)), [137, 80, 78, 71]);

    const pdfMapRes = await fetch(`${baseUrl}/api/v1/reportes/exportar-mapa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analystToken}` },
      body: JSON.stringify({
        contaminante: 'PM2.5',
        formato: 'PDF',
        titulo: 'Mapa Oficial PM2.5 Valle de México',
      }),
    });
    assert.equal(pdfMapRes.status, 200);
    const pdfBuf = Buffer.from(await pdfMapRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');

    const hist = await fetch(`${baseUrl}/api/v1/reportes/historial`, {
      headers: { Authorization: `Bearer ${analystToken}` },
    }).then((r) => r.json());
    assert.equal(hist.historial.length, 4);
  });
});
