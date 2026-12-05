import { AppointmentStatus } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { appointmentsService } from './appointments.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.nativeEnum(AppointmentStatus).optional(),
  providerId: z.string().uuid().optional()
});

const createSchema = z
  .object({
    patientId: z.string().uuid().optional(),
    providerId: z.string().uuid(),
    startAt: z.string().datetime(),
    endAt: z.string().datetime(),
    reason: z.string().min(2).max(255)
  })
  .strict();

const cancelSchema = z.object({ reason: z.string().max(255).optional() }).strict();

const rescheduleSchema = z
  .object({
    startAt: z.string().datetime(),
    endAt: z.string().datetime()
  })
  .strict();

const idParam = z.object({ id: z.string().uuid() });

export const appointmentsRouter = Router();

appointmentsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const query = listQuery.parse(req.query);
    const result = await appointmentsService.listAppointments(req.authUser!, query);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

appointmentsRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body);
    const idempotencyKey = req.header('idempotency-key');
    const appointment = await appointmentsService.createAppointment(
      req.authUser!,
      input,
      req.requestId,
      idempotencyKey
    );
    sendSuccess(res, { appointment }, 201);
  } catch (err) {
    next(err);
  }
});

appointmentsRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const appointment = await appointmentsService.getAppointmentById(req.authUser!, id);
    sendSuccess(res, { appointment });
  } catch (err) {
    next(err);
  }
});

appointmentsRouter.post('/:id/confirm', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const appointment = await appointmentsService.confirmAppointment(req.authUser!, id, req.requestId);
    sendSuccess(res, { appointment });
  } catch (err) {
    next(err);
  }
});

appointmentsRouter.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const { reason } = cancelSchema.parse(req.body ?? {});
    const appointment = await appointmentsService.cancelAppointment(req.authUser!, id, reason, req.requestId);
    sendSuccess(res, { appointment });
  } catch (err) {
    next(err);
  }
});

appointmentsRouter.post('/:id/reschedule', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const input = rescheduleSchema.parse(req.body);
    const appointment = await appointmentsService.rescheduleAppointment(req.authUser!, id, input, req.requestId);
    sendSuccess(res, { appointment });
  } catch (err) {
    next(err);
  }
});

appointmentsRouter.post('/:id/check-in', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const appointment = await appointmentsService.checkInAppointment(req.authUser!, id, req.requestId);
    sendSuccess(res, { appointment });
  } catch (err) {
    next(err);
  }
});

appointmentsRouter.post('/:id/no-show', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const appointment = await appointmentsService.markNoShow(req.authUser!, id, req.requestId);
    sendSuccess(res, { appointment });
  } catch (err) {
    next(err);
  }
});
