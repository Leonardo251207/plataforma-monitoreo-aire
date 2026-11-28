export type TipoReporte =
  | 'por_contaminante'
  | 'por_estacion'
  | 'zonas_criticas'
  | 'mapa_exportado';

export type FormatoReporte = 'PDF' | 'PNG' | 'CSV';

export interface ReportAuditRecord {
  id: string;
  tipoReporte: TipoReporte;
  formato: FormatoReporte;
  filtrosJson: Record<string, unknown>;
  generadoPor: string | null;
  createdAt: Date;
}

export interface ReportRepository {
  logReport(data: {
    tipoReporte: TipoReporte;
    formato: FormatoReporte;
    filtrosJson: Record<string, unknown>;
    generadoPor?: string | null;
  }): Promise<ReportAuditRecord>;
  listReports(limit?: number): Promise<ReportAuditRecord[]>;
}
