import PDFDocument from 'pdfkit';
import {
  Contaminante,
  MeasurementRecord,
  MeteorologyRecord,
  MonitoringRepository,
  StationRecord,
} from '../repositories/monitoring.repository';
import { FormatoReporte, ReportAuditRecord, ReportRepository } from '../repositories/report.repository';
import { renderSpatialMapPng, SpatialPointForPng } from '../utils/png-rasterizer';
import { AppError } from './auth.service';

export interface PollutantStationStats {
  estacionId: string;
  codigo: string;
  nombre: string;
  muestras: number;
  minimo: number;
  maximo: number;
  promedio: number;
  unidad: string;
}

export interface PollutantReportData {
  tipoReporte: 'por_contaminante' | 'zonas_criticas';
  contaminante: Contaminante;
  generadoEn: string;
  totalMuestras: number;
  estadisticasGlobales: {
    minimo: number;
    maximo: number;
    promedio: number;
    unidad: string;
  } | null;
  porEstacion: PollutantStationStats[];
  detalleReciente: Array<{
    estacionCodigo: string;
    valor: number;
    unidad: string;
    fechaHora: string;
    origen: string;
  }>;
}

export interface StationReportData {
  tipoReporte: 'por_estacion';
  generadoEn: string;
  estacion: StationRecord;
  resumenContaminantes: Array<{
    contaminante: Contaminante;
    muestras: number;
    minimo: number;
    maximo: number;
    promedio: number;
    ultimoValor: number;
    unidad: string;
  }>;
  meteorologiaReciente: Array<{
    fechaHora: string;
    temperaturaC: number;
    velocidadViento: number;
    unidadViento: string;
    direccionCardinal: string;
  }>;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildPdfBuffer(draw: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 45, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    draw(doc);
    doc.end();
  });
}

export class ReportService {
  constructor(
    private readonly monitoringRepo: MonitoringRepository,
    private readonly reportRepo: ReportRepository
  ) {}

  async listReportHistory(limit = 50): Promise<ReportAuditRecord[]> {
    return this.reportRepo.listReports(limit);
  }

  // --------------------------------------------------------------------------
  // RF-09.1: Reporte por contaminante (y zonas críticas)
  // --------------------------------------------------------------------------
  async buildPollutantReport(params: {
    contaminante: Contaminante;
    tipoReporte?: 'por_contaminante' | 'zonas_criticas';
    desde?: Date;
    hasta?: Date;
  }): Promise<PollutantReportData> {
    const [stations, measurements] = await Promise.all([
      this.monitoringRepo.listStations(),
      this.monitoringRepo.listMeasurements({
        contaminante: params.contaminante,
        desde: params.desde,
        hasta: params.hasta,
        limit: 2000,
      }),
    ]);

    const stationById = new Map(stations.map((s) => [s.id, s]));
    const grouped = new Map<string, MeasurementRecord[]>();

    for (const m of measurements) {
      const arr = grouped.get(m.estacionId) ?? [];
      arr.push(m);
      grouped.set(m.estacionId, arr);
    }

    const porEstacion: PollutantStationStats[] = [];
    for (const [estId, list] of grouped.entries()) {
      const st = stationById.get(estId);
      const vals = list.map((x) => x.valor);
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      porEstacion.push({
        estacionId: estId,
        codigo: st?.codigo ?? list[0].estacionCodigo ?? 'N/A',
        nombre: st?.nombre ?? list[0].estacionNombre ?? 'Estación',
        muestras: list.length,
        minimo: round2(min),
        maximo: round2(max),
        promedio: round2(avg),
        unidad: list[0].unidad,
      });
    }

    porEstacion.sort((a, b) => b.promedio - a.promedio);

    const allVals = measurements.map((m) => m.valor);
    const estadisticasGlobales =
      allVals.length > 0
        ? {
            minimo: round2(Math.min(...allVals)),
            maximo: round2(Math.max(...allVals)),
            promedio: round2(allVals.reduce((a, b) => a + b, 0) / allVals.length),
            unidad: measurements[0].unidad,
          }
        : null;

    return {
      tipoReporte: params.tipoReporte ?? 'por_contaminante',
      contaminante: params.contaminante,
      generadoEn: new Date().toISOString(),
      totalMuestras: measurements.length,
      estadisticasGlobales,
      porEstacion,
      detalleReciente: measurements.slice(0, 30).map((m) => ({
        estacionCodigo: m.estacionCodigo ?? stationById.get(m.estacionId)?.codigo ?? 'N/A',
        valor: m.valor,
        unidad: m.unidad,
        fechaHora: m.fechaHora.toISOString(),
        origen: m.origen,
      })),
    };
  }

  // --------------------------------------------------------------------------
  // RF-09.2: Reporte por estación de monitoreo
  // --------------------------------------------------------------------------
  async buildStationReport(params: {
    estacionId: string;
    desde?: Date;
    hasta?: Date;
  }): Promise<StationReportData> {
    const estacion = await this.monitoringRepo.findStationById(params.estacionId);
    if (!estacion) {
      throw new AppError(404, 'Estación no encontrada para generar reporte');
    }

    const [measurements, meteo] = await Promise.all([
      this.monitoringRepo.listMeasurements({
        estacionId: params.estacionId,
        desde: params.desde,
        hasta: params.hasta,
        limit: 2000,
      }),
      this.monitoringRepo.listMeteorology({
        estacionId: params.estacionId,
        desde: params.desde,
        hasta: params.hasta,
        limit: 50,
      }),
    ]);

    const byPollutant = new Map<Contaminante, MeasurementRecord[]>();
    for (const m of measurements) {
      const arr = byPollutant.get(m.contaminante) ?? [];
      arr.push(m);
      byPollutant.set(m.contaminante, arr);
    }

    const resumenContaminantes = Array.from(byPollutant.entries()).map(([contaminante, list]) => {
      const ordered = [...list].sort((a, b) => b.fechaHora.getTime() - a.fechaHora.getTime());
      const vals = ordered.map((x) => x.valor);
      return {
        contaminante,
        muestras: ordered.length,
        minimo: round2(Math.min(...vals)),
        maximo: round2(Math.max(...vals)),
        promedio: round2(vals.reduce((a, b) => a + b, 0) / vals.length),
        ultimoValor: ordered[0].valor,
        unidad: ordered[0].unidad,
      };
    });

    return {
      tipoReporte: 'por_estacion',
      generadoEn: new Date().toISOString(),
      estacion,
      resumenContaminantes,
      meteorologiaReciente: meteo.slice(0, 15).map((w: MeteorologyRecord) => ({
        fechaHora: w.fechaHora.toISOString(),
        temperaturaC: w.temperaturaC,
        velocidadViento: w.velocidadViento,
        unidadViento: w.unidadViento,
        direccionCardinal: w.direccionCardinal,
      })),
    };
  }

  async exportPollutantReport(params: {
    contaminante: Contaminante;
    tipoReporte?: 'por_contaminante' | 'zonas_criticas';
    formato: 'PDF' | 'CSV';
    desde?: Date;
    hasta?: Date;
    userId?: string | null;
  }): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    const data = await this.buildPollutantReport(params);

    await this.reportRepo.logReport({
      tipoReporte: data.tipoReporte,
      formato: params.formato,
      filtrosJson: {
        contaminante: params.contaminante,
        desde: params.desde?.toISOString() ?? null,
        hasta: params.hasta?.toISOString() ?? null,
      },
      generadoPor: params.userId,
    });

    const slug = `${data.tipoReporte}_${params.contaminante.replace('.', '')}`;

    if (params.formato === 'CSV') {
      const lines = [
        'Codigo,Estacion,Muestras,Minimo,Maximo,Promedio,Unidad',
        ...data.porEstacion.map(
          (r) =>
            `"${r.codigo}","${r.nombre}",${r.muestras},${r.minimo},${r.maximo},${r.promedio},${r.unidad}`
        ),
      ];
      const csv = '\uFEFF' + lines.join('\n');
      return {
        buffer: Buffer.from(csv, 'utf8'),
        mimeType: 'text/csv; charset=utf-8',
        filename: `${slug}.csv`,
      };
    }

    const pdfBuffer = await buildPdfBuffer((doc) => {
      doc.fontSize(17).fillColor('#0f172a').text('Plataforma de Monitoreo de Calidad del Aire');
      doc
        .fontSize(12)
        .fillColor('#1e40af')
        .text(
          data.tipoReporte === 'zonas_criticas'
            ? `Reporte de Zonas Críticas - ${data.contaminante}`
            : `Reporte de Concentraciones por Contaminante - ${data.contaminante}`
        );
      doc.fontSize(9).fillColor('#475569').text(`Generado: ${data.generadoEn}`);
      doc.moveDown();

      if (data.estadisticasGlobales) {
        const g = data.estadisticasGlobales;
        doc
          .fontSize(11)
          .fillColor('#0f172a')
          .text(
            `Resumen Global (${data.totalMuestras} mediciones): Mín ${g.minimo} ${g.unidad} | Máx ${g.maximo} ${g.unidad} | Promedio ${g.promedio} ${g.unidad}`
          );
      } else {
        doc.fontSize(11).text('No existen mediciones registradas para los filtros seleccionados.');
      }

      doc.moveDown().fontSize(12).fillColor('#0f172a').text('Concentración por Estación de Monitoreo');
      doc.moveDown(0.4);
      data.porEstacion.forEach((st, idx) => {
        doc
          .fontSize(10)
          .fillColor('#1e293b')
          .text(
            `${idx + 1}. [${st.codigo}] ${st.nombre} — Prom: ${st.promedio} ${st.unidad} (Mín: ${st.minimo}, Máx: ${st.maximo}, Muestras: ${st.muestras})`
          );
      });

      if (data.detalleReciente.length > 0) {
        doc.moveDown().fontSize(12).fillColor('#0f172a').text('Últimas Mediciones Registradas');
        doc.moveDown(0.4);
        data.detalleReciente.slice(0, 15).forEach((m) => {
          doc
            .fontSize(9)
            .fillColor('#334155')
            .text(`${m.fechaHora} | ${m.estacionCodigo} | ${m.valor} ${m.unidad} (${m.origen})`);
        });
      }
    });

    return {
      buffer: pdfBuffer,
      mimeType: 'application/pdf',
      filename: `${slug}.pdf`,
    };
  }

  async exportStationReport(params: {
    estacionId: string;
    formato: 'PDF' | 'CSV';
    desde?: Date;
    hasta?: Date;
    userId?: string | null;
  }): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    const data = await this.buildStationReport(params);

    await this.reportRepo.logReport({
      tipoReporte: 'por_estacion',
      formato: params.formato,
      filtrosJson: { estacionId: params.estacionId, codigo: data.estacion.codigo },
      generadoPor: params.userId,
    });

    const slug = `reporte_estacion_${data.estacion.codigo}`;

    if (params.formato === 'CSV') {
      const lines = [
        'Contaminante,Muestras,Minimo,Maximo,Promedio,UltimoValor,Unidad',
        ...data.resumenContaminantes.map(
          (c) =>
            `${c.contaminante},${c.muestras},${c.minimo},${c.maximo},${c.promedio},${c.ultimoValor},${c.unidad}`
        ),
      ];
      return {
        buffer: Buffer.from('\uFEFF' + lines.join('\n'), 'utf8'),
        mimeType: 'text/csv; charset=utf-8',
        filename: `${slug}.csv`,
      };
    }

    const pdfBuffer = await buildPdfBuffer((doc) => {
      doc.fontSize(17).fillColor('#0f172a').text(`Reporte de Estación: ${data.estacion.nombre}`);
      doc
        .fontSize(10)
        .fillColor('#475569')
        .text(
          `Código: ${data.estacion.codigo} | Ubicación: ${data.estacion.ubicacionTexto} | Coords: (${data.estacion.latitud}, ${data.estacion.longitud}) | Elevación: ${data.estacion.elevacionMsnm} m.s.n.m.`
        );
      doc.text(`Estado: ${data.estacion.activa ? 'Activa' : 'Inactiva'} | Generado: ${data.generadoEn}`);
      doc.moveDown();

      doc.fontSize(12).fillColor('#0f172a').text('Resumen por Contaminante');
      doc.moveDown(0.4);
      if (data.resumenContaminantes.length === 0) {
        doc.fontSize(10).text('Sin mediciones registradas.');
      } else {
        data.resumenContaminantes.forEach((c) => {
          doc
            .fontSize(10)
            .fillColor('#1e293b')
            .text(
              `• ${c.contaminante}: Prom ${c.promedio} ${c.unidad} | Mín ${c.minimo} | Máx ${c.maximo} | Último ${c.ultimoValor} (${c.muestras} muestras)`
            );
        });
      }

      doc.moveDown().fontSize(12).fillColor('#0f172a').text('Observaciones Meteorológicas Recientes');
      doc.moveDown(0.4);
      if (data.meteorologiaReciente.length === 0) {
        doc.fontSize(10).text('Sin observaciones meteorológicas registradas.');
      } else {
        data.meteorologiaReciente.forEach((w) => {
          doc
            .fontSize(9)
            .fillColor('#334155')
            .text(
              `${w.fechaHora} | Temp: ${w.temperaturaC} °C | Viento: ${w.velocidadViento} ${w.unidadViento} (${w.direccionCardinal})`
            );
        });
      }
    });

    return {
      buffer: pdfBuffer,
      mimeType: 'application/pdf',
      filename: `${slug}.pdf`,
    };
  }

  // --------------------------------------------------------------------------
  // RF-06.9: Exportar mapa de contaminación como PNG o PDF
  // --------------------------------------------------------------------------
  async exportMap(params: {
    contaminante: Contaminante;
    formato: Extract<FormatoReporte, 'PNG' | 'PDF'>;
    titulo?: string;
    imagenBase64?: string;
    celdasInterpoladas?: Array<{ latitud: number; longitud: number; valorEstimado: number }>;
    userId?: string | null;
  }): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    let pngBuffer: Buffer;

    if (params.imagenBase64) {
      const cleaned = params.imagenBase64.replace(/^data:image\/png;base64,/, '');
      pngBuffer = Buffer.from(cleaned, 'base64');
      if (pngBuffer.length < 8 || pngBuffer[0] !== 137 || pngBuffer[1] !== 80) {
        throw new AppError(400, 'La imagen enviada en imagenBase64 no es un PNG válido');
      }
    } else {
      const [stations, measurements] = await Promise.all([
        this.monitoringRepo.listStations({ activa: true }),
        this.monitoringRepo.listMeasurements({ contaminante: params.contaminante, limit: 500 }),
      ]);

      const latestByStation = new Map<string, MeasurementRecord>();
      for (const m of measurements) {
        const prev = latestByStation.get(m.estacionId);
        if (!prev || m.fechaHora > prev.fechaHora) {
          latestByStation.set(m.estacionId, m);
        }
      }

      const points: SpatialPointForPng[] = [];
      for (const c of params.celdasInterpoladas ?? []) {
        points.push({
          latitud: c.latitud,
          longitud: c.longitud,
          valor: c.valorEstimado,
          esEstimacion: true,
        });
      }
      for (const st of stations) {
        const m = latestByStation.get(st.id);
        if (m) {
          points.push({
            latitud: st.latitud,
            longitud: st.longitud,
            valor: m.valor,
            esEstimacion: false,
          });
        }
      }

      pngBuffer = renderSpatialMapPng(points, 640, 400);
    }

    await this.reportRepo.logReport({
      tipoReporte: 'mapa_exportado',
      formato: params.formato,
      filtrosJson: {
        contaminante: params.contaminante,
        conCapturaFrontend: Boolean(params.imagenBase64),
        celdasInterpoladas: params.celdasInterpoladas?.length ?? 0,
      },
      generadoPor: params.userId,
    });

    const slug = `mapa_${params.contaminante.replace('.', '')}`;
    if (params.formato === 'PNG') {
      return {
        buffer: pngBuffer,
        mimeType: 'image/png',
        filename: `${slug}.png`,
      };
    }

    const pdfBuffer = await buildPdfBuffer((doc) => {
      doc
        .fontSize(16)
        .fillColor('#0f172a')
        .text(params.titulo ?? `Mapa de Contaminación Atmosférica (${params.contaminante})`);
      doc.fontSize(9).fillColor('#475569').text(`Exportado: ${new Date().toISOString()}`);
      doc.moveDown(0.5);
      doc.image(pngBuffer, { fit: [500, 320], align: 'center' });
      doc.moveDown(1);
      doc
        .fontSize(9)
        .fillColor('#334155')
        .text(
          'Nota metodológica: Los puntos con borde oscuro corresponden a mediciones directas en estaciones de monitoreo; las áreas continuas corresponden a estimaciones mediante interpolación espacial (IDW / Kriging).'
        );
    });

    return {
      buffer: pdfBuffer,
      mimeType: 'application/pdf',
      filename: `${slug}.pdf`,
    };
  }
}
