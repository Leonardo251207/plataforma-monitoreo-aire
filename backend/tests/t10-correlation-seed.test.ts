import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { createApp } from '../src/app';
import {
  buildSeedDemGrid,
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
  CreateUserData,
  RoleRecord,
  RolNombre,
  UpdateUserData,
  UserRecord,
  UserRepository,
} from '../src/repositories/user.repository';

class SeedUserRepo implements UserRepository {
  private readonly roles: RoleRecord[] = [
    { id: 1, nombre: 'Administrador', descripcion: 'Admin', permisosJson: {} },
    { id: 2, nombre: 'Tecnico', descripcion: 'Tecnico', permisosJson: {} },
    { id: 3, nombre: 'Analista', descripcion: 'Analista', permisosJson: {} },
    { id: 4, nombre: 'Consulta', descripcion: 'Consulta', permisosJson: {} },
  ];
  private readonly users = new Map<string, UserRecord>();

  async addAnalyst(email: string, password: string) {
    const role = this.roles[2];
    return this.createUser({
      nombre: 'Ian Analista',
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
      activo: data.activo ?? true,
      ultimoAcceso: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.users.set(rec.id, rec);
    return rec;
  }
  async updateUser(_id: string, _data: UpdateUserData) {
    return null;
  }
  async updatePassword() {}
  async touchLastLogin() {}
}

class SeededMonitoringRepo implements MonitoringRepository {
  private stations: StationRecord[] = [];
  private measurements: MeasurementRecord[] = [];
  private meteo: MeteorologyRecord[] = [];

  seedAll() {
    const byCode = new Map<string, StationRecord>();
    for (const s of SEED_STATIONS) {
      const rec: StationRecord = {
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
      this.stations.push(rec);
      byCode.set(s.codigo, rec);
    }

    const { measurements, meteorology } = generateHistoricalSeries();
    for (const m of measurements) {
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

    for (const w of meteorology) {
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
  async findStationByCode(codigo: string) {
    return this.stations.find((s) => s.codigo === codigo.toUpperCase()) ?? null;
  }
  async createStation(_d: CreateStationData): Promise<StationRecord> {
    throw new Error('Not needed');
  }
  async updateStation(_id: string, _d: UpdateStationData) {
    return null;
  }
  async listMeasurements(filters?: MeasurementFilters) {
    return this.measurements.filter((m) => {
      if (filters?.estacionId && m.estacionId !== filters.estacionId) return false;
      if (filters?.contaminante && m.contaminante !== filters.contaminante) return false;
      if (filters?.desde && m.fechaHora < filters.desde) return false;
      if (filters?.hasta && m.fechaHora > filters.hasta) return false;
      return true;
    });
  }
  async findMeasurementById(id: string) {
    return this.measurements.find((m) => m.id === id) ?? null;
  }
  async upsertMeasurement(_d: CreateMeasurementData): Promise<MeasurementRecord> {
    throw new Error('Not needed');
  }
  async updateMeasurement(_id: string, _d: UpdateMeasurementData) {
    return null;
  }
  async deleteMeasurement() {
    return false;
  }
  async listMeteorology(filters?: MeteorologyFilters) {
    return this.meteo.filter((w) => {
      if (filters?.estacionId && w.estacionId !== filters.estacionId) return false;
      if (filters?.desde && w.fechaHora < filters.desde) return false;
      if (filters?.hasta && w.fechaHora > filters.hasta) return false;
      return true;
    });
  }
  async upsertMeteorology(_d: CreateMeteorologyData): Promise<MeteorologyRecord> {
    throw new Error('Not needed');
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

describe('T10 - Dataset Semilla Realista (SINAICA + DEM) y Endpoint RF-05.7 Correlación Meteo-Aire', () => {
  let server: http.Server;
  let baseUrl: string;
  let token: string;

  before(async () => {
    const userRepo = new SeedUserRepo();
    await userRepo.addAnalyst('analista@aire.local', 'Aire2026!');
    const monitoringRepo = new SeededMonitoringRepo();
    monitoringRepo.seedAll();

    const app = createApp({ userRepo, monitoringRepo, jwtSecret: 'secret_t10', jwtExpiresIn: '1h' });
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const login = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'analista@aire.local', password: 'Aire2026!' }),
    }).then((r) => r.json());
    token = login.token;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('Dataset semilla genera DEM 20x20 coherente, 6 estaciones SINAICA y series históricas completas', () => {
    const dem = buildSeedDemGrid();
    assert.equal(dem.filas, 20);
    assert.equal(dem.columnas, 20);
    assert.ok(dem.elevacionMin >= 2200 && dem.elevacionMax <= 3300);
    assert.equal(SEED_STATIONS.length, 6);
    assert.ok(SEED_STATIONS.some((s) => s.codigo === 'SINAICA-SAC'));

    const { measurements, meteorology } = generateHistoricalSeries();
    assert.equal(meteorology.length, 7 * 4 * 6); // 168 observaciones
    assert.equal(measurements.length, 7 * 4 * 6 * 6); // 1008 mediciones
  });

  it('RF-05.7: Calcula correlación negativa viento-PM2.5 y positiva temperatura-O3 con resumen direccional', async () => {
    const pmRes = await fetch(
      `${baseUrl}/api/v1/analisis/meteorologia-contaminacion?contaminante=PM2.5`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(pmRes.status, 200);
    const pmJson = await pmRes.json();

    assert.equal(pmJson.contaminante, 'PM2.5');
    assert.equal(pmJson.totalPares, 168);
    assert.ok(pmJson.correlacionVelocidadViento.rPearson < -0.5);
    assert.ok(pmJson.resumenPorDireccionViento.length >= 4);
    assert.equal(pmJson.puntos.length, 168);

    const o3Res = await fetch(
      `${baseUrl}/api/v1/analisis/meteorologia-contaminacion?contaminante=O3`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(o3Res.status, 200);
    const o3Json = await o3Res.json();
    assert.ok(o3Json.correlacionTemperatura.rPearson > 0.7);
  });
});
