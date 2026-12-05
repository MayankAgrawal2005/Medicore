import { UserRole } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { getPrisma } from '../config/prisma';
import { UnauthorizedError } from '../utils/errors';
import { verifyAccessToken } from '../modules/auth/token.service';

export interface AuthenticatedUser {
  userId: string;
  email: string;
  role: UserRole;
  patientId?: string;
  staffId?: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: AuthenticatedUser;
  }
}

export const ACCESS_COOKIE_NAME = 'medicore_access';
export const REFRESH_COOKIE_NAME = 'medicore_refresh';

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.header('authorization');
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME] as string | undefined;
    const token = bearerToken || cookieToken;

    if (!token) {
      throw new UnauthorizedError('Authentication required', 'AUTH_MISSING');
    }

    const decoded = verifyAccessToken(token);

    // Always verify live user state & role from PostgreSQL instead of trusting potentially stale JWT claims
    const prisma = getPrisma();
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        patient: { select: { id: true } },
        staff: { select: { id: true } }
      }
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedError('Session is no longer valid', 'AUTH_INVALID_USER');
    }

    req.authUser = {
      userId: user.id,
      email: user.email,
      role: user.role,
      patientId: user.patient?.id,
      staffId: user.staff?.id
    };

    next();
  } catch (err) {
    next(err);
  }
}
