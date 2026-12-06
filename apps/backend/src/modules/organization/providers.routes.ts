import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { requireRoles } from '../authorization/rbac.middleware';
import { organizationService } from './organization.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  departmentId: z.string().uuid().optional()
});

const idParam = z.object({ id: z.string().uuid() });
const availParams = z.object({ id: z.string().uuid(), availabilityId: z.string().uuid() });

const createAvailSchema = z
  .object({
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    timezone: z.string().max(64).optional()
  })
  .strict();

const updateAvailSchema = z
  .object({
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    isActive: z.boolean().optional(),
    timezone: z.string().max(64).optional()
  })
  .strict();

const slotsQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tz: z.string().max(64).optional()
});

const leaveSchema = z
  .object({
    leaveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().max(255).optional()
  })
  .strict();

const leaveParams = z.object({ id: z.string().uuid(), leaveId: z.string().uuid() });

export const providersRouter = Router();

providersRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, limit, departmentId } = listQuery.parse(req.query);
    const result = await organizationService.listProviders(page, limit, departmentId);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

providersRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const provider = await organizationService.getProviderById(id);
    sendSuccess(res, { provider });
  } catch (err) {
    next(err);
  }
});

providersRouter.get('/:id/availability', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const availabilities = await organizationService.listAvailability(id);
    sendSuccess(res, { availabilities });
  } catch (err) {
    next(err);
  }
});

providersRouter.post(
  '/:id/availability',
  requireAuth,
  requireRoles([UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const input = createAvailSchema.parse(req.body);
      const availability = await organizationService.createAvailability(req.authUser!, id, input, req.requestId);
      sendSuccess(res, { availability }, 201);
    } catch (err) {
      next(err);
    }
  }
);

providersRouter.patch(
  '/:id/availability/:availabilityId',
  requireAuth,
  requireRoles([UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { id, availabilityId } = availParams.parse(req.params);
      const input = updateAvailSchema.parse(req.body);
      const availability = await organizationService.updateAvailability(
        req.authUser!,
        id,
        availabilityId,
        input,
        req.requestId
      );
      sendSuccess(res, { availability });
    } catch (err) {
      next(err);
    }
  }
);

providersRouter.delete(
  '/:id/availability/:availabilityId',
  requireAuth,
  requireRoles([UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { id, availabilityId } = availParams.parse(req.params);
      await organizationService.deleteAvailability(req.authUser!, id, availabilityId, req.requestId);
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  }
);

providersRouter.get('/:id/slots', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const { date, tz } = slotsQuery.parse(req.query);
    const result = await organizationService.getAvailableSlots(id, date, tz);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

providersRouter.get('/:id/leaves', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const leaves = await organizationService.listLeaves(id);
    sendSuccess(res, { leaves });
  } catch (err) {
    next(err);
  }
});

providersRouter.post(
  '/:id/leaves',
  requireAuth,
  requireRoles([UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const input = leaveSchema.parse(req.body);
      const result = await organizationService.createLeave(req.authUser!, id, input, req.requestId);
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  }
);

providersRouter.delete(
  '/:id/leaves/:leaveId',
  requireAuth,
  requireRoles([UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { id, leaveId } = leaveParams.parse(req.params);
      await organizationService.deleteLeave(req.authUser!, id, leaveId, req.requestId);
      sendSuccess(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  }
);
