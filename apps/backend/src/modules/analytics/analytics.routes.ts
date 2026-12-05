import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { requireRoles } from '../authorization/rbac.middleware';
import { analyticsProxyService } from './analytics.service';

const filterSchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  departmentId: z.string().uuid().optional()
});

export const analyticsRouter = Router();

analyticsRouter.use(requireAuth, requireRoles([UserRole.HOSPITAL_ADMIN]));

analyticsRouter.get('/appointment-utilization', async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const data = await analyticsProxyService.getAppointmentUtilization(filters, req.requestId);
    sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get('/wait-times', async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const data = await analyticsProxyService.getWaitTimes(filters, req.requestId);
    sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get('/lab-turnaround', async (req, res, next) => {
  try {
    const filters = filterSchema.parse(req.query);
    const data = await analyticsProxyService.getLabTurnaround(filters, req.requestId);
    sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get('/population-summary', async (req, res, next) => {
  try {
    const data = await analyticsProxyService.getPopulationSummary(req.requestId);
    sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});
