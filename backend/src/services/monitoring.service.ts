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
  StationRecord,
  ThresholdRecord,
  UnidadContaminante,
  UnidadViento,
  UpdateMeasurementData,
  UpdateStationData,
} from '../repositories/monitoring.repository';
import { AppError } from './auth.service';

const CARDINALS: DireccionCardinal[] = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const CARDINAL_TO_DEG: Record<DireccionCardinal, number> = {
  N: 0,
  NE: 45,
  E: 90,
  SE: 135,
  S: 180,
  SO: 225,
  O: 270,
  NO: 315,
};

export function degreesToCardinal(deg: number): DireccionCardinal {
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return CARDINALS[idx];
}

export function resolveWindDirection(
  grados?: number,
  cardinal?: DireccionCardinal
): { direccionGrados: number; direccionCardinal: DireccionCardinal } {
  if (grados !== undefined && cardinal !== undefined) {
    return { direccionGrados: grados, direccionCardinal: cardinal };
  }
  if (grados !== undefined) {
    return { direccionGrados: grados, direccionCardinal: degreesToCardinal(grados) };
  }
  if (cardinal !== undefined) {
    return { direccionGrados: CARDINAL_TO_DEG[cardinal], direccionCardinal: cardinal };
  }
  throw new AppError(400, 'Debe especificar dirección del viento en grados o punto cardinal');
}

export class MonitoringService {
  constructor(private readonly repo: MonitoringRepository) {}

  // --------------------------------------------------------------------------
  // RF-03: Estaciones de Monitoreo
  // --------------------------------------------------------------------------
  async listStations(filters?: { activa?: boolean; zonaId?: string }): Promise<StationRecord[]> {
    return this.repo.listStations(filters);
  }

  async createStation(input: CreateStationData): Promise<StationRecord> {
    const existing = await this.repo.findStationByCode(input.codigo);
    if (existing) {
      throw new AppError(409, `Ya existe una estación con código ${input.codigo.toUpperCase()}`);
    }
    return this.repo.createStation(input);
  }

  async updateStation(id: string, input: UpdateStationData): Promise<StationRecord> {
    const updated = await this.repo.updateStation(id, input);
    if (!updated) {
      throw new AppError(404, 'Estación no encontrada');
    }
    return updated;
  }

  async setStationActive(id: string, activa: boolean): Promise<StationRecord> {
    return this.updateStation(id, { activa });
  }

  async getStationHistory(
    id: string,
    filters?: { desde?: Date; hasta?: Date; limit?: number }
  ): Promise<{
    estacion: StationRecord;
    mediciones: MeasurementRecord[];
    meteorologia: MeteorologyRecord[];
  }> {
    const estacion = await this.repo.findStationById(id);
    if (!estacion) {
      throw new AppError(404, 'Estación no encontrada');
    }

    const [mediciones, meteorologia] = await Promise.all([
      this.repo.listMeasurements({ estacionId: id, ...filters }),
      this.repo.listMeteorology({ estacionId: id, ...filters }),
    ]);

    return { estacion, mediciones, meteorologia };
  }

  // --------------------------------------------------------------------------
  // RF-04: Concentraciones de Contaminantes Atmosféricos
  // --------------------------------------------------------------------------
  async listMeasurements(filters?: MeasurementFilters): Promise<MeasurementRecord[]> {
    return this.repo.listMeasurements(filters);
  }

  async recordMeasurement(input: CreateMeasurementData): Promise<MeasurementRecord> {
    const station = await this.repo.findStationById(input.estacionId);
    if (!station) {
      throw new AppError(404, 'Estación asociada no encontrada');
    }
    if (!station.activa) {
      throw new AppError(400, `La estación ${station.codigo} está desactivada`);
    }

    await this.validateMeasurementRange(input.contaminante, input.valor);
    return this.repo.upsertMeasurement(input);
  }

  async updateMeasurement(id: string, input: UpdateMeasurementData): Promise<MeasurementRecord> {
    const existing = await this.repo.findMeasurementById(id);
    if (!existing) {
      throw new AppError(404, 'Medición no encontrada');
    }

    const nextContaminante = input.contaminante ?? existing.contaminante;
    const nextValor = input.valor ?? existing.valor;
    await this.validateMeasurementRange(nextContaminante, nextValor);

    const updated = await this.repo.updateMeasurement(id, input);
    if (!updated) {
      throw new AppError(404, 'Medición no encontrada');
    }
    return updated;
  }

  async deleteMeasurement(id: string): Promise<void> {
    const deleted = await this.repo.deleteMeasurement(id);
    if (!deleted) {
      throw new AppError(404, 'Medición no encontrada');
    }
  }

  async validateMeasurementRange(contaminante: Contaminante, valor: number): Promise<void> {
    if (!Number.isFinite(valor) || valor < 0) {
      throw new AppError(400, `Valor numérico inválido para ${contaminante}: ${valor}`);
    }
    const maxAllowed = await this.repo.getMaxValidRange(contaminante);
    if (valor > maxAllowed) {
      throw new AppError(
        400,
        `Valor ${valor} fuera del rango configurable para ${contaminante} (0 - ${maxAllowed})`
      );
    }
  }

  // --------------------------------------------------------------------------
  // RF-05: Variables Meteorológicas
  // --------------------------------------------------------------------------
  async listMeteorology(filters?: MeteorologyFilters): Promise<MeteorologyRecord[]> {
    return this.repo.listMeteorology(filters);
  }

  async recordMeteorology(input: {
    estacionId: string;
    fechaHora: Date;
    temperaturaC: number;
    velocidadViento: number;
    unidadViento: UnidadViento;
    direccionGrados?: number;
    direccionCardinal?: DireccionCardinal;
    registradoPor?: string | null;
  }): Promise<MeteorologyRecord> {
    const station = await this.repo.findStationById(input.estacionId);
    if (!station) {
      throw new AppError(404, 'Estación asociada no encontrada');
    }
    if (!station.activa) {
      throw new AppError(400, `La estación ${station.codigo} está desactivada`);
    }

    const dir = resolveWindDirection(input.direccionGrados, input.direccionCardinal);

    const payload: CreateMeteorologyData = {
      estacionId: input.estacionId,
      fechaHora: input.fechaHora,
      temperaturaC: input.temperaturaC,
      velocidadViento: input.velocidadViento,
      unidadViento: input.unidadViento,
      direccionGrados: dir.direccionGrados,
      direccionCardinal: dir.direccionCardinal,
      registradoPor: input.registradoPor,
    };

    return this.repo.upsertMeteorology(payload);
  }

  // --------------------------------------------------------------------------
  // RF-04.10 & RF-07.2: Umbrales y Rangos Configurables
  // --------------------------------------------------------------------------
  async listThresholds(contaminante?: Contaminante): Promise<ThresholdRecord[]> {
    return this.repo.listThresholds(contaminante);
  }

  async updateThresholdRange(
    id: number,
    data: { valorMin?: number; valorMax?: number; rangoValidoMax?: number }
  ): Promise<ThresholdRecord> {
    const updated = await this.repo.updateThresholdRange(id, data);
    if (!updated) {
      throw new AppError(404, 'Umbral no encontrado');
    }
    return updated;
  }

  // Auxiliar para resolución de estación por ID o código en importaciones
  async resolveStationId(estacionId?: string, codigoEstacion?: string): Promise<string> {
    if (estacionId) {
      const s = await this.repo.findStationById(estacionId);
      if (!s) throw new AppError(404, `Estación no encontrada: ${estacionId}`);
      if (!s.activa) throw new AppError(400, `Estación ${s.codigo} desactivada`);
      return s.id;
    }
    if (codigoEstacion) {
      const s = await this.repo.findStationByCode(codigoEstacion);
      if (!s) throw new AppError(404, `Código de estación no encontrado: ${codigoEstacion}`);
      if (!s.activa) throw new AppError(400, `Estación ${s.codigo} desactivada`);
      return s.id;
    }
    throw new AppError(400, 'Falta estacionId o codigoEstacion');
  }
}

export function isValidPollutant(value: string): value is Contaminante {
  return ['PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3'].includes(value);
}

export function isValidUnit(value: string): value is UnidadContaminante {
  return value === 'ug/m3' || value === 'ppm';
}
