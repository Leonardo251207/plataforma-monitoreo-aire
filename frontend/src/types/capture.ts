import type { Contaminante, UnidadContaminante } from './contracts';

export type DireccionCardinal = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SO' | 'O' | 'NO';
export type UnidadViento = 'm/s' | 'km/h';
export type OrigenMedicion = 'manual' | 'csv' | 'excel';

export interface MedicionRow {
  id: string; estacionId: string; estacionCodigo?: string; estacionNombre?: string;
  contaminante: Contaminante; valor: number; unidad: UnidadContaminante;
  fechaHora: string; origen: OrigenMedicion;
}
export interface MeteoRow {
  id: string; estacionId: string; estacionCodigo?: string; estacionNombre?: string;
  fechaHora: string; temperaturaC: number; velocidadViento: number; unidadViento: UnidadViento;
  direccionGrados: number; direccionCardinal: DireccionCardinal;
}
export interface ImportResult {
  totalFilas: number; importados: number; errores: { fila: number; motivo: string }[];
}
export interface MedicionInput {
  estacionId: string; contaminante: Contaminante; valor: number; unidad: UnidadContaminante; fechaHora: string;
}
export type MedicionPatch = Partial<Omit<MedicionInput, 'estacionId'>>;
export interface MeteoInput {
  estacionId: string; fechaHora: string; temperaturaC: number; velocidadViento: number; unidadViento: UnidadViento;
  direccionGrados?: number; direccionCardinal?: DireccionCardinal;
}
