import { Router } from 'express';
import { z } from 'zod';
import { getPrisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/authenticate';
import { ForbiddenError, NotFoundError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

const idParam = z.object({ id: z.string().uuid() });

export const notificationsRouter = Router();

notificationsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const prisma = getPrisma();
    const { page, limit } = listQuery.parse(req.query);
    const skip = (page - 1) * limit;
    const where = { userId: req.authUser!.userId };

    const [items, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { ...where, readAt: null } })
    ]);

    sendSuccess(res, {
      items,
      unreadCount,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/:id/read', requireAuth, async (req, res, next) => {
  try {
    const prisma = getPrisma();
    const { id } = idParam.parse(req.params);
    const existing = await prisma.notification.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Notification not found');
    if (existing.userId !== req.authUser!.userId) {
      throw new ForbiddenError('Cannot modify another user notification');
    }

    const updated = await prisma.notification.update({
      where: { id },
      data: { readAt: existing.readAt ?? new Date() }
    });
    sendSuccess(res, { notification: updated });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/read-all', requireAuth, async (req, res, next) => {
  try {
    const prisma = getPrisma();
    const result = await prisma.notification.updateMany({
      where: { userId: req.authUser!.userId, readAt: null },
      data: { readAt: new Date() }
    });
    sendSuccess(res, { updatedCount: result.count });
  } catch (err) {
    next(err);
  }
});
