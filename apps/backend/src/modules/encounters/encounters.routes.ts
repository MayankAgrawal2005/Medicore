import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { encountersService } from './encounters.service';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

const createSchema = z
  .object({
    appointmentId: z.string().uuid(),
    chiefComplaint: z.string().min(2).max(255),
    clinicalNotes: z.string().max(4000).optional()
  })
  .strict();

const vitalsSchema = z
  .object({
    temperatureCelsius: z.coerce.number().min(30).max(45).optional(),
    systolicBp: z.coerce.number().int().min(40).max(300).optional(),
    diastolicBp: z.coerce.number().int().min(20).max(200).optional(),
    heartRateBpm: z.coerce.number().int().min(20).max(250).optional(),
    spo2Percent: z.coerce.number().int().min(50).max(100).optional()
  })
  .strict()
  .refine((v) => Object.values(v).some((val) => val !== undefined), {
    message: 'At least one vital sign measurement is required'
  });

const diagnosisSchema = z
  .object({
    icd10Code: z.string().min(2).max(16),
    description: z.string().min(2).max(255),
    isPrimary: z.boolean().optional()
  })
  .strict();

const notesSchema = z.object({ clinicalNotes: z.string().min(1).max(4000) }).strict();
const completeSchema = z.object({ clinicalNotes: z.string().max(4000).optional() }).strict();
const idParam = z.object({ id: z.string().uuid() });

export const encountersRouter = Router();

encountersRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, limit } = listQuery.parse(req.query);
    const result = await encountersService.listEncounters(req.authUser!, page, limit);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

encountersRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body);
    const encounter = await encountersService.createEncounter(req.authUser!, input, req.requestId);
    sendSuccess(res, { encounter }, 201);
  } catch (err) {
    next(err);
  }
});

encountersRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const encounter = await encountersService.getEncounterById(req.authUser!, id, req.requestId);
    sendSuccess(res, { encounter });
  } catch (err) {
    next(err);
  }
});

encountersRouter.post('/:id/claim-nurse', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const result = await encountersService.claimNurseEncounter(req.authUser!, id, req.requestId);
    sendSuccess(res, result);
  } catch (err) {
    next(err);
  }
});

encountersRouter.post('/:id/start', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const encounter = await encountersService.startEncounter(req.authUser!, id, req.requestId);
    sendSuccess(res, { encounter });
  } catch (err) {
    next(err);
  }
});

encountersRouter.post('/:id/vitals', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const input = vitalsSchema.parse(req.body);
    const vital = await encountersService.recordVitals(req.authUser!, id, input, req.requestId);
    sendSuccess(res, { vital }, 201);
  } catch (err) {
    next(err);
  }
});

encountersRouter.post('/:id/diagnoses', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const input = diagnosisSchema.parse(req.body);
    const diagnosis = await encountersService.addDiagnosis(req.authUser!, id, input, req.requestId);
    sendSuccess(res, { diagnosis }, 201);
  } catch (err) {
    next(err);
  }
});

encountersRouter.patch('/:id/notes', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const { clinicalNotes } = notesSchema.parse(req.body);
    const encounter = await encountersService.updateClinicalNotes(req.authUser!, id, clinicalNotes, req.requestId);
    sendSuccess(res, { encounter });
  } catch (err) {
    next(err);
  }
});

encountersRouter.post('/:id/complete', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params);
    const body = completeSchema.parse(req.body ?? {});
    const encounter = await encountersService.completeEncounter(
      req.authUser!,
      id,
      req.requestId,
      body.clinicalNotes
    );
    sendSuccess(res, { encounter });
  } catch (err) {
    next(err);
  }
});
