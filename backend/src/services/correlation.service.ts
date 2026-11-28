import {
  Contaminante,
  DireccionCardinal,
  MeasurementRecord,
  MeteorologyRecord,
  MonitoringRepository,
} from '../repositories/monitoring.repository';

export interface LinearModel {
  pendiente: number;
  intercepto: number;
  rPearson: number;
  rCuadrado: number;
  interpretacion: string;
}

export interface WindDirectionSummary {
  direccion: DireccionCardinal;
  muestras: number;
  promedioConcentracion: number;
  maximoConcentracion: number;
  velocidadVientoPromedioKmh: number;
}

export interface PairedMeteoPollutantPoint {
  estacionId: string;
  estacionCodigo?: string;
  estacionNombre?: string;
  fechaHora: string;
  contaminante: Contaminante;
  valorContaminante: number;
  unidadContaminante: string;
  temperaturaC: number;
  velocidadVientoKmh: number;
  direccionGrados: number;
  direccionCardinal: DireccionCardinal;
}

export interface CorrelationReport {
  contaminante: Contaminante;
  totalPares: number;
  correlacionTemperatura: LinearModel | null;
  correlacionVelocidadViento: LinearModel | null;
  resumenPorDireccionViento: WindDirectionSummary[];
  puntos: PairedMeteoPollutantPoint[];
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function interpretCorrelation(r: number, variable: string): string {
  const abs = Math.abs(r);
  const fuerza =
    abs >= 0.7 ? 'fuerte' : abs >= 0.4 ? 'moderada' : abs >= 0.2 ? 'débil' : 'despreciable';
  if (abs < 0.2) {
    return `Relación lineal ${fuerza} con ${variable} (r=${round4(r)})`;
  }
  const sentido = r > 0 ? 'positiva (aumentan juntas)' : 'negativa (a mayor variable, menor concentración)';
  return `Correlación ${fuerza} ${sentido} con ${variable} (r=${round4(r)})`;
}

export function computeLinearCorrelation(
  xs: number[],
  ys: number[],
  variableLabel: string
): LinearModel | null {
  const n = xs.length;
  if (n < 2 || ys.length !== n) return null;

  const meanX = xs.reduce((acc, v) => acc + v, 0) / n;
  const meanY = ys.reduce((acc, v) => acc + v, 0) / n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  if (sxx === 0 || syy === 0) {
    return {
      pendiente: 0,
      intercepto: round4(meanY),
      rPearson: 0,
      rCuadrado: 0,
      interpretacion: `Sin varianza suficiente en ${variableLabel} para calcular correlación`,
    };
  }

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  const r = sxy / Math.sqrt(sxx * syy);

  return {
    pendiente: round4(slope),
    intercepto: round4(intercept),
    rPearson: round4(r),
    rCuadrado: round4(r * r),
    interpretacion: interpretCorrelation(r, variableLabel),
  };
}

function toKmh(speed: number, unit: 'm/s' | 'km/h'): number {
  return unit === 'm/s' ? speed * 3.6 : speed;
}

export function pairMeasurementsWithMeteorology(
  measurements: MeasurementRecord[],
  meteorology: MeteorologyRecord[],
  maxTimeDiffMinutes = 60
): PairedMeteoPollutantPoint[] {
  const meteoByStation = new Map<string, MeteorologyRecord[]>();
  for (const m of meteorology) {
    const list = meteoByStation.get(m.estacionId) ?? [];
    list.push(m);
    meteoByStation.set(m.estacionId, list);
  }

  const maxDiffMs = maxTimeDiffMinutes * 60 * 1000;
  const paired: PairedMeteoPollutantPoint[] = [];

  for (const meas of measurements) {
    const candidates = meteoByStation.get(meas.estacionId);
    if (!candidates || candidates.length === 0) continue;

    let best: MeteorologyRecord | null = null;
    let bestDiff = Infinity;
    const measTime = meas.fechaHora.getTime();

    for (const c of candidates) {
      const diff = Math.abs(c.fechaHora.getTime() - measTime);
      if (diff <= maxDiffMs && diff < bestDiff) {
        best = c;
        bestDiff = diff;
      }
    }

    if (!best) continue;

    paired.push({
      estacionId: meas.estacionId,
      estacionCodigo: meas.estacionCodigo ?? best.estacionCodigo,
      estacionNombre: meas.estacionNombre ?? best.estacionNombre,
      fechaHora: meas.fechaHora.toISOString(),
      contaminante: meas.contaminante,
      valorContaminante: meas.valor,
      unidadContaminante: meas.unidad,
      temperaturaC: best.temperaturaC,
      velocidadVientoKmh: round4(toKmh(best.velocidadViento, best.unidadViento)),
      direccionGrados: best.direccionGrados,
      direccionCardinal: best.direccionCardinal,
    });
  }

  return paired;
}

export class CorrelationService {
  constructor(private readonly repo: MonitoringRepository) {}

  async analyzeMeteoPollutantRelation(filters: {
    contaminante: Contaminante;
    estacionId?: string;
    desde?: Date;
    hasta?: Date;
  }): Promise<CorrelationReport> {
    const [measurements, meteorology] = await Promise.all([
      this.repo.listMeasurements({
        contaminante: filters.contaminante,
        estacionId: filters.estacionId,
        desde: filters.desde,
        hasta: filters.hasta,
        limit: 2000,
      }),
      this.repo.listMeteorology({
        estacionId: filters.estacionId,
        desde: filters.desde,
        hasta: filters.hasta,
        limit: 2000,
      }),
    ]);

    const puntos = pairMeasurementsWithMeteorology(measurements, meteorology, 60);
    const temps = puntos.map((p) => p.temperaturaC);
    const winds = puntos.map((p) => p.velocidadVientoKmh);
    const values = puntos.map((p) => p.valorContaminante);

    const byDirection = new Map<
      DireccionCardinal,
      { sumVal: number; maxVal: number; sumWind: number; count: number }
    >();
    for (const p of puntos) {
      const current = byDirection.get(p.direccionCardinal) ?? {
        sumVal: 0,
        maxVal: -Infinity,
        sumWind: 0,
        count: 0,
      };
      current.sumVal += p.valorContaminante;
      current.maxVal = Math.max(current.maxVal, p.valorContaminante);
      current.sumWind += p.velocidadVientoKmh;
      current.count += 1;
      byDirection.set(p.direccionCardinal, current);
    }

    const resumenPorDireccionViento: WindDirectionSummary[] = Array.from(byDirection.entries())
      .map(([direccion, agg]) => ({
        direccion,
        muestras: agg.count,
        promedioConcentracion: round4(agg.sumVal / agg.count),
        maximoConcentracion: round4(agg.maxVal),
        velocidadVientoPromedioKmh: round4(agg.sumWind / agg.count),
      }))
      .sort((a, b) => b.promedioConcentracion - a.promedioConcentracion);

    return {
      contaminante: filters.contaminante,
      totalPares: puntos.length,
      correlacionTemperatura: computeLinearCorrelation(temps, values, 'temperatura (°C)'),
      correlacionVelocidadViento: computeLinearCorrelation(winds, values, 'velocidad del viento (km/h)'),
      resumenPorDireccionViento,
      puntos,
    };
  }
}
