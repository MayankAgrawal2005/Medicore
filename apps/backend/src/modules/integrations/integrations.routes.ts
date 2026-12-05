import { UserRole } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { getPrisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/authenticate';
import { sendSuccess } from '../../utils/response';
import { requireRoles } from '../authorization/rbac.middleware';
import { FhirResourceType, integrationsService } from './integrations.service';
import { verifyWebhookSignature } from './webhook';

const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

const fhirExportParams = z.object({
  resourceType: z.enum(['Patient', 'Appointment', 'Encounter', 'Observation']),
  id: z.string().uuid()
});

const idParam = z.object({ id: z.string().uuid() });

const webhookSchema = z
  .object({
    correlationId: z.string().uuid(),
    deliveryStatus: z.enum(['DELIVERED', 'FAILED'])
  })
  .strict();

export const integrationsRouter = Router();

integrationsRouter.get(
  '/events',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { page, limit } = pageQuery.parse(req.query);
      const result = await integrationsService.listIntegrationEvents(page, limit);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

integrationsRouter.get(
  '/worker-stats',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN]),
  async (_req, res, next) => {
    try {
      const stats = await integrationsService.getWorkerStats();
      sendSuccess(res, stats);
    } catch (err) {
      next(err);
    }
  }
);

integrationsRouter.post('/fhir/:resourceType/:id', requireAuth, async (req, res, next) => {
  try {
    const { resourceType, id } = fhirExportParams.parse(req.params);
    const result = await integrationsService.enqueueFhirExport(
      req.authUser!,
      resourceType as FhirResourceType,
      id,
      req.requestId
    );
    sendSuccess(res, result, 202);
  } catch (err) {
    next(err);
  }
});

integrationsRouter.post(
  '/events/:id/retry',
  requireAuth,
  requireRoles([UserRole.HOSPITAL_ADMIN]),
  async (req, res, next) => {
    try {
      const { id } = idParam.parse(req.params);
      const result = await integrationsService.retryIntegrationEvent(req.authUser!, id, req.requestId);
      sendSuccess(res, result);
    } catch (err) {
      next(err);
    }
  }
);

integrationsRouter.post('/webhooks/delivery', async (req, res, next) => {
  try {
    const rawBody = JSON.stringify(req.body ?? {});
    verifyWebhookSignature(
      rawBody,
      req.header('x-medicore-timestamp'),
      req.header('x-medicore-signature')
    );
    const body = webhookSchema.parse(req.body);
    const prisma = getPrisma();
    const updated = await prisma.integrationEvent.updateMany({
      where: { correlationId: body.correlationId },
      data: { status: body.deliveryStatus }
    });
    sendSuccess(res, { updatedCount: updated.count });
  } catch (err) {
    next(err);
  }
});
