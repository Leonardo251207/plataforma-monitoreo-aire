import { NextFunction, RequestHandler, Response, Router } from 'express';
import { z } from 'zod';
import { authorizeRoles } from '../middleware/auth';
import { AppError, AuthService } from '../services/auth.service';

const rolEnum = z.enum(['Administrador', 'Tecnico', 'Analista', 'Consulta']);

const createUserSchema = z.object({
  nombre: z.string().min(2, 'Nombre requerido'),
  email: z.string().email('Correo inválido'),
  password: z.string().min(6, 'Contraseña mínima de 6 caracteres'),
  rol: rolEnum,
  activo: z.boolean().optional(),
});

const updateUserSchema = z.object({
  nombre: z.string().min(2).optional(),
  email: z.string().email().optional(),
  rol: rolEnum.optional(),
  activo: z.boolean().optional(),
});

const adminPasswordSchema = z.object({
  newPassword: z.string().min(6, 'Contraseña mínima de 6 caracteres'),
});

export function createUsersRouter(authService: AuthService, requireAuth: RequestHandler): Router {
  const router = Router();
  const onlyAdmin = authorizeRoles('Administrador');

  router.get('/roles', requireAuth, async (_req, res: Response, next: NextFunction) => {
    try {
      const roles = await authService.listRoles();
      res.status(200).json({ roles });
    } catch (err) {
      next(err);
    }
  });

  router.get('/usuarios', requireAuth, onlyAdmin, async (_req, res: Response, next: NextFunction) => {
    try {
      const usuarios = await authService.listUsers();
      res.status(200).json({ usuarios });
    } catch (err) {
      next(err);
    }
  });

  router.post('/usuarios', requireAuth, onlyAdmin, async (req, res: Response, next: NextFunction) => {
    try {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, parsed.error.issues[0]?.message ?? 'Datos de usuario inválidos');
      }
      const usuario = await authService.createUser(parsed.data);
      res.status(201).json({ usuario });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/usuarios/:id', requireAuth, onlyAdmin, async (req, res: Response, next: NextFunction) => {
    try {
      const parsed = updateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, parsed.error.issues[0]?.message ?? 'Datos de actualización inválidos');
      }
      const usuario = await authService.updateUser(String(req.params.id), parsed.data);
      res.status(200).json({ usuario });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/usuarios/:id/password',
    requireAuth,
    onlyAdmin,
    async (req, res: Response, next: NextFunction) => {
      try {
        const parsed = adminPasswordSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(400, parsed.error.issues[0]?.message ?? 'Contraseña inválida');
        }
        await authService.changePassword(String(req.params.id), parsed.data.newPassword);
        res.status(200).json({ message: 'Contraseña del usuario actualizada' });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
