import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { appointmentsService } from './appointments.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

const joinSchema = z
  .object({
    patientId: z.string().uuid().optional(),
    providerId: z.string().uuid(),
    preferredStart: z.string().datetime(),
    preferredEnd: z.string().datetime(),
    notes: z.string().max(255).optional()
  })
  .strict();

const offerSchema = z
  .object({
    preferredStart: z.string().datetime().optional(),
    preferredEnd: z.string().datetime().optional(),
    offerExpiresAt: z.string().datetime().optional()
  })
  .strict();

const idParam = z.object({ id: z.string().uuid() });

export const waitlistRouter = Router();

waitlistRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, limit } = listQuery.parse(req.query);
    const result = await appointmentsService.listWaitlist(req.authUser!, page, limit);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

waitlistRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const input = joinSchema.parse(req.body);
    const entry = await appointmentsService.joinWaitlist(req.authUser!, input, req.requestId);
    sendSuccess(res, { waitlistEntry: entry }, 201);
  } catch (err) {
    next(err);
  }
});

waitlistRouter.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const entry = await appointmentsService.cancelWaitlist(req.authUser!, id, req.requestId);
    sendSuccess(res, { waitlistEntry: entry });
  } catch (err) {
    next(err);
  }
});

waitlistRouter.post('/:id/offer', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const input = offerSchema.parse(req.body ?? {});
    const entry = await appointmentsService.offerWaitlistSlot(req.authUser!, id, input, req.requestId);
    sendSuccess(res, { waitlistEntry: entry });
  } catch (err) {
    next(err);
  }
});

waitlistRouter.post('/:id/accept', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const result = await appointmentsService.acceptWaitlistOffer(req.authUser!, id, req.requestId);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});
