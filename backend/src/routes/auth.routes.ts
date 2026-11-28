import { NextFunction, RequestHandler, Response, Router } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError, AuthService } from '../services/auth.service';

const loginSchema = z.object({
  email: z.string().email('Correo inválido'),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
});

const selfPasswordSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(6, 'La nueva contraseña debe tener al menos 6 caracteres'),
});

export function createAuthRouter(authService: AuthService, requireAuth: RequestHandler): Router {
  const router = Router();

  router.post('/login', async (req, res: Response, next: NextFunction) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, parsed.error.issues[0]?.message ?? 'Datos de acceso inválidos');
      }
      const result = await authService.login(parsed.data.email, parsed.data.password);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.jti) {
      authService.logout(req.user.jti, req.user.exp);
    }
    res.status(200).json({ message: 'Sesión cerrada correctamente' });
  });

  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const profile = await authService.getProfile(req.user!.sub);
      res.status(200).json({ usuario: profile });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/me/password',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const parsed = selfPasswordSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(400, parsed.error.issues[0]?.message ?? 'Datos inválidos');
        }
        await authService.changePassword(
          req.user!.sub,
          parsed.data.newPassword,
          parsed.data.currentPassword
        );
        res.status(200).json({ message: 'Contraseña actualizada correctamente' });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
