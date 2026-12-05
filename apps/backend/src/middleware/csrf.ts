import { NextFunction, Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { getEnv } from '../config/env';
import { ForbiddenError } from '../utils/errors';

export const CSRF_COOKIE_NAME = 'medicore_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function issueCsrfCookie(res: Response): string {
  const env = getEnv();
  const token = randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false, // Double-submit cookie must be readable by frontend
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
  return token;
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method) || req.path.startsWith('/api/v1/integrations/webhooks/')) {
    next();
    return;
  }

  // Non-browser API clients using explicit Bearer Authorization without cookies are exempt from CSRF;
  // browser requests relying on cookies or sending an Origin header must pass CSRF validation.
  const hasCookies = Boolean(req.cookies && Object.keys(req.cookies).length > 0);
  const origin = req.header('origin');
  const authHeader = req.header('authorization');

  if (!hasCookies && !origin && authHeader?.startsWith('Bearer ')) {
    next();
    return;
  }

  // Allow initial login/register if no CSRF cookie has been issued yet ONLY when Origin matches allowlist,
  // or require double-submit CSRF token when cookie is present.
  const env = getEnv();
  if (origin && origin !== env.FRONTEND_URL) {
    next(new ForbiddenError('Invalid request origin', 'CSRF_ORIGIN_MISMATCH'));
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.header(CSRF_HEADER_NAME);

  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    next(new ForbiddenError('Invalid or missing CSRF token', 'CSRF_TOKEN_INVALID'));
    return;
  }

  next();
}
