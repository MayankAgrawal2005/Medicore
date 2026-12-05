import { AuditOutcome, UserRole } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { requireRoles } from '../authorization/rbac.middleware';
import { sendSuccess } from '../../utils/response';
import { auditService } from './audit.service';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  action: z.string().max(80).optional(),
  outcome: z.nativeEnum(AuditOutcome).optional(),
  resourceType: z.string().max(64).optional(),
  actorUserId: z.string().uuid().optional(),
  requestId: z.string().max(64).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional()
});

export const auditRouter = Router();

auditRouter.get(
  '/',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const parsed = querySchema.parse(req.query);
      const result = await auditService.listLogs(parsed);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);
