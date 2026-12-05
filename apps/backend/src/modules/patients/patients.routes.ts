import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { requireRoles } from '../authorization/rbac.middleware';
import { patientsService } from './patients.service';

const idParamSchema = z.object({ id: z.string().uuid('Invalid patient ID') });

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(100).optional()
});

const registerByReceptionistSchema = z
  .object({
    email: z.string().email().max(255),
    password: z.string().min(10).max(128),
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
    dateOfBirth: z.string().min(4).max(32),
    gender: z.string().min(1).max(32),
    phone: z.string().max(32).optional(),
    emergencyContactName: z.string().max(120).optional(),
    bloodGroup: z.string().max(16).optional()
  })
  .strict();

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'UNKNOWN'] as const;

const updateDemographicsSchema = z
  .object({
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
    dateOfBirth: z.string().min(4).max(32).optional(),
    gender: z.enum(['FEMALE', 'MALE', 'OTHER']).optional(),
    phone: z.string().max(32).optional(),
    address: z.string().max(255).optional(),
    emergencyContactName: z.string().max(120).optional(),
    emergencyContactPhone: z.string().max(32).optional(),
    emergencyContactRelation: z.string().max(64).optional(),
    bloodGroup: z.enum(BLOOD_GROUPS).optional()
  })
  .strict();

export const patientsRouter = Router();

patientsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, limit, search } = listQuerySchema.parse(req.query);
    const result = await patientsService.listPatients(req.authUser!, page, limit, search);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

patientsRouter.post(
  '/',
  requireAuth,
  requireRoles([UserRole.RECEPTIONIST]),
  async (req, res, next) => {
    try {
      const input = registerByReceptionistSchema.parse(req.body);
      const result = await patientsService.registerPatientByReceptionist(req.authUser!, input, req.requestId);
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  }
);

patientsRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const patient = await patientsService.getMyProfile(req.authUser!);
    sendSuccess(res, { patient });
  } catch (err) {
    next(err);
  }
});

patientsRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const result = await patientsService.getPatientById(req.authUser!, id, req.requestId);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

patientsRouter.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const input = updateDemographicsSchema.parse(req.body);
    const patient = await patientsService.updatePatientDemographics(req.authUser!, id, input, req.requestId);
    sendSuccess(res, { patient });
  } catch (err) {
    next(err);
  }
});

patientsRouter.get('/:id/clinical-summary', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const summary = await patientsService.getClinicalSummary(req.authUser!, id, req.requestId);
    sendSuccess(res, { clinicalSummary: summary });
  } catch (err) {
    next(err);
  }
});

patientsRouter.get('/:id/appointments', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const items = await patientsService.getPatientAppointments(req.authUser!, id, req.requestId);
    sendSuccess(res, { items });
  } catch (err) {
    next(err);
  }
});

patientsRouter.get('/:id/encounters', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const items = await patientsService.getPatientEncounters(req.authUser!, id, req.requestId);
    sendSuccess(res, { items });
  } catch (err) {
    next(err);
  }
});

patientsRouter.get('/:id/prescriptions', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const items = await patientsService.getPatientPrescriptions(req.authUser!, id, req.requestId);
    sendSuccess(res, { items });
  } catch (err) {
    next(err);
  }
});

patientsRouter.get('/:id/lab-results', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const items = await patientsService.getPatientLabResults(req.authUser!, id, req.requestId);
    sendSuccess(res, { items });
  } catch (err) {
    next(err);
  }
});

patientsRouter.get('/:id/invoices', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const items = await patientsService.getPatientInvoices(req.authUser!, id);
    sendSuccess(res, { items });
  } catch (err) {
    next(err);
  }
});
