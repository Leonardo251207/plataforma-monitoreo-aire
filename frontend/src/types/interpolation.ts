import type { Contaminante, MetodoInterpolacion } from './contracts';

export interface PuntoEstacion {
  estacionId: string; codigo?: string; latitud: number; longitud: number; elevacionMsnm: number; valorReal: number;
}
export interface InterpolacionRequest {
  zonaId?: string; contaminante: Contaminante; metodo: MetodoInterpolacion; fechaHora: string;
  resolucionGrid: number; potenciaIdw: number; variograma: 'spherical' | 'exponential' | 'gaussian';
  estaciones: PuntoEstacion[];
}
export interface Celda {
  latitud: number; longitud: number; elevacionMsnm?: number | null; valorEstimado: number; varianzaError?: number | null; esEstimacion: boolean;
}
export interface InterpolacionResponse {
  contaminante: Contaminante; metodo: MetodoInterpolacion; fechaHora: string; esEstimacion: boolean;
  estadisticas: { minimo: number; maximo: number; promedio: number; puntoMaximo: { latitud: number; longitud: number; valor: number } };
  celdas: Celda[];
}
