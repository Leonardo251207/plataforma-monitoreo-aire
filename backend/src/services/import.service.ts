import ExcelJS from 'exceljs';
import {
  Contaminante,
  DireccionCardinal,
  OrigenMedicion,
  UnidadViento,
} from '../repositories/monitoring.repository';
import { AppError } from './auth.service';
import { isValidPollutant, isValidUnit, MonitoringService } from './monitoring.service';

export interface ImportRowError {
  fila: number;
  motivo: string;
}

export interface ImportResult {
  totalFilas: number;
  importados: number;
  errores: ImportRowError[];
}

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]+/g, '_');
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvBuffer(buffer: Buffer): Record<string, string>[] {
  const raw = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new AppError(400, 'El archivo CSV debe incluir encabezados y al menos una fila de datos');
  }

  const firstLine = lines[0];
  const delimiter = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const headers = splitCsvLine(firstLine, delimiter).map(normalizeHeader);

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = splitCsvLine(lines[i], delimiter);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = values[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

export async function parseExcelBuffer(buffer: Buffer): Promise<Record<string, string>[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 2) {
    throw new AppError(400, 'El archivo Excel debe tener encabezados y al menos una fila de datos');
  }

  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headers[colNumber] = normalizeHeader(String(cell.text || cell.value || ''));
  });

  const rows: Record<string, string>[] = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const obj: Record<string, string> = {};
    let hasAnyValue = false;

    for (let c = 1; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      const val = row.getCell(c).value;
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        hasAnyValue = true;
      }
      if (val instanceof Date) {
        obj[key] = val.toISOString();
      } else if (typeof val === 'object' && val !== null && 'text' in val) {
        obj[key] = String((val as { text: unknown }).text ?? '').trim();
      } else {
        obj[key] = val !== null && val !== undefined ? String(val).trim() : '';
      }
    }

    if (hasAnyValue) rows.push(obj);
  }
  return rows;
}

export class ImportService {
  constructor(private readonly monitoring: MonitoringService) {}

  async parseTabularFile(
    filename: string,
    buffer: Buffer
  ): Promise<{ origen: OrigenMedicion; rows: Record<string, string>[] }> {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.csv')) {
      return { origen: 'csv', rows: parseCsvBuffer(buffer) };
    }
    if (lower.endsWith('.xlsx')) {
      return { origen: 'excel', rows: await parseExcelBuffer(buffer) };
    }
    throw new AppError(400, 'Formato no soportado. Usa archivos .csv o .xlsx');
  }

  async importMeasurements(
    filename: string,
    buffer: Buffer,
    userId: string
  ): Promise<ImportResult> {
    const { origen, rows } = await this.parseTabularFile(filename, buffer);
    const errores: ImportRowError[] = [];
    let importados = 0;

    for (let i = 0; i < rows.length; i++) {
      const fila = i + 2;
      const r = rows[i];
      try {
        const estacionId = await this.monitoring.resolveStationId(
          r.estacion_id || r.estacionid,
          r.codigo_estacion || r.codigo || r.estacion
        );
        const rawCont = (r.contaminante || '').toUpperCase();
        if (!isValidPollutant(rawCont)) {
          throw new Error(`Contaminante inválido: ${r.contaminante}`);
        }
        const valor = Number(r.valor);
        const unidad = r.unidad === 'µg/m³' ? 'ug/m3' : r.unidad;
        if (!isValidUnit(unidad)) {
          throw new Error(`Unidad inválida (use ug/m3 o ppm): ${r.unidad}`);
        }
        const fechaHora = new Date(r.fecha_hora || r.fechahora || r.fecha);
        if (Number.isNaN(fechaHora.getTime())) {
          throw new Error(`Fecha/hora inválida: ${r.fecha_hora || r.fecha}`);
        }

        await this.monitoring.recordMeasurement({
          estacionId,
          contaminante: rawCont as Contaminante,
          valor,
          unidad,
          fechaHora,
          origen,
          registradoPor: userId,
        });
        importados++;
      } catch (err) {
        errores.push({
          fila,
          motivo: err instanceof Error ? err.message : 'Error al procesar fila',
        });
      }
    }

    return { totalFilas: rows.length, importados, errores };
  }

  async importMeteorology(
    filename: string,
    buffer: Buffer,
    userId: string
  ): Promise<ImportResult> {
    const { rows } = await this.parseTabularFile(filename, buffer);
    const errores: ImportRowError[] = [];
    let importados = 0;

    for (let i = 0; i < rows.length; i++) {
      const fila = i + 2;
      const r = rows[i];
      try {
        const estacionId = await this.monitoring.resolveStationId(
          r.estacion_id || r.estacionid,
          r.codigo_estacion || r.codigo || r.estacion
        );
        const fechaHora = new Date(r.fecha_hora || r.fechahora || r.fecha);
        if (Number.isNaN(fechaHora.getTime())) {
          throw new Error(`Fecha/hora inválida: ${r.fecha_hora || r.fecha}`);
        }

        const temperaturaC = Number(r.temperatura_c ?? r.temperatura);
        const velocidadViento = Number(r.velocidad_viento ?? r.velocidad);
        if (!Number.isFinite(temperaturaC) || temperaturaC < -60 || temperaturaC > 65) {
          throw new Error(`Temperatura fuera de rango (-60 a 65 °C): ${r.temperatura_c}`);
        }
        if (!Number.isFinite(velocidadViento) || velocidadViento < 0 || velocidadViento > 250) {
          throw new Error(`Velocidad del viento inválida (0 a 250): ${r.velocidad_viento}`);
        }

        const unidadViento = (r.unidad_viento || 'km/h') as UnidadViento;
        if (unidadViento !== 'm/s' && unidadViento !== 'km/h') {
          throw new Error(`Unidad de viento inválida (m/s o km/h): ${r.unidad_viento}`);
        }

        const rawDeg = r.direccion_grados ?? r.grados;
        const direccionGrados = rawDeg !== undefined && rawDeg !== '' ? Number(rawDeg) : undefined;
        if (direccionGrados !== undefined && (!Number.isFinite(direccionGrados) || direccionGrados < 0 || direccionGrados >= 360)) {
          throw new Error(`Dirección en grados inválida (0 a <360): ${rawDeg}`);
        }

        const rawCard = (r.direccion_cardinal ?? r.cardinal ?? '').toUpperCase();
        const direccionCardinal = rawCard ? (rawCard as DireccionCardinal) : undefined;

        await this.monitoring.recordMeteorology({
          estacionId,
          fechaHora,
          temperaturaC,
          velocidadViento,
          unidadViento,
          direccionGrados,
          direccionCardinal,
          registradoPor: userId,
        });
        importados++;
      } catch (err) {
        errores.push({
          fila,
          motivo: err instanceof Error ? err.message : 'Error al procesar fila',
        });
      }
    }

    return { totalFilas: rows.length, importados, errores };
  }
}
