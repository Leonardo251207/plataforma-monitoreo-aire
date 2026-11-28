import { NextFunction, RequestHandler, Response, Router } from 'express';
import { z } from 'zod';
import { AppError } from '../services/auth.service';
import { CorrelationService } from '../services/correlation.service';

const pollutantEnum = z.enum(['PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3']);

function parseOptionalDate(raw: unknown, label: string): Date | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) {
    throw new AppError(400, `Fecha inválida en '${label}'`);
  }
  return d;
}

export function createAnalysisRouter(
  correlationService: CorrelationService,
  requireAuth: RequestHandler
): Router {
  const router = Router();

  // RF-05.7: Relacionar variables meteorológicas con concentraciones de contaminantes
  router.get(
    '/analisis/meteorologia-contaminacion',
    requireAuth,
    async (req, res: Response, next: NextFunction) => {
      try {
        const rawCont = req.query.contaminante ? String(req.query.contaminante) : 'PM2.5';
        const parsedCont = pollutantEnum.safeParse(rawCont);
        if (!parsedCont.success) {
          throw new AppError(400, `Contaminante inválido: ${rawCont}`);
        }

        const estacionId = req.query.estacionId ? String(req.query.estacionId) : undefined;
        const desde = parseOptionalDate(req.query.desde, 'desde');
        const hasta = parseOptionalDate(req.query.hasta, 'hasta');

        const reporte = await correlationService.analyzeMeteoPollutantRelation({
          contaminante: parsedCont.data,
          estacionId,
          desde,
          hasta,
        });

        res.status(200).json(reporte);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
