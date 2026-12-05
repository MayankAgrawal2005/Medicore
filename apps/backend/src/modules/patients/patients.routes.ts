import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { patientsService } from './patients.service';

const idParamSchema = z.object({
  id: z.string().uuid('Invalid patient ID')
});

export const patientsRouter = Router();

// Must be registered before /:id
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

patientsRouter.get('/:id/clinical-summary', requireAuth, async (req, res, next) => {
  try {
    const { id } = idParamSchema.parse(req.params);
    const summary = await patientsService.getClinicalSummary(req.authUser!, id, req.requestId);
    sendSuccess(res, { clinicalSummary: summary });
  } catch (err) {
    next(err);
  }
});
