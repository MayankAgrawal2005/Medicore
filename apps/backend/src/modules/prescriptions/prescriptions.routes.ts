import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { prescriptionsService } from './prescriptions.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

const itemSchema = z
  .object({
    medicationName: z.string().min(2).max(120),
    dosage: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[A-Za-z0-9.\s/%+-]+$/u, 'Dosage must contain valid numeric and unit characters'),
    route: z.string().min(1).max(64).optional(),
    frequency: z.string().min(1).max(64),
    durationDays: z.coerce.number().int().min(1).max(365),
    quantity: z.coerce.number().int().min(1).max(1000).optional(),
    instructions: z.string().max(255).optional()
  })
  .strict();

const createSchema = z
  .object({
    encounterId: z.string().uuid(),
    notes: z.string().max(500).optional(),
    items: z.array(itemSchema).min(1).max(20)
  })
  .strict();

const updateSchema = z
  .object({
    notes: z.string().max(500).optional(),
    items: z.array(itemSchema).min(1).max(20).optional()
  })
  .strict();

const idParam = z.object({ id: z.string().uuid() });

export const prescriptionsRouter = Router();

prescriptionsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, limit } = listQuery.parse(req.query);
    const result = await prescriptionsService.listPrescriptions(req.authUser!, page, limit);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

prescriptionsRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body);
    const prescription = await prescriptionsService.createDraftPrescription(req.authUser!, input, req.requestId);
    sendSuccess(res, { prescription }, 201);
  } catch (err) {
    next(err);
  }
});

prescriptionsRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const prescription = await prescriptionsService.getPrescriptionById(req.authUser!, id, req.requestId);
    sendSuccess(res, { prescription });
  } catch (err) {
    next(err);
  }
});

prescriptionsRouter.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const input = updateSchema.parse(req.body);
    const prescription = await prescriptionsService.updateDraftPrescription(req.authUser!, id, input, req.requestId);
    sendSuccess(res, { prescription });
  } catch (err) {
    next(err);
  }
});

prescriptionsRouter.post('/:id/issue', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const prescription = await prescriptionsService.issuePrescription(req.authUser!, id, req.requestId);
    sendSuccess(res, { prescription });
  } catch (err) {
    next(err);
  }
});

prescriptionsRouter.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const prescription = await prescriptionsService.cancelPrescription(req.authUser!, id, req.requestId);
    sendSuccess(res, { prescription });
  } catch (err) {
    next(err);
  }
});
