export type Contaminante = 'PM2.5' | 'PM10' | 'NO2' | 'SO2' | 'CO' | 'O3';
export type UnidadContaminante = 'ug/m3' | 'ppm';
export type OrigenMedicion = 'manual' | 'csv' | 'excel';
export type UnidadViento = 'm/s' | 'km/h';
export type DireccionCardinal = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SO' | 'O' | 'NO';

export interface StationRecord {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  ubicacionTexto: string;
  zonaId: string | null;
  latitud: number;
  longitud: number;
  elevacionMsnm: number;
  activa: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateStationData {
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  ubicacionTexto: string;
  zonaId?: string | null;
  latitud: number;
  longitud: number;
  elevacionMsnm: number;
  activa?: boolean;
}

export interface UpdateStationData {
  nombre?: string;
  descripcion?: string | null;
  ubicacionTexto?: string;
  zonaId?: string | null;
  latitud?: number;
  longitud?: number;
  elevacionMsnm?: number;
  activa?: boolean;
}

export interface MeasurementRecord {
  id: string;
  estacionId: string;
  estacionCodigo?: string;
  estacionNombre?: string;
  contaminante: Contaminante;
  valor: number;
  unidad: UnidadContaminante;
  fechaHora: Date;
  origen: OrigenMedicion;
  registradoPor: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateMeasurementData {
  estacionId: string;
  contaminante: Contaminante;
  valor: number;
  unidad: UnidadContaminante;
  fechaHora: Date;
  origen: OrigenMedicion;
  registradoPor?: string | null;
}

export interface UpdateMeasurementData {
  contaminante?: Contaminante;
  valor?: number;
  unidad?: UnidadContaminante;
  fechaHora?: Date;
}

export interface MeteorologyRecord {
  id: string;
  estacionId: string;
  estacionCodigo?: string;
  estacionNombre?: string;
  fechaHora: Date;
  temperaturaC: number;
  velocidadViento: number;
  unidadViento: UnidadViento;
  direccionGrados: number;
  direccionCardinal: DireccionCardinal;
  registradoPor: string | null;
  createdAt: Date;
}

export interface CreateMeteorologyData {
  estacionId: string;
  fechaHora: Date;
  temperaturaC: number;
  velocidadViento: number;
  unidadViento: UnidadViento;
  direccionGrados: number;
  direccionCardinal: DireccionCardinal;
  registradoPor?: string | null;
}

export interface ThresholdRecord {
  id: number;
  contaminante: Contaminante;
  nivel: string;
  valorMin: number;
  valorMax: number;
  unidad: UnidadContaminante;
  colorHex: string;
  rangoValidoMax: number;
}

export interface MeasurementFilters {
  estacionId?: string;
  contaminante?: Contaminante;
  desde?: Date;
  hasta?: Date;
  limit?: number;
}

export interface MeteorologyFilters {
  estacionId?: string;
  desde?: Date;
  hasta?: Date;
  limit?: number;
}

export interface MonitoringRepository {
  // Estaciones (RF-03)
  listStations(filters?: { activa?: boolean; zonaId?: string }): Promise<StationRecord[]>;
  findStationById(id: string): Promise<StationRecord | null>;
  findStationByCode(codigo: string): Promise<StationRecord | null>;
  createStation(data: CreateStationData): Promise<StationRecord>;
  updateStation(id: string, data: UpdateStationData): Promise<StationRecord | null>;

  // Contaminantes (RF-04)
  listMeasurements(filters?: MeasurementFilters): Promise<MeasurementRecord[]>;
  findMeasurementById(id: string): Promise<MeasurementRecord | null>;
  upsertMeasurement(data: CreateMeasurementData): Promise<MeasurementRecord>;
  updateMeasurement(id: string, data: UpdateMeasurementData): Promise<MeasurementRecord | null>;
  deleteMeasurement(id: string): Promise<boolean>;

  // Meteorología (RF-05)
  listMeteorology(filters?: MeteorologyFilters): Promise<MeteorologyRecord[]>;
  upsertMeteorology(data: CreateMeteorologyData): Promise<MeteorologyRecord>;

  // Umbrales y rangos configurables (RF-04.10 & RF-07.2)
  listThresholds(contaminante?: Contaminante): Promise<ThresholdRecord[]>;
  getMaxValidRange(contaminante: Contaminante): Promise<number>;
  updateThresholdRange(id: number, data: { valorMin?: number; valorMax?: number; rangoValidoMax?: number }): Promise<ThresholdRecord | null>;
}
