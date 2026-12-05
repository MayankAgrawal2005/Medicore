import { Router } from 'express';
import { getPrisma } from '../../config/prisma';
import { ServiceUnavailableError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  sendSuccess(res, {
    status: 'ok',
    service: 'medicore-backend',
    timestamp: new Date().toISOString()
  });
});

healthRouter.get('/ready', async (_req, res, next) => {
  try {
    const prisma = getPrisma();
    await prisma.$queryRaw`SELECT 1`;
    sendSuccess(res, {
      status: 'ready',
      database: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch {
    next(new ServiceUnavailableError('Database connection unavailable'));
  }
});
