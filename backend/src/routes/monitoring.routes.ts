import { NextFunction, RequestHandler, Response, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AuthenticatedRequest, authorizeRoles } from '../middleware/auth';
import { Contaminante } from '../repositories/monitoring.repository';
import { AppError } from '../services/auth.service';
import { ImportService } from '../services/import.service';
import { MonitoringService } from '../services/monitoring.service';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
});

const pollutantEnum = z.enum(['PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3']);
const unitEnum = z.enum(['ug/m3', 'ppm']);
const windUnitEnum = z.enum(['m/s', 'km/h']);
const cardinalEnum = z.enum(['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']);

const createStationSchema = z.object({
  codigo: z.string().min(2).max(32),
  nombre: z.string().min(2).max(140),
  descripcion: z.string().nullable().optional(),
  ubicacionTexto: z.string().min(2).max(200),
  zonaId: z.string().uuid().nullable().optional(),
  latitud: z.number().min(-90).max(90),
  longitud: z.number().min(-180).max(180),
  elevacionMsnm: z.number().min(-500).max(9000),
  activa: z.boolean().optional(),
});

const updateStationSchema = createStationSchema.omit({ codigo: true }).partial();

const stationStateSchema = z.object({
  activa: z.boolean(),
});

const measurementSchema = z.object({
  estacionId: z.string().min(1),
  contaminante: pollutantEnum,
  valor: z.number().finite().min(0),
  unidad: unitEnum,
  fechaHora: z.string().datetime({ offset: true }).or(z.string().min(10)),
  origen: z.enum(['manual', 'csv', 'excel']).optional(),
});

const updateMeasurementSchema = z.object({
  contaminante: pollutantEnum.optional(),
  valor: z.number().finite().min(0).optional(),
  unidad: unitEnum.optional(),
  fechaHora: z.string().min(10).optional(),
});

const meteorologySchema = z
  .object({
    estacionId: z.string().min(1),
    fechaHora: z.string().min(10),
    temperaturaC: z.number().finite().min(-60).max(65),
    velocidadViento: z.number().finite().min(0).max(250),
    unidadViento: windUnitEnum.default('km/h'),
    direccionGrados: z.number().finite().min(0).lt(360).optional(),
    direccionCardinal: cardinalEnum.optional(),
  })
  .refine((d) => d.direccionGrados !== undefined || d.direccionCardinal !== undefined, {
    message: 'Debe indicar direccionGrados o direccionCardinal',
  });

const updateThresholdSchema = z.object({
  valorMin: z.number().min(0).optional(),
  valorMax: z.number().positive().optional(),
  rangoValidoMax: z.number().positive().optional(),
});

function parseOptionalDate(raw: unknown, label: string): Date | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) {
    throw new AppError(400, `Fecha inválida en parámetro '${label}'`);
  }
  return d;
}

export function createMonitoringRouter(
  monitoring: MonitoringService,
  importer: ImportService,
  requireAuth: RequestHandler
): Router {
  const router = Router();
  const onlyAdmin = authorizeRoles('Administrador');
  const adminOrTech = authorizeRoles('Administrador', 'Tecnico');

  // --------------------------------------------------------------------------
  // RF-03: Estaciones de Monitoreo
  // --------------------------------------------------------------------------
  router.get('/estaciones', requireAuth, async (req, res: Response, next: NextFunction) => {
    try {
      const activa =
        req.query.activa === 'true' ? true : req.query.activa === 'false' ? false : undefined;
      const zonaId = req.query.zonaId ? String(req.query.zonaId) : undefined;
      const estaciones = await monitoring.listStations({ activa, zonaId });
      res.status(200).json({ estaciones });
    } catch (err) {
      next(err);
    }
  });

  router.post('/estaciones', requireAuth, onlyAdmin, async (req, res: Response, next: NextFunction) => {
    try {
      const parsed = createStationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, parsed.error.issues[0]?.message ?? 'Datos de estación inválidos');
      }
      const estacion = await monitoring.createStation(parsed.data);
      res.status(201).json({ estacion });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/estaciones/:id', requireAuth, onlyAdmin, async (req, res: Response, next: NextFunction) => {
    try {
      const parsed = updateStationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, parsed.error.issues[0]?.message ?? 'Datos inválidos');
      }
      const estacion = await monitoring.updateStation(String(req.params.id), parsed.data);
      res.status(200).json({ estacion });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/estaciones/:id/estado',
    requireAuth,
    onlyAdmin,
    async (req, res: Response, next: NextFunction) => {
      try {
        const parsed = stationStateSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(400, 'El campo "activa" debe ser booleano');
        }
        const estacion = await monitoring.setStationActive(String(req.params.id), parsed.data.activa);
        res.status(200).json({ estacion });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/estaciones/:id/historial', requireAuth, async (req, res: Response, next: NextFunction) => {
    try {
      const desde = parseOptionalDate(req.query.desde, 'desde');
      const hasta = parseOptionalDate(req.query.hasta, 'hasta');
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const historial = await monitoring.getStationHistory(String(req.params.id), {
        desde,
        hasta,
        limit,
      });
      res.status(200).json(historial);
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // RF-04: Concentraciones de Contaminantes
  // --------------------------------------------------------------------------
  router.get('/mediciones', requireAuth, async (req, res: Response, next: NextFunction) => {
    try {
      const estacionId = req.query.estacionId ? String(req.query.estacionId) : undefined;
      const rawCont = req.query.contaminante ? String(req.query.contaminante) : undefined;
      let contaminante: Contaminante | undefined;
      if (rawCont) {
        const check = pollutantEnum.safeParse(rawCont);
        if (!check.success) throw new AppError(400, `Contaminante inválido: ${rawCont}`);
        contaminante = check.data;
      }
      const desde = parseOptionalDate(req.query.desde, 'desde');
      const hasta = parseOptionalDate(req.query.hasta, 'hasta');
      const limit = req.query.limit ? Number(req.query.limit) : undefined;

      const mediciones = await monitoring.listMeasurements({
        estacionId,
        contaminante,
        desde,
        hasta,
        limit,
      });
      res.status(200).json({ mediciones });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/mediciones',
    requireAuth,
    adminOrTech,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = measurementSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(400, parsed.error.issues[0]?.message ?? 'Datos de medición inválidos');
        }
        const fechaHora = new Date(parsed.data.fechaHora);
        if (Number.isNaN(fechaHora.getTime())) {
          throw new AppError(400, 'fechaHora inválida');
        }
        const medicion = await monitoring.recordMeasurement({
          estacionId: parsed.data.estacionId,
          contaminante: parsed.data.contaminante,
          valor: parsed.data.valor,
          unidad: parsed.data.unidad,
          fechaHora,
          origen: parsed.data.origen ?? 'manual',
          registradoPor: req.user?.sub ?? null,
        });
        res.status(201).json({ medicion });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/mediciones/:id',
    requireAuth,
    adminOrTech,
    async (req, res: Response, next: NextFunction) => {
      try {
        const parsed = updateMeasurementSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(400, parsed.error.issues[0]?.message ?? 'Datos de actualización inválidos');
        }
        const fechaHora = parsed.data.fechaHora ? parseOptionalDate(parsed.data.fechaHora, 'fechaHora') : undefined;
        const medicion = await monitoring.updateMeasurement(String(req.params.id), {
          ...(parsed.data.contaminante !== undefined ? { contaminante: parsed.data.contaminante } : {}),
          ...(parsed.data.valor !== undefined ? { valor: parsed.data.valor } : {}),
          ...(parsed.data.unidad !== undefined ? { unidad: parsed.data.unidad } : {}),
          ...(fechaHora !== undefined ? { fechaHora } : {}),
        });
        res.status(200).json({ medicion });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/mediciones/:id',
    requireAuth,
    onlyAdmin,
    async (req, res: Response, next: NextFunction) => {
      try {
        await monitoring.deleteMeasurement(String(req.params.id));
        res.status(200).json({ message: 'Medición eliminada' });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/mediciones/importar',
    requireAuth,
    adminOrTech,
    upload.single('archivo'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          throw new AppError(400, 'Debe adjuntar un archivo CSV o Excel (.xlsx) en el campo "archivo"');
        }
        const resultado = await importer.importMeasurements(
          req.file.originalname,
          req.file.buffer,
          req.user!.sub
        );
        res.status(201).json(resultado);
      } catch (err) {
        next(err);
      }
    }
  );

  // --------------------------------------------------------------------------
  // RF-05: Variables Meteorológicas
  // --------------------------------------------------------------------------
  router.get('/meteorologia', requireAuth, async (req, res: Response, next: NextFunction) => {
    try {
      const estacionId = req.query.estacionId ? String(req.query.estacionId) : undefined;
      const desde = parseOptionalDate(req.query.desde, 'desde');
      const hasta = parseOptionalDate(req.query.hasta, 'hasta');
      const limit = req.query.limit ? Number(req.query.limit) : undefined;

      const meteorologia = await monitoring.listMeteorology({ estacionId, desde, hasta, limit });
      res.status(200).json({ meteorologia });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/meteorologia',
    requireAuth,
    adminOrTech,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = meteorologySchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(400, parsed.error.issues[0]?.message ?? 'Datos meteorológicos inválidos');
        }
        const fechaHora = new Date(parsed.data.fechaHora);
        if (Number.isNaN(fechaHora.getTime())) {
          throw new AppError(400, 'fechaHora inválida');
        }

        const registro = await monitoring.recordMeteorology({
          ...parsed.data,
          fechaHora,
          registradoPor: req.user?.sub ?? null,
        });
        res.status(201).json({ registro });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/meteorologia/importar',
    requireAuth,
    adminOrTech,
    upload.single('archivo'),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          throw new AppError(400, 'Debe adjuntar un archivo CSV o Excel (.xlsx) en el campo "archivo"');
        }
        const resultado = await importer.importMeteorology(
          req.file.originalname,
          req.file.buffer,
          req.user!.sub
        );
        res.status(201).json(resultado);
      } catch (err) {
        next(err);
      }
    }
  );

  // --------------------------------------------------------------------------
  // RF-04.10 & RF-07.2: Umbrales y Rangos Configurables
  // --------------------------------------------------------------------------
  router.get('/umbrales', requireAuth, async (req, res: Response, next: NextFunction) => {
    try {
      const rawCont = req.query.contaminante ? String(req.query.contaminante) : undefined;
      let contaminante: Contaminante | undefined;
      if (rawCont) {
        const check = pollutantEnum.safeParse(rawCont);
        if (!check.success) throw new AppError(400, `Contaminante inválido: ${rawCont}`);
        contaminante = check.data;
      }
      const umbrales = await monitoring.listThresholds(contaminante);
      res.status(200).json({ umbrales });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/umbrales/:id', requireAuth, onlyAdmin, async (req, res: Response, next: NextFunction) => {
    try {
      const parsed = updateThresholdSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, parsed.error.issues[0]?.message ?? 'Datos de umbral inválidos');
      }
      const umbral = await monitoring.updateThresholdRange(Number(req.params.id), parsed.data);
      res.status(200).json({ umbral });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
