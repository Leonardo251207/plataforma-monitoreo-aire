import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { createAuthMiddleware, TokenBlacklist } from './middleware/auth';
import { MonitoringRepository } from './repositories/monitoring.repository';
import { PrismaMonitoringRepository } from './repositories/prisma-monitoring.repository';
import { PrismaReportRepository } from './repositories/prisma-report.repository';
import { PrismaUserRepository } from './repositories/prisma-user.repository';
import { ReportRepository } from './repositories/report.repository';
import { UserRepository } from './repositories/user.repository';
import { createAuthRouter } from './routes/auth.routes';
import { createAnalysisRouter } from './routes/analysis.routes';
import { createMonitoringRouter } from './routes/monitoring.routes';
import { createReportsRouter } from './routes/reports.routes';
import { createUsersRouter } from './routes/users.routes';
import { AppError, AuthService } from './services/auth.service';
import { CorrelationService } from './services/correlation.service';
import { ImportService } from './services/import.service';
import { MonitoringService } from './services/monitoring.service';
import { ReportService } from './services/report.service';

export interface AppDependencies {
  userRepo?: UserRepository;
  monitoringRepo?: MonitoringRepository;
  reportRepo?: ReportRepository;
  blacklist?: TokenBlacklist;
  jwtSecret?: string;
  jwtExpiresIn?: string;
  corsOrigin?: string;
}

export function createApp(deps: AppDependencies = {}) {
  const app = express();
  const userRepo = deps.userRepo ?? new PrismaUserRepository();
  const monitoringRepo = deps.monitoringRepo ?? new PrismaMonitoringRepository();
  const reportRepo = deps.reportRepo ?? new PrismaReportRepository();
  const blacklist = deps.blacklist ?? new TokenBlacklist();
  const jwtSecret = deps.jwtSecret ?? env.jwtSecret;
  const jwtExpiresIn = deps.jwtExpiresIn ?? env.jwtExpiresIn;

  const authService = new AuthService(userRepo, blacklist, jwtSecret, jwtExpiresIn);
  const monitoringService = new MonitoringService(monitoringRepo);
  const importService = new ImportService(monitoringService);
  const correlationService = new CorrelationService(monitoringRepo);
  const reportService = new ReportService(monitoringRepo, reportRepo);
  const requireAuth = createAuthMiddleware(jwtSecret, blacklist, userRepo);

  const rawCors = (deps.corsOrigin ?? env.corsOrigin).trim() || 'http://localhost:5173';
  const corsOrigins =
    rawCors === '*'
      ? true
      : rawCors
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean);

  app.use(
    cors({
      origin: corsOrigins,
      credentials: rawCors !== '*',
    })
  );
  app.use(express.json({ limit: '5mb' }));

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', service: 'monitoreo-aire-backend' });
  });

  const openApiCandidates = [
    path.resolve(__dirname, '../contracts/openapi.json'),
    path.resolve(__dirname, '../../contracts/openapi.json'),
  ];
  const openApiPath = openApiCandidates.find((p) => fs.existsSync(p));
  if (openApiPath) {
    const openApiDoc = JSON.parse(fs.readFileSync(openApiPath, 'utf-8'));
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDoc));
  }

  app.use('/api/v1/auth', createAuthRouter(authService, requireAuth));
  app.use('/api/v1', createUsersRouter(authService, requireAuth));
  app.use('/api/v1', createMonitoringRouter(monitoringService, importService, requireAuth));
  app.use('/api/v1', createAnalysisRouter(correlationService, requireAuth));
  app.use('/api/v1', createReportsRouter(reportService, requireAuth));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[Backend Error]', err);
    res.status(500).json({ error: 'Error interno del servidor' });
  });

  return app;
}
