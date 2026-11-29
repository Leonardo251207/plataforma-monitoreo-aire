/**
 * Tipos compartidos entre Backend (Leonardo) y Frontend (Santos)
 * Proyecto: Plataforma Web de Monitoreo de Contaminación del Aire
 */

export type RolUsuario = 'Administrador' | 'Tecnico' | 'Analista' | 'Consulta';

export type Contaminante = 'PM2.5' | 'PM10' | 'NO2' | 'SO2' | 'CO' | 'O3';

export type UnidadContaminante = 'ug/m3' | 'ppm';

export type MetodoInterpolacion = 'IDW' | 'KRIGING';

export type NivelRiesgo =
  | 'Bueno'
  | 'Moderado'
  | 'Danino_Sensibles'
  | 'Danino'
  | 'Muy_Danino'
  | 'Peligroso';

export interface Usuario {
  id: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  activo: boolean;
}

export interface EstacionMonitoreo {
  id: string;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  ubicacionTexto: string;
  zonaId?: string | null;
  latitud: number;
  longitud: number;
  elevacionMsnm: number;
  activa: boolean;
}

export interface MedicionContaminante {
  id: string;
  estacionId: string;
  contaminante: Contaminante;
  valor: number;
  unidad: UnidadContaminante;
  fechaHora: string;
  origen: 'manual' | 'csv' | 'excel';
  esEstimacion: false; // Medición directa de sensor
}

export interface VariableMeteorologica {
  id: string;
  estacionId: string;
  fechaHora: string;
  temperaturaC: number;
  velocidadViento: number;
  unidadViento: 'm/s' | 'km/h';
  direccionGrados: number;
  direccionCardinal: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SO' | 'O' | 'NO';
}

export interface CeldaInterpolada {
  latitud: number;
  longitud: number;
  elevacionMsnm?: number;
  valorEstimado: number;
  varianzaError?: number; // Proporcionada por Kriging
  esEstimacion: true;     // Distinción obligatoria del PDF frente a mediciones reales
}

export interface ResultadoInterpolacion {
  contaminante: Contaminante;
  metodo: MetodoInterpolacion;
  fechaHora: string;
  esEstimacion: true;
  estadisticas: {
    minimo: number;
    maximo: number;
    promedio: number;
    puntoMaximo: { latitud: number; longitud: number; valor: number };
  };
  celdas: CeldaInterpolada[];
}
