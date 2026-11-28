import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import {
  FormatoReporte,
  ReportAuditRecord,
  ReportRepository,
  TipoReporte,
} from './report.repository';

export class PrismaReportRepository implements ReportRepository {
  async logReport(data: {
    tipoReporte: TipoReporte;
    formato: FormatoReporte;
    filtrosJson: Record<string, unknown>;
    generadoPor?: string | null;
  }): Promise<ReportAuditRecord> {
    const r = await prisma.reporteGenerado.create({
      data: {
        tipoReporte: data.tipoReporte,
        formato: data.formato,
        filtrosJson: data.filtrosJson as Prisma.InputJsonValue,
        generadoPor: data.generadoPor ?? null,
      },
    });
    return {
      id: r.id,
      tipoReporte: r.tipoReporte as TipoReporte,
      formato: r.formato as FormatoReporte,
      filtrosJson: (r.filtrosJson ?? {}) as Record<string, unknown>,
      generadoPor: r.generadoPor,
      createdAt: r.createdAt,
    };
  }

  async listReports(limit = 50): Promise<ReportAuditRecord[]> {
    const rows = await prisma.reporteGenerado.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((r) => ({
      id: r.id,
      tipoReporte: r.tipoReporte as TipoReporte,
      formato: r.formato as FormatoReporte,
      filtrosJson: (r.filtrosJson ?? {}) as Record<string, unknown>,
      generadoPor: r.generadoPor,
      createdAt: r.createdAt,
    }));
  }
}
