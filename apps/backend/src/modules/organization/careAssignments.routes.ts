import { CareAssignmentRole, UserRole } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { requireRoles } from '../authorization/rbac.middleware';
import { organizationService } from './organization.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

const createSchema = z
  .object({
    patientId: z.string().uuid(),
    staffId: z.string().uuid(),
    role: z.nativeEnum(CareAssignmentRole)
  })
  .strict();

const updateSchema = z.object({ isActive: z.boolean() }).strict();
const idParam = z.object({ id: z.string().uuid() });

export const careAssignmentsRouter = Router();

careAssignmentsRouter.get(
  '/options',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN, UserRole.RECEPTIONIST]),
  async (_req, res, next) => {
    try {
      const options = await organizationService.getCareAssignmentOptions();
      sendSuccess(res, options);
    } catch (err) {
      next(err);
    }
  }
);

careAssignmentsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, limit } = listQuery.parse(req.query);
    const result = await organizationService.listCareAssignments(req.authUser!, page, limit);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

careAssignmentsRouter.post(
  '/',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN, UserRole.RECEPTIONIST]),
  async (req, res, next) => {
    try {
      const input = createSchema.parse(req.body);
      const assignment = await organizationService.createCareAssignment(req.authUser!, input, req.requestId);
      sendSuccess(res, { careAssignment: assignment }, 201);
    } catch (err) {
      next(err);
    }
  }
);

careAssignmentsRouter.patch(
  '/:id',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN, UserRole.RECEPTIONIST]),
  async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const input = updateSchema.parse(req.body);
      const assignment = await organizationService.updateCareAssignment(req.authUser!, id, input, req.requestId);
      sendSuccess(res, { careAssignment: assignment });
    } catch (err) {
      next(err);
    }
  }
);
