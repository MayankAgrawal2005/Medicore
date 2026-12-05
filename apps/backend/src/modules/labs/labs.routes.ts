import { LabOrderStatus } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { labsService } from './labs.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(LabOrderStatus).optional()
});

const createOrderSchema = z
  .object({
    encounterId: z.string().uuid(),
    labTestId: z.string().uuid(),
    priority: z.enum(['ROUTINE', 'URGENT']).optional()
  })
  .strict();

const enterResultSchema = z
  .object({
    resultValue: z.string().min(1).max(120),
    unit: z.string().min(1).max(32),
    isAbnormal: z.boolean().optional(),
    notes: z.string().max(500).optional()
  })
  .strict();

const updateResultSchema = z
  .object({
    resultValue: z.string().min(1).max(120).optional(),
    isAbnormal: z.boolean().optional(),
    notes: z.string().max(500).optional()
  })
  .strict();

const idParam = z.object({ id: z.string().uuid() });
const resultParams = z.object({ id: z.string().uuid(), resultId: z.string().uuid() });

export const labsRouter = Router();

labsRouter.get('/lab-tests', requireAuth, async (_req, res, next) => {
  try {
    const items = await labsService.listLabTests();
    sendSuccess(res, { items });
  } catch (err) {
    next(err);
  }
});

labsRouter.get('/lab-orders', requireAuth, async (req, res, next) => {
  try {
    const { page, limit, status } = listQuery.parse(req.query);
    const result = await labsService.listLabOrders(req.authUser!, page, limit, status);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

labsRouter.post('/lab-orders', requireAuth, async (req, res, next) => {
  try {
    const input = createOrderSchema.parse(req.body);
    const labOrder = await labsService.createLabOrder(req.authUser!, input, req.requestId);
    sendSuccess(res, { labOrder }, 201);
  } catch (err) {
    next(err);
  }
});

labsRouter.get('/lab-orders/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const labOrder = await labsService.getLabOrderById(req.authUser!, id, req.requestId);
    sendSuccess(res, { labOrder });
  } catch (err) {
    next(err);
  }
});

labsRouter.post('/lab-orders/:id/claim', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const labOrder = await labsService.claimLabOrder(req.authUser!, id, req.requestId);
    sendSuccess(res, { labOrder });
  } catch (err) {
    next(err);
  }
});

labsRouter.post('/lab-orders/:id/collect', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const labOrder = await labsService.collectSample(req.authUser!, id, req.requestId);
    sendSuccess(res, { labOrder });
  } catch (err) {
    next(err);
  }
});

labsRouter.post('/lab-orders/:id/start-processing', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const labOrder = await labsService.startProcessing(req.authUser!, id, req.requestId);
    sendSuccess(res, { labOrder });
  } catch (err) {
    next(err);
  }
});

labsRouter.post('/lab-orders/:id/results', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const input = enterResultSchema.parse(req.body);
    const labResult = await labsService.enterResult(req.authUser!, id, input, req.requestId);
    sendSuccess(res, { labResult }, 201);
  } catch (err) {
    next(err);
  }
});

labsRouter.patch('/lab-orders/:id/results/:resultId', requireAuth, async (req, res, next) => {
  try {
    const { id, resultId } = resultParams.parse(req.params);
    const input = updateResultSchema.parse(req.body);
    const labResult = await labsService.updateUnpublishedResult(req.authUser!, id, resultId, input, req.requestId);
    sendSuccess(res, { labResult });
  } catch (err) {
    next(err);
  }
});

labsRouter.post('/lab-orders/:id/verify', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const labOrder = await labsService.verifyOrderResults(req.authUser!, id, req.requestId);
    sendSuccess(res, { labOrder });
  } catch (err) {
    next(err);
  }
});

labsRouter.post('/lab-orders/:id/publish', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const labOrder = await labsService.publishOrderResults(req.authUser!, id, req.requestId);
    sendSuccess(res, { labOrder });
  } catch (err) {
    next(err);
  }
});

labsRouter.post('/lab-orders/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const labOrder = await labsService.cancelLabOrder(req.authUser!, id, req.requestId);
    sendSuccess(res, { labOrder });
  } catch (err) {
    next(err);
  }
});
