import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { RolNombre, UserRepository } from '../repositories/user.repository';

export interface AuthPayload {
  sub: string;
  email: string;
  rol: RolNombre;
  jti: string;
  exp?: number;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthPayload;
  rawToken?: string;
}

/**
 * Almacena tokens invalidados al cerrar sesión (RF-10.1) hasta su expiración natural.
 */
export class TokenBlacklist {
  private readonly revoked = new Map<string, number>();

  revoke(jti: string, expUnixSeconds?: number): void {
    const expiresAtMs = expUnixSeconds ? expUnixSeconds * 1000 : Date.now() + 8 * 3600 * 1000;
    this.revoked.set(jti, expiresAtMs);
    this.prune();
  }

  isRevoked(jti: string): boolean {
    const exp = this.revoked.get(jti);
    if (!exp) return false;
    if (Date.now() > exp) {
      this.revoked.delete(jti);
      return false;
    }
    return true;
  }

  private prune(): void {
    const now = Date.now();
    for (const [jti, exp] of this.revoked.entries()) {
      if (now > exp) this.revoked.delete(jti);
    }
  }
}

export function createAuthMiddleware(
  jwtSecret: string,
  blacklist: TokenBlacklist,
  userRepo: UserRepository
) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token de autenticación requerido' });
      return;
    }

    const token = authHeader.slice(7).trim();
    try {
      const payload = jwt.verify(token, jwtSecret) as AuthPayload;
      if (!payload.jti || blacklist.isRevoked(payload.jti)) {
        res.status(401).json({ error: 'Sesión cerrada o token revocado' });
        return;
      }

      const user = await userRepo.findById(payload.sub);
      if (!user || !user.activo) {
        res.status(401).json({ error: 'Usuario inactivo o no encontrado' });
        return;
      }

      req.user = {
        sub: user.id,
        email: user.email,
        rol: user.rolNombre,
        jti: payload.jti,
        exp: payload.exp,
      };
      req.rawToken = token;
      next();
    } catch {
      res.status(401).json({ error: 'Token inválido o expirado' });
    }
  };
}

export function authorizeRoles(...rolesPermitidos: RolNombre[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'No autenticado' });
      return;
    }
    if (!rolesPermitidos.includes(req.user.rol)) {
      res.status(403).json({
        error: 'Permisos insuficientes para esta operación',
        rolActual: req.user.rol,
        rolesRequeridos: rolesPermitidos,
      });
      return;
    }
    next();
  };
}
