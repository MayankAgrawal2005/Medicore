import { ConsentScope } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { consentsService } from './consents.service';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

const createConsentSchema = z
  .object({
    granteeStaffId: z.string().uuid().nullable().optional(),
    scope: z.nativeEnum(ConsentScope),
    purpose: z.string().min(3).max(255),
    expiresAt: z.string().datetime().optional()
  })
  .strict();

const idParamSchema = z.object({
  id: z.string().uuid('Invalid consent ID')
});

export const consentsRouter = Router();

consentsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, limit } = listQuerySchema.parse(req.query);
    const result = await consentsService.listConsents(req.authUser!, page, limit);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

consentsRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const input = createConsentSchema.parse(req.body);
    const created = await consentsService.createConsent(req.authUser!, input, req.requestId);
    sendSuccess(res, { consent: created }, 201);
  } catch (err) {
    next(err);
  }
});

consentsRouter.post('/:id/revoke', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const revoked = await consentsService.revokeConsent(req.authUser!, id, req.requestId);
    sendSuccess(res, { consent: revoked });
  } catch (err) {
    next(err);
  }
});
