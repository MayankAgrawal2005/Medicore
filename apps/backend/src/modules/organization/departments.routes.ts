import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { requireRoles } from '../authorization/rbac.middleware';
import { organizationService } from './organization.service';

const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

const createDeptSchema = z
  .object({
    code: z.string().min(2).max(32),
    name: z.string().min(2).max(120),
    description: z.string().max(500).optional(),
    timezone: z.string().max(64).optional()
  })
  .strict();

const updateDeptSchema = z
  .object({
    name: z.string().min(2).max(120).optional(),
    description: z.string().max(500).optional(),
    timezone: z.string().max(64).optional(),
    isActive: z.boolean().optional()
  })
  .strict();

const idParam = z.object({ id: z.string().uuid() });

export const departmentsRouter = Router();

departmentsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, limit } = pageQuery.parse(req.query);
    const result = await organizationService.listDepartments(page, limit);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

departmentsRouter.post(
  '/',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const input = createDeptSchema.parse(req.body);
      const dept = await organizationService.createDepartment(req.authUser!, input, req.requestId);
      sendSuccess(res, { department: dept }, 201);
    } catch (err) {
      next(err);
    }
  }
);

departmentsRouter.patch(
  '/:id',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const input = updateDeptSchema.parse(req.body);
      const dept = await organizationService.updateDepartment(req.authUser!, id, input, req.requestId);
      sendSuccess(res, { department: dept });
    } catch (err) {
      next(err);
    }
  }
);
