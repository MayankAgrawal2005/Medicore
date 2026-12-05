import { InvoiceStatus } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { billingService } from './billing.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(InvoiceStatus).optional()
});

const itemSchema = z
  .object({
    description: z.string().min(2).max(255),
    quantity: z.coerce.number().int().min(1).max(1000),
    unitPriceCents: z.coerce.number().int().min(1).max(100_000_000)
  })
  .strict();

const createSchema = z
  .object({
    patientId: z.string().uuid(),
    currency: z.enum(['INR', 'USD']).optional(),
    items: z.array(itemSchema).min(1).max(50)
  })
  .strict();

const updateSchema = z.object({ items: z.array(itemSchema).min(1).max(50) }).strict();

const paymentSchema = z
  .object({
    amountCents: z.coerce.number().int().min(1).max(100_000_000),
    method: z.enum(['SIMULATED_CARD', 'SIMULATED_CASH', 'SIMULATED_UPI'])
  })
  .strict();

const idParam = z.object({ id: z.string().uuid() });

export const billingRouter = Router();

billingRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, limit, status } = listQuery.parse(req.query);
    const result = await billingService.listInvoices(req.authUser!, page, limit, status);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

billingRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body);
    const invoice = await billingService.createInvoice(req.authUser!, input, req.requestId);
    sendSuccess(res, { invoice }, 201);
  } catch (err) {
    next(err);
  }
});

billingRouter.get('/billable-visits', requireAuth, async (req, res, next) => {
  try {
    const items = await billingService.listBillableVisits(req.authUser!);
    sendSuccess(res, { items });
  } catch (err) {
    next(err);
  }
});

billingRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const invoice = await billingService.getInvoiceById(req.authUser!, id);
    sendSuccess(res, { invoice });
  } catch (err) {
    next(err);
  }
});

billingRouter.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const { items } = updateSchema.parse(req.body);
    const invoice = await billingService.updateDraftInvoice(req.authUser!, id, items, req.requestId);
    sendSuccess(res, { invoice });
  } catch (err) {
    next(err);
  }
});

billingRouter.post('/:id/issue', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const invoice = await billingService.issueInvoice(req.authUser!, id, req.requestId);
    sendSuccess(res, { invoice });
  } catch (err) {
    next(err);
  }
});

billingRouter.post('/:id/payments', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const input = paymentSchema.parse(req.body);
    const idempotencyKey = req.header('idempotency-key');
    const result = await billingService.recordSimulatedPayment(
      req.authUser!,
      id,
      input,
      req.requestId,
      idempotencyKey
    );
    sendSuccess(res, result.body, result.statusCode);
  } catch (err) {
    next(err);
  }
});

billingRouter.get('/:id/payments', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const invoice = await billingService.getInvoiceById(req.authUser!, id);
    sendSuccess(res, { items: invoice.payments });
  } catch (err) {
    next(err);
  }
});

billingRouter.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const invoice = await billingService.cancelInvoice(req.authUser!, id, req.requestId);
    sendSuccess(res, { invoice });
  } catch (err) {
    next(err);
  }
});
