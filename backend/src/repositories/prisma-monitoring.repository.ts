import { prisma } from '../lib/prisma';
import {
  Contaminante,
  CreateMeasurementData,
  CreateMeteorologyData,
  CreateStationData,
  DireccionCardinal,
  MeasurementFilters,
  MeasurementRecord,
  MeteorologyFilters,
  MeteorologyRecord,
  MonitoringRepository,
  OrigenMedicion,
  StationRecord,
  ThresholdRecord,
  UnidadContaminante,
  UnidadViento,
  UpdateMeasurementData,
  UpdateStationData,
} from './monitoring.repository';

const DEFAULT_MAX_RANGE: Record<Contaminante, number> = {
  'PM2.5': 1000,
  PM10: 2000,
  NO2: 2000,
  SO2: 2000,
  CO: 100,
  O3: 1000,
};

export class PrismaMonitoringRepository implements MonitoringRepository {
  async listStations(filters?: { activa?: boolean; zonaId?: string }): Promise<StationRecord[]> {
    return prisma.estacionMonitoreo.findMany({
      where: {
        ...(filters?.activa !== undefined ? { activa: filters.activa } : {}),
        ...(filters?.zonaId ? { zonaId: filters.zonaId } : {}),
      },
      orderBy: { codigo: 'asc' },
    });
  }

  async findStationById(id: string): Promise<StationRecord | null> {
    return prisma.estacionMonitoreo.findUnique({ where: { id } });
  }

  async findStationByCode(codigo: string): Promise<StationRecord | null> {
    return prisma.estacionMonitoreo.findUnique({ where: { codigo: codigo.trim().toUpperCase() } });
  }

  async createStation(data: CreateStationData): Promise<StationRecord> {
    const rows = await prisma.$queryRaw<StationRecord[]>`
      INSERT INTO estaciones_monitoreo (
        codigo, nombre, descripcion, ubicacion_texto, zona_id, latitud, longitud, elevacion_msnm, activa
      ) VALUES (
        ${data.codigo.trim().toUpperCase()},
        ${data.nombre.trim()},
        ${data.descripcion ?? null},
        ${data.ubicacionTexto.trim()},
        ${data.zonaId ?? null}::uuid,
        ${data.latitud},
        ${data.longitud},
        ${data.elevacionMsnm},
        ${data.activa ?? true}
      )
      RETURNING
        id,
        codigo,
        nombre,
        descripcion,
        ubicacion_texto AS "ubicacionTexto",
        zona_id AS "zonaId",
        latitud,
        longitud,
        elevacion_msnm AS "elevacionMsnm",
        activa,
        created_at AS "createdAt",
        updated_at AS "updatedAt"
    `;
    return rows[0];
  }

  async updateStation(id: string, data: UpdateStationData): Promise<StationRecord | null> {
    const existing = await prisma.estacionMonitoreo.findUnique({ where: { id } });
    if (!existing) return null;

    return prisma.estacionMonitoreo.update({
      where: { id },
      data: {
        ...(data.nombre !== undefined ? { nombre: data.nombre.trim() } : {}),
        ...(data.descripcion !== undefined ? { descripcion: data.descripcion } : {}),
        ...(data.ubicacionTexto !== undefined ? { ubicacionTexto: data.ubicacionTexto.trim() } : {}),
        ...(data.zonaId !== undefined ? { zonaId: data.zonaId } : {}),
        ...(data.latitud !== undefined ? { latitud: data.latitud } : {}),
        ...(data.longitud !== undefined ? { longitud: data.longitud } : {}),
        ...(data.elevacionMsnm !== undefined ? { elevacionMsnm: data.elevacionMsnm } : {}),
        ...(data.activa !== undefined ? { activa: data.activa } : {}),
      },
    });
  }

  async listMeasurements(filters?: MeasurementFilters): Promise<MeasurementRecord[]> {
    const rows = await prisma.medicionContaminante.findMany({
      where: {
        ...(filters?.estacionId ? { estacionId: filters.estacionId } : {}),
        ...(filters?.contaminante ? { contaminante: filters.contaminante } : {}),
        ...(filters?.desde || filters?.hasta
          ? {
              fechaHora: {
                ...(filters.desde ? { gte: filters.desde } : {}),
                ...(filters.hasta ? { lte: filters.hasta } : {}),
              },
            }
          : {}),
      },
      include: { estacion: { select: { codigo: true, nombre: true } } },
      orderBy: { fechaHora: 'desc' },
      take: filters?.limit ?? 500,
    });

    return rows.map((r) => ({
      id: r.id,
      estacionId: r.estacionId,
      estacionCodigo: r.estacion.codigo,
      estacionNombre: r.estacion.nombre,
      contaminante: r.contaminante as Contaminante,
      valor: r.valor,
      unidad: r.unidad as UnidadContaminante,
      fechaHora: r.fechaHora,
      origen: r.origen as OrigenMedicion,
      registradoPor: r.registradoPor,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  async findMeasurementById(id: string): Promise<MeasurementRecord | null> {
    const r = await prisma.medicionContaminante.findUnique({
      where: { id },
      include: { estacion: { select: { codigo: true, nombre: true } } },
    });
    if (!r) return null;
    return {
      id: r.id,
      estacionId: r.estacionId,
      estacionCodigo: r.estacion.codigo,
      estacionNombre: r.estacion.nombre,
      contaminante: r.contaminante as Contaminante,
      valor: r.valor,
      unidad: r.unidad as UnidadContaminante,
      fechaHora: r.fechaHora,
      origen: r.origen as OrigenMedicion,
      registradoPor: r.registradoPor,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }

  async upsertMeasurement(data: CreateMeasurementData): Promise<MeasurementRecord> {
    const r = await prisma.medicionContaminante.upsert({
      where: {
        estacionId_contaminante_fechaHora: {
          estacionId: data.estacionId,
          contaminante: data.contaminante,
          fechaHora: data.fechaHora,
        },
      },
      update: {
        valor: data.valor,
        unidad: data.unidad,
        origen: data.origen,
        registradoPor: data.registradoPor ?? null,
      },
      create: {
        estacionId: data.estacionId,
        contaminante: data.contaminante,
        valor: data.valor,
        unidad: data.unidad,
        fechaHora: data.fechaHora,
        origen: data.origen,
        registradoPor: data.registradoPor ?? null,
      },
      include: { estacion: { select: { codigo: true, nombre: true } } },
    });

    return {
      id: r.id,
      estacionId: r.estacionId,
      estacionCodigo: r.estacion.codigo,
      estacionNombre: r.estacion.nombre,
      contaminante: r.contaminante as Contaminante,
      valor: r.valor,
      unidad: r.unidad as UnidadContaminante,
      fechaHora: r.fechaHora,
      origen: r.origen as OrigenMedicion,
      registradoPor: r.registradoPor,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }

  async updateMeasurement(id: string, data: UpdateMeasurementData): Promise<MeasurementRecord | null> {
    const existing = await prisma.medicionContaminante.findUnique({ where: { id } });
    if (!existing) return null;

    const r = await prisma.medicionContaminante.update({
      where: { id },
      data: {
        ...(data.contaminante !== undefined ? { contaminante: data.contaminante } : {}),
        ...(data.valor !== undefined ? { valor: data.valor } : {}),
        ...(data.unidad !== undefined ? { unidad: data.unidad } : {}),
        ...(data.fechaHora !== undefined ? { fechaHora: data.fechaHora } : {}),
      },
      include: { estacion: { select: { codigo: true, nombre: true } } },
    });

    return {
      id: r.id,
      estacionId: r.estacionId,
      estacionCodigo: r.estacion.codigo,
      estacionNombre: r.estacion.nombre,
      contaminante: r.contaminante as Contaminante,
      valor: r.valor,
      unidad: r.unidad as UnidadContaminante,
      fechaHora: r.fechaHora,
      origen: r.origen as OrigenMedicion,
      registradoPor: r.registradoPor,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }

  async deleteMeasurement(id: string): Promise<boolean> {
    const existing = await prisma.medicionContaminante.findUnique({ where: { id } });
    if (!existing) return false;
    await prisma.medicionContaminante.delete({ where: { id } });
    return true;
  }

  async listMeteorology(filters?: MeteorologyFilters): Promise<MeteorologyRecord[]> {
    const rows = await prisma.variableMeteorologica.findMany({
      where: {
        ...(filters?.estacionId ? { estacionId: filters.estacionId } : {}),
        ...(filters?.desde || filters?.hasta
          ? {
              fechaHora: {
                ...(filters.desde ? { gte: filters.desde } : {}),
                ...(filters.hasta ? { lte: filters.hasta } : {}),
              },
            }
          : {}),
      },
      include: { estacion: { select: { codigo: true, nombre: true } } },
      orderBy: { fechaHora: 'desc' },
      take: filters?.limit ?? 500,
    });

    return rows.map((r) => ({
      id: r.id,
      estacionId: r.estacionId,
      estacionCodigo: r.estacion.codigo,
      estacionNombre: r.estacion.nombre,
      fechaHora: r.fechaHora,
      temperaturaC: r.temperaturaC,
      velocidadViento: r.velocidadViento,
      unidadViento: r.unidadViento as UnidadViento,
      direccionGrados: r.direccionGrados,
      direccionCardinal: r.direccionCardinal as DireccionCardinal,
      registradoPor: r.registradoPor,
      createdAt: r.createdAt,
    }));
  }

  async upsertMeteorology(data: CreateMeteorologyData): Promise<MeteorologyRecord> {
    const r = await prisma.variableMeteorologica.upsert({
      where: {
        estacionId_fechaHora: {
          estacionId: data.estacionId,
          fechaHora: data.fechaHora,
        },
      },
      update: {
        temperaturaC: data.temperaturaC,
        velocidadViento: data.velocidadViento,
        unidadViento: data.unidadViento,
        direccionGrados: data.direccionGrados,
        direccionCardinal: data.direccionCardinal,
        registradoPor: data.registradoPor ?? null,
      },
      create: {
        estacionId: data.estacionId,
        fechaHora: data.fechaHora,
        temperaturaC: data.temperaturaC,
        velocidadViento: data.velocidadViento,
        unidadViento: data.unidadViento,
        direccionGrados: data.direccionGrados,
        direccionCardinal: data.direccionCardinal,
        registradoPor: data.registradoPor ?? null,
      },
      include: { estacion: { select: { codigo: true, nombre: true } } },
    });

    return {
      id: r.id,
      estacionId: r.estacionId,
      estacionCodigo: r.estacion.codigo,
      estacionNombre: r.estacion.nombre,
      fechaHora: r.fechaHora,
      temperaturaC: r.temperaturaC,
      velocidadViento: r.velocidadViento,
      unidadViento: r.unidadViento as UnidadViento,
      direccionGrados: r.direccionGrados,
      direccionCardinal: r.direccionCardinal as DireccionCardinal,
      registradoPor: r.registradoPor,
      createdAt: r.createdAt,
    };
  }

  async listThresholds(contaminante?: Contaminante): Promise<ThresholdRecord[]> {
    const rows = await prisma.umbralContaminacion.findMany({
      where: contaminante ? { contaminante } : undefined,
      orderBy: [{ contaminante: 'asc' }, { valorMin: 'asc' }],
    });
    return rows.map((r) => ({
      ...r,
      contaminante: r.contaminante as Contaminante,
      unidad: r.unidad as UnidadContaminante,
    }));
  }

  async getMaxValidRange(contaminante: Contaminante): Promise<number> {
    const row = await prisma.umbralContaminacion.findFirst({
      where: { contaminante },
      orderBy: { rangoValidoMax: 'desc' },
    });
    return row ? row.rangoValidoMax : DEFAULT_MAX_RANGE[contaminante];
  }

  async updateThresholdRange(
    id: number,
    data: { valorMin?: number; valorMax?: number; rangoValidoMax?: number }
  ): Promise<ThresholdRecord | null> {
    const existing = await prisma.umbralContaminacion.findUnique({ where: { id } });
    if (!existing) return null;

    const updated = await prisma.umbralContaminacion.update({
      where: { id },
      data,
    });
    return {
      ...updated,
      contaminante: updated.contaminante as Contaminante,
      unidad: updated.unidad as UnidadContaminante,
    };
  }
}
