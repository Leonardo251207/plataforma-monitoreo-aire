import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import ExcelJS from 'exceljs';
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
  CreateUserData,
  RoleRecord,
  RolNombre,
  UpdateUserData,
  UserRecord,
  UserRepository,
} from '../src/repositories/user.repository';

class MemoryUserRepo implements UserRepository {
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
      activo: data.activo ?? true,
      ultimoAcceso: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.users.set(rec.id, rec);
    return rec;
  }
  async updateUser(id: string, data: UpdateUserData) {
    const u = this.users.get(id);
    if (!u) return null;
    Object.assign(u, data);
    return u;
  }
  async updatePassword(id: string, hash: string) {
    const u = this.users.get(id);
    if (u) u.passwordHash = hash;
  }
  async touchLastLogin() {}
}

class MemoryMonitoringRepo implements MonitoringRepository {
  private stations = new Map<string, StationRecord>();
  private measurements = new Map<string, MeasurementRecord>();
  private meteo = new Map<string, MeteorologyRecord>();
  private thresholds: ThresholdRecord[] = [
    { id: 1, contaminante: 'PM2.5', nivel: 'Bueno', valorMin: 0, valorMax: 12, unidad: 'ug/m3', colorHex: '#009966', rangoValidoMax: 1000 },
    { id: 2, contaminante: 'NO2', nivel: 'Bueno', valorMin: 0, valorMax: 40, unidad: 'ug/m3', colorHex: '#009966', rangoValidoMax: 2000 },
    { id: 3, contaminante: 'CO', nivel: 'Bueno', valorMin: 0, valorMax: 4.4, unidad: 'ppm', colorHex: '#009966', rangoValidoMax: 100 },
  ];

  async listStations(filters?: { activa?: boolean; zonaId?: string }) {
    return Array.from(this.stations.values()).filter((s) => {
      if (filters?.activa !== undefined && s.activa !== filters.activa) return false;
      if (filters?.zonaId && s.zonaId !== filters.zonaId) return false;
      return true;
    });
  }
  async findStationById(id: string) {
    return this.stations.get(id) ?? null;
  }
  async findStationByCode(codigo: string) {
    const norm = codigo.trim().toUpperCase();
    for (const s of this.stations.values()) if (s.codigo === norm) return s;
    return null;
  }
  async createStation(data: CreateStationData): Promise<StationRecord> {
    const rec: StationRecord = {
      id: crypto.randomUUID(),
      codigo: data.codigo.trim().toUpperCase(),
      nombre: data.nombre.trim(),
      descripcion: data.descripcion ?? null,
      ubicacionTexto: data.ubicacionTexto.trim(),
      zonaId: data.zonaId ?? null,
      latitud: data.latitud,
      longitud: data.longitud,
      elevacionMsnm: data.elevacionMsnm,
      activa: data.activa ?? true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.stations.set(rec.id, rec);
    return rec;
  }
  async updateStation(id: string, data: UpdateStationData) {
    const existing = this.stations.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...data, updatedAt: new Date() };
    this.stations.set(id, updated);
    return updated;
  }

  async listMeasurements(filters?: MeasurementFilters) {
    return Array.from(this.measurements.values()).filter((m) => {
      if (filters?.estacionId && m.estacionId !== filters.estacionId) return false;
      if (filters?.contaminante && m.contaminante !== filters.contaminante) return false;
      if (filters?.desde && m.fechaHora < filters.desde) return false;
      if (filters?.hasta && m.fechaHora > filters.hasta) return false;
      return true;
    });
  }
  async findMeasurementById(id: string) {
    return this.measurements.get(id) ?? null;
  }
  async upsertMeasurement(data: CreateMeasurementData): Promise<MeasurementRecord> {
    for (const m of this.measurements.values()) {
      if (
        m.estacionId === data.estacionId &&
        m.contaminante === data.contaminante &&
        m.fechaHora.getTime() === data.fechaHora.getTime()
      ) {
        m.valor = data.valor;
        m.unidad = data.unidad;
        m.origen = data.origen;
        m.updatedAt = new Date();
        return m;
      }
    }
    const station = this.stations.get(data.estacionId);
    const rec: MeasurementRecord = {
      id: crypto.randomUUID(),
      estacionId: data.estacionId,
      estacionCodigo: station?.codigo,
      estacionNombre: station?.nombre,
      contaminante: data.contaminante,
      valor: data.valor,
      unidad: data.unidad,
      fechaHora: data.fechaHora,
      origen: data.origen,
      registradoPor: data.registradoPor ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.measurements.set(rec.id, rec);
    return rec;
  }
  async updateMeasurement(id: string, data: UpdateMeasurementData) {
    const m = this.measurements.get(id);
    if (!m) return null;
    if (data.contaminante !== undefined) m.contaminante = data.contaminante;
    if (data.valor !== undefined) m.valor = data.valor;
    if (data.unidad !== undefined) m.unidad = data.unidad;
    if (data.fechaHora !== undefined) m.fechaHora = data.fechaHora;
    m.updatedAt = new Date();
    return m;
  }
  async deleteMeasurement(id: string) {
    return this.measurements.delete(id);
  }

  async listMeteorology(filters?: MeteorologyFilters) {
    return Array.from(this.meteo.values()).filter((r) => {
      if (filters?.estacionId && r.estacionId !== filters.estacionId) return false;
      if (filters?.desde && r.fechaHora < filters.desde) return false;
      if (filters?.hasta && r.fechaHora > filters.hasta) return false;
      return true;
    });
  }
  async upsertMeteorology(data: CreateMeteorologyData): Promise<MeteorologyRecord> {
    const station = this.stations.get(data.estacionId);
    const rec: MeteorologyRecord = {
      id: crypto.randomUUID(),
      estacionId: data.estacionId,
      estacionCodigo: station?.codigo,
      estacionNombre: station?.nombre,
      fechaHora: data.fechaHora,
      temperaturaC: data.temperaturaC,
      velocidadViento: data.velocidadViento,
      unidadViento: data.unidadViento,
      direccionGrados: data.direccionGrados,
      direccionCardinal: data.direccionCardinal,
      registradoPor: data.registradoPor ?? null,
      createdAt: new Date(),
    };
    this.meteo.set(rec.id, rec);
    return rec;
  }

  async listThresholds(contaminante?: Contaminante) {
    return contaminante
      ? this.thresholds.filter((t) => t.contaminante === contaminante)
      : this.thresholds;
  }
  async getMaxValidRange(contaminante: Contaminante) {
    const found = this.thresholds.find((t) => t.contaminante === contaminante);
    return found ? found.rangoValidoMax : 1000;
  }
  async updateThresholdRange(id: number, data: { valorMin?: number; valorMax?: number; rangoValidoMax?: number }) {
    const t = this.thresholds.find((x) => x.id === id);
    if (!t) return null;
    Object.assign(t, data);
    return t;
  }
}

describe('T06 - RF-03 Estaciones, RF-04 Contaminantes (Manual/CSV/Excel) y RF-05 Meteorología', () => {
  let server: http.Server;
  let baseUrl: string;
  let adminToken: string;
  let techToken: string;

  before(async () => {
    const userRepo = new MemoryUserRepo();
    await userRepo.addUser('Admin', 'admin@aire.local', 'Pass123!', 'Administrador');
    await userRepo.addUser('Tecnico', 'tech@aire.local', 'Pass123!', 'Tecnico');
    const monitoringRepo = new MemoryMonitoringRepo();

    const app = createApp({ userRepo, monitoringRepo, jwtSecret: 'secret_t06', jwtExpiresIn: '1h' });
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const loginAdmin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@aire.local', password: 'Pass123!' }),
    }).then((r) => r.json());
    adminToken = loginAdmin.token;

    const loginTech = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'tech@aire.local', password: 'Pass123!' }),
    }).then((r) => r.json());
    techToken = loginTech.token;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('RF-03 + RF-04 + RF-05: CRUD estaciones, mediciones manuales, rangos configurables, meteorología e historial', async () => {
    // Tecnico no puede crear estacion (403)
    const techStation = await fetch(`${baseUrl}/api/v1/estaciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${techToken}` },
      body: JSON.stringify({
        codigo: 'SAC-01',
        nombre: 'Santiago Acahualtepec',
        ubicacionTexto: 'Iztapalapa, CDMX',
        latitud: 19.345,
        longitud: -99.009,
        elevacionMsnm: 2240,
      }),
    });
    assert.equal(techStation.status, 403);

    // Admin crea estacion
    const createEst = await fetch(`${baseUrl}/api/v1/estaciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        codigo: 'SAC-01',
        nombre: 'Santiago Acahualtepec',
        descripcion: 'Estación de referencia urbana',
        ubicacionTexto: 'Iztapalapa, CDMX',
        latitud: 19.345,
        longitud: -99.009,
        elevacionMsnm: 2240,
      }),
    });
    assert.equal(createEst.status, 201);
    const estJson = await createEst.json();
    const estacionId = estJson.estacion.id as string;

    // Tecnico registra medicion manual PM2.5 valida
    const medRes = await fetch(`${baseUrl}/api/v1/mediciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${techToken}` },
      body: JSON.stringify({
        estacionId,
        contaminante: 'PM2.5',
        valor: 52.3,
        unidad: 'ug/m3',
        fechaHora: '2026-11-28T12:00:00Z',
      }),
    });
    assert.equal(medRes.status, 201);
    const medId = (await medRes.json()).medicion.id as string;

    // Rechaza valor fuera de rango configurable (CO max = 100)
    const badRange = await fetch(`${baseUrl}/api/v1/mediciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${techToken}` },
      body: JSON.stringify({
        estacionId,
        contaminante: 'CO',
        valor: 999,
        unidad: 'ppm',
        fechaHora: '2026-11-28T12:00:00Z',
      }),
    });
    assert.equal(badRange.status, 400);

    // Corrige medicion existente (RF-04.9)
    const editMed = await fetch(`${baseUrl}/api/v1/mediciones/${medId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${techToken}` },
      body: JSON.stringify({ valor: 54.1 }),
    });
    assert.equal(editMed.status, 200);
    assert.equal((await editMed.json()).medicion.valor, 54.1);

    // Registra meteorologia con grados -> resuelve cardinal automatico (RF-05)
    const meteoRes = await fetch(`${baseUrl}/api/v1/meteorologia`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${techToken}` },
      body: JSON.stringify({
        estacionId,
        fechaHora: '2026-11-28T12:00:00Z',
        temperaturaC: 21.5,
        velocidadViento: 14.2,
        unidadViento: 'km/h',
        direccionGrados: 225,
      }),
    });
    assert.equal(meteoRes.status, 201);
    const meteoJson = await meteoRes.json();
    assert.equal(meteoJson.registro.direccionCardinal, 'SO');

    // Consulta historial completo de estacion (RF-03.5)
    const hist = await fetch(`${baseUrl}/api/v1/estaciones/${estacionId}/historial`, {
      headers: { Authorization: `Bearer ${techToken}` },
    }).then((r) => r.json());
    assert.equal(hist.mediciones.length, 1);
    assert.equal(hist.meteorologia.length, 1);

    // Admin desactiva estacion (RF-03.6) y bloquea nuevas mediciones
    const toggle = await fetch(`${baseUrl}/api/v1/estaciones/${estacionId}/estado`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ activa: false }),
    });
    assert.equal(toggle.status, 200);

    const blockedMed = await fetch(`${baseUrl}/api/v1/mediciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${techToken}` },
      body: JSON.stringify({
        estacionId,
        contaminante: 'PM2.5',
        valor: 20,
        unidad: 'ug/m3',
        fechaHora: '2026-11-28T13:00:00Z',
      }),
    });
    assert.equal(blockedMed.status, 400);

    // Reactivar para las siguientes pruebas
    await fetch(`${baseUrl}/api/v1/estaciones/${estacionId}/estado`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ activa: true }),
    });
  });

  it('RF-04.8 y RF-05: Importación masiva de mediciones desde CSV y Excel (.xlsx) validando errores por fila', async () => {
    const csvContent = [
      'codigo_estacion,contaminante,valor,unidad,fecha_hora',
      'SAC-01,NO2,48.5,ug/m3,2026-11-28T14:00:00Z',
      'SAC-01,CO,250,ppm,2026-11-28T14:00:00Z', // fuera de rango (max 100)
    ].join('\n');

    const formCsv = new FormData();
    formCsv.append('archivo', new Blob([csvContent], { type: 'text/csv' }), 'mediciones.csv');

    const csvRes = await fetch(`${baseUrl}/api/v1/mediciones/importar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${techToken}` },
      body: formCsv,
    });
    assert.equal(csvRes.status, 201);
    const csvJson = await csvRes.json();
    assert.equal(csvJson.importados, 1);
    assert.equal(csvJson.errores.length, 1);
    assert.equal(csvJson.errores[0].fila, 3);

    // Ahora probar archivo Excel (.xlsx) real generado con ExcelJS
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Mediciones');
    ws.addRow(['codigo_estacion', 'contaminante', 'valor', 'unidad', 'fecha_hora']);
    ws.addRow(['SAC-01', 'PM2.5', 31.2, 'ug/m3', '2026-11-28T15:00:00Z']);
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());

    const formXlsx = new FormData();
    formXlsx.append(
      'archivo',
      new Blob([xlsxBuf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      'lote.xlsx'
    );

    const xlsxRes = await fetch(`${baseUrl}/api/v1/mediciones/importar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${techToken}` },
      body: formXlsx,
    });
    assert.equal(xlsxRes.status, 201);
    const xlsxJson = await xlsxRes.json();
    assert.deepEqual(xlsxJson.errores, []);
    assert.equal(xlsxJson.importados, 1);
  });
});
