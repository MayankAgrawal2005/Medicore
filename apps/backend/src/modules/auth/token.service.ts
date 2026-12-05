import { UserRole } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { createHash } from 'node:crypto';
import { getEnv } from '../../config/env';
import { UnauthorizedError } from '../../utils/errors';

const JWT_ISSUER = 'medicore-api';
const JWT_AUDIENCE = 'medicore-client';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  fid: string;
  type: 'refresh';
}

export function hashRefreshToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function signAccessToken(userId: string, role: UserRole): string {
  const env = getEnv();
  return jwt.sign(
    { sub: userId, role, type: 'access' } satisfies AccessTokenPayload,
    env.JWT_ACCESS_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE
    }
  );
}

export function signRefreshToken(
  userId: string,
  sessionId: string,
  familyId: string,
  expiresInSeconds: number
): string {
  const env = getEnv();
  return jwt.sign(
    { sub: userId, sid: sessionId, fid: familyId, type: 'refresh' } satisfies RefreshTokenPayload,
    env.JWT_REFRESH_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: expiresInSeconds,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE
    }
  );
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const env = getEnv();
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE
    }) as AccessTokenPayload;

    if (!decoded.sub || decoded.type !== 'access') {
      throw new UnauthorizedError('Invalid access token');
    }
    return decoded;
  } catch {
    throw new UnauthorizedError('Invalid or expired access token', 'INVALID_ACCESS_TOKEN');
  }
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const env = getEnv();
  try {
    const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET, {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE
    }) as RefreshTokenPayload;

    if (!decoded.sub || !decoded.sid || !decoded.fid || decoded.type !== 'refresh') {
      throw new UnauthorizedError('Invalid refresh token');
    }
    return decoded;
  } catch {
    throw new UnauthorizedError('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
  }
}
