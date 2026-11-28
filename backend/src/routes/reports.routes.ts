import { NextFunction, RequestHandler, Response, Router } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, authorizeRoles } from '../middleware/auth';
import { AppError } from '../services/auth.service';
import { ReportService } from '../services/report.service';

const pollutantEnum = z.enum(['PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3']);

const generateReportSchema = z.object({
  tipoReporte: z.enum(['por_contaminante', 'por_estacion', 'zonas_criticas']),
  formato: z.enum(['PDF', 'CSV', 'JSON']).default('PDF'),
  contaminante: pollutantEnum.optional(),
  estacionId: z.string().min(1).optional(),
  desde: z.string().optional(),
  hasta: z.string().optional(),
});

const exportMapSchema = z.object({
  contaminante: pollutantEnum,
  formato: z.enum(['PNG', 'PDF']).default('PNG'),
  titulo: z.string().optional(),
  imagenBase64: z.string().optional(),
  celdasInterpoladas: z
    .array(
      z.object({
        latitud: z.number().min(-90).max(90),
        longitud: z.number().min(-180).max(180),
        valorEstimado: z.number().min(0),
      })
    )
    .optional(),
});

function parseDate(raw?: string): Date | undefined {
  if (!raw) return undefined;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new AppError(400, `Fecha inválida: ${raw}`);
  }
  return d;
}

export function createReportsRouter(
  reportService: ReportService,
  requireAuth: RequestHandler
): Router {
  const router = Router();
  const canGenerate = authorizeRoles('Administrador', 'Analista', 'Tecnico');

  router.get('/reportes/historial', requireAuth, async (req, res: Response, next: NextFunction) => {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 50;
      const historial = await reportService.listReportHistory(limit);
      res.status(200).json({ historial });
    } catch (err) {
      next(err);
    }
  });

  // RF-09.1 & RF-09.2: Generación de reportes en PDF, CSV o JSON
  router.post(
    '/reportes/generar',
    requireAuth,
    canGenerate,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = generateReportSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(400, parsed.error.issues[0]?.message ?? 'Parámetros de reporte inválidos');
        }

        const { tipoReporte, formato, contaminante, estacionId } = parsed.data;
        const desde = parseDate(parsed.data.desde);
        const hasta = parseDate(parsed.data.hasta);

        if (tipoReporte === 'por_estacion') {
          if (!estacionId) {
            throw new AppError(400, 'estacionId es obligatorio para reportes por estación');
          }
          if (formato === 'JSON') {
            const reporte = await reportService.buildStationReport({ estacionId, desde, hasta });
            res.status(200).json({ reporte });
            return;
          }
          const out = await reportService.exportStationReport({
            estacionId,
            formato,
            desde,
            hasta,
            userId: req.user?.sub,
          });
          res.setHeader('Content-Type', out.mimeType);
          res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
          res.status(200).send(out.buffer);
          return;
        }

        const cont = contaminante ?? 'PM2.5';
        if (formato === 'JSON') {
          const reporte = await reportService.buildPollutantReport({
            contaminante: cont,
            tipoReporte,
            desde,
            hasta,
          });
          res.status(200).json({ reporte });
          return;
        }

        const out = await reportService.exportPollutantReport({
          contaminante: cont,
          tipoReporte,
          formato,
          desde,
          hasta,
          userId: req.user?.sub,
        });
        res.setHeader('Content-Type', out.mimeType);
        res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
        res.status(200).send(out.buffer);
      } catch (err) {
        next(err);
      }
    }
  );

  // RF-06.9: Exportar mapa de contaminación como imagen PNG o documento PDF
  router.post(
    '/reportes/exportar-mapa',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = exportMapSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(400, parsed.error.issues[0]?.message ?? 'Parámetros inválidos');
        }
        const out = await reportService.exportMap({
          ...parsed.data,
          userId: req.user?.sub,
        });
        res.setHeader('Content-Type', out.mimeType);
        res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
        res.status(200).send(out.buffer);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
