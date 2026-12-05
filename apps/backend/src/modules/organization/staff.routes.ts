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
  role: z.nativeEnum(UserRole).optional(),
  departmentId: z.string().uuid().optional(),
  search: z.string().max(100).optional()
});

const createStaffSchema = z
  .object({
    email: z.string().email().max(255),
    password: z.string().min(10).max(128).optional(),
    role: z.nativeEnum(UserRole),
    departmentId: z.string().uuid(),
    employeeCode: z.string().min(2).max(40),
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
    phone: z.string().max(32).optional(),
    licenseNumber: z.string().max(64).optional(),
    specialty: z.string().max(120).optional(),
    consultationMinutes: z.coerce.number().int().min(10).max(120).optional(),
    timezone: z.string().max(64).optional()
  })
  .strict();

const updateMyStaffProfileSchema = z
  .object({
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
    phone: z.string().max(32).optional()
  })
  .strict();

const updateStaffSchema = z
  .object({
    role: z.nativeEnum(UserRole).optional(),
    isActive: z.boolean().optional(),
    departmentId: z.string().uuid().optional(),
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
    phone: z.string().max(32).optional()
  })
  .strict();

const idParam = z.object({ id: z.string().uuid() });

export const staffRouter = Router();

staffRouter.get(
  '/',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN, UserRole.RECEPTIONIST]),
  async (req, res, next) => {
    try {
      const { page, limit, role, departmentId, search } = listQuery.parse(req.query);
      const result = await organizationService.listStaff(page, limit, role, departmentId, search);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.get(
  '/me/profile',
  requireAuth,
  requireRoles([
    UserRole.HOSPITAL_ADMIN,
    UserRole.DOCTOR,
    UserRole.NURSE,
    UserRole.RECEPTIONIST,
    UserRole.LAB_TECHNICIAN,
    UserRole.BILLING_OFFICER
  ]),
  async (req, res, next) => {
    try {
      const staff = await organizationService.getMyStaffProfile(req.authUser!);
      sendSuccess(res, { staff });
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.patch(
  '/me/profile',
  requireAuth,
  requireRoles([
    UserRole.HOSPITAL_ADMIN,
    UserRole.DOCTOR,
    UserRole.NURSE,
    UserRole.RECEPTIONIST,
    UserRole.LAB_TECHNICIAN,
    UserRole.BILLING_OFFICER
  ]),
  async (req, res, next) => {
    try {
      const input = updateMyStaffProfileSchema.parse(req.body);
      const staff = await organizationService.updateMyStaffProfile(req.authUser!, input, req.requestId);
      sendSuccess(res, { staff });
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.post(
  '/',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const input = createStaffSchema.parse(req.body);
      const result = await organizationService.createStaff(req.authUser!, input, req.requestId);
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.get(
  '/:id',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const staff = await organizationService.getStaffById(id);
      sendSuccess(res, { staff });
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.patch(
  '/:id',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const input = updateStaffSchema.parse(req.body);
      const result = await organizationService.updateStaff(req.authUser!, id, input, req.requestId);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

staffRouter.post(
  '/:id/resend-invite',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const result = await organizationService.resendStaffInvite(req.authUser!, id, req.requestId);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);
