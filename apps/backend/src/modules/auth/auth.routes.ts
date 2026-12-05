import { Response, Router } from 'express';
import { z } from 'zod';
import { getEnv } from '../../config/env';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  requireAuth
} from '../../middleware/authenticate';
import { issueCsrfCookie } from '../../middleware/csrf';
import { authRateLimiter } from '../../middleware/rateLimiters';
import { UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { authService } from './auth.service';

const registerSchema = z
  .object({
    email: z.string().email().max(255),
    password: z.string().min(10).max(128),
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
    dateOfBirth: z.string().min(4).max(32),
    gender: z.string().min(1).max(32),
    phone: z.string().max(32).optional(),
    role: z.string().optional()
  })
  .strict();

const loginSchema = z
  .object({
    email: z.string().email().max(255),
    password: z.string().min(1).max(128)
  })
  .strict();

const activateStaffSchema = z
  .object({
    token: z.string().min(32).max(256),
    password: z.string().min(10).max(128)
  })
  .strict();

function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  const env = getEnv();
  const isProd = env.NODE_ENV === 'production';

  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: 15 * 60 * 1000
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

function clearAuthCookies(res: Response): void {
  const env = getEnv();
  const isProd = env.NODE_ENV === 'production';

  res.clearCookie(ACCESS_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/'
  });
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/api/v1/auth'
  });
}

export const authRouter = Router();

authRouter.get('/csrf', (_req, res) => {
  const token = issueCsrfCookie(res);
  sendSuccess(res, { csrfToken: token });
});

authRouter.post('/register', authRateLimiter, async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);
    const result = await authService.registerPatient(input, req.requestId);
    sendSuccess(res, result, 201);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const result = await authService.login(
      {
        ...input,
        ipAddress: req.ip,
        userAgent: req.header('user-agent')
      },
      req.requestId
    );
    setAuthCookies(res, result.accessToken, result.refreshToken);
    issueCsrfCookie(res);
    sendSuccess(res, {
      user: result.user,
      expiresAt: result.expiresAt
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', authRateLimiter, async (req, res, next) => {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token missing', 'REFRESH_TOKEN_MISSING');
    }
    const result = await authService.refresh(rawRefreshToken, req.requestId, {
      ipAddress: req.ip,
      userAgent: req.header('user-agent')
    });
    setAuthCookies(res, result.accessToken, result.refreshToken);
    issueCsrfCookie(res);
    sendSuccess(res, {
      user: result.user,
      expiresAt: result.expiresAt
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await authService.logout(rawRefreshToken, req.authUser?.userId, req.requestId);
    clearAuthCookies(res);
    sendSuccess(res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const me = await authService.getMe(req.authUser!.userId);
    sendSuccess(res, { user: me });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/activate-staff', authRateLimiter, async (req, res, next) => {
  try {
    const input = activateStaffSchema.parse(req.body);
    const result = await authService.activateStaffAccount(input.token, input.password, req.requestId);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});
