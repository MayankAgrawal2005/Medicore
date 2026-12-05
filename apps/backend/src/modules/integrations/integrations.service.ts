import {
  AuditOutcome,
  ConsentScope,
  ConsentStatus,
  OutboxStatus,
  PrismaClient,
  UserRole
} from '@prisma/client';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { getEnv } from '../../config/env';
import { getPrisma } from '../../config/prisma';
import { AuthenticatedUser } from '../../middleware/authenticate';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError
} from '../../utils/errors';
import { auditService } from '../audit/audit.service';
import {
  mapAppointmentToFhir,
  mapEncounterToFhir,
  mapLabResultToFhirObservation,
  mapPatientToFhir
} from './fhir.mapper';

export const QUEUE_NOTIFICATIONS = 'healthcare-notifications';
export const QUEUE_FHIR_EXCHANGE = 'fhir-exchange';

export type FhirResourceType = 'Patient' | 'Appointment' | 'Encounter' | 'Observation';

export class IntegrationsService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  private createQueues() {
    const env = getEnv();
    const connection = {
      url: env.REDIS_URL,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 1000,
      retryStrategy: (times: number) => (times > 1 ? null : 50)
    };
    return {
      notifQueue: new Queue(QUEUE_NOTIFICATIONS, { connection }),
      fhirQueue: new Queue(QUEUE_FHIR_EXCHANGE, { connection })
    };
  }

  async hasActiveExchangeConsent(patientId: string): Promise<boolean> {
    const now = new Date();
    const consent = await this.prisma.consent.findFirst({
      where: {
        patientId,
        status: ConsentStatus.GRANTED,
        revokedAt: null,
        effectiveAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        scope: { in: [ConsentScope.FULL_CARE, ConsentScope.CLINICAL_SUMMARY_READ, ConsentScope.LAB_RESULTS_READ] }
      },
      select: { id: true }
    });
    return Boolean(consent);
  }

  async enqueueFhirExport(
    actor: AuthenticatedUser,
    resourceType: FhirResourceType,
    resourceId: string,
    requestId: string
  ) {
    if (
      actor.role !== UserRole.DOCTOR &&
      actor.role !== UserRole.LAB_TECHNICIAN &&
      actor.role !== UserRole.PATIENT
    ) {
      throw new ForbiddenError('Role is not authorized to initiate FHIR clinical exchange');
    }

    let patientId: string;
    if (resourceType === 'Patient') {
      const p = await this.prisma.patient.findUnique({ where: { id: resourceId } });
      if (!p) throw new NotFoundError('Patient not found');
      patientId = p.id;
    } else if (resourceType === 'Appointment') {
      const a = await this.prisma.appointment.findUnique({ where: { id: resourceId } });
      if (!a) throw new NotFoundError('Appointment not found');
      patientId = a.patientId;
    } else if (resourceType === 'Encounter') {
      const e = await this.prisma.encounter.findUnique({ where: { id: resourceId } });
      if (!e) throw new NotFoundError('Encounter not found');
      patientId = e.patientId;
    } else if (resourceType === 'Observation') {
      const r = await this.prisma.labResult.findUnique({ where: { id: resourceId } });
      if (!r) throw new NotFoundError('Lab result not found');
      if (!r.publishedAt) {
        throw new ConflictError('Unpublished laboratory results cannot be exported', 'UNPUBLISHED_LAB_RESULT');
      }
      patientId = r.patientId;
    } else {
      throw new BadRequestError(`Unsupported FHIR resource type: ${resourceType}`);
    }

    if (actor.role === UserRole.PATIENT && actor.patientId !== patientId) {
      throw new ForbiddenError('Cannot export another patient records');
    }

    if (actor.role !== UserRole.PATIENT) {
      const consented = await this.hasActiveExchangeConsent(patientId);
      if (!consented) {
        await auditService.record({
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'FHIR_EXPORT_DENIED',
          resourceType,
          resourceId,
          outcome: AuditOutcome.DENY,
          requestId,
          reasonCode: 'MISSING_CONSENT'
        });
        throw new ForbiddenError('Patient consent is required for FHIR exchange');
      }
    }

    const correlationId = randomUUID();
    const idempotencyKey = `fhir:${resourceType}:${resourceId}:${correlationId}`;

    const created = await this.prisma.$transaction(async (tx) => {
      const integrationEvent = await tx.integrationEvent.create({
        data: {
          targetSystem: 'FHIR_R4_MOCK',
          eventType: `EXPORT_${resourceType.toUpperCase()}`,
          correlationId,
          status: 'PENDING',
          payloadMeta: { resourceType, resourceId, patientId }
        }
      });

      const outbox = await tx.outboxEvent.create({
        data: {
          aggregateType: resourceType,
          aggregateId: resourceId,
          eventType: 'FHIR_EXPORT',
          idempotencyKey,
          payload: {
            integrationEventId: integrationEvent.id,
            resourceType,
            resourceId,
            patientId
          },
          status: OutboxStatus.PENDING
        }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'FHIR_EXPORT_QUEUED',
          resourceType,
          resourceId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );

      return { integrationEvent, outbox };
    });

    // Best-effort immediate dispatch; if Redis is down, OutboxEvent remains PENDING for retry
    await this.dispatchPendingOutbox().catch(() => undefined);

    return created;
  }

  async dispatchPendingOutbox(): Promise<number> {
    const pending = await this.prisma.outboxEvent.findMany({
      where: { status: OutboxStatus.PENDING },
      orderBy: { createdAt: 'asc' },
      take: 25
    });
    if (pending.length === 0) return 0;

    const { notifQueue, fhirQueue } = this.createQueues();
    let dispatched = 0;

    try {
      for (const evt of pending) {
        const claimed = await this.prisma.outboxEvent.updateMany({
          where: { id: evt.id, status: OutboxStatus.PENDING },
          data: { status: OutboxStatus.PROCESSING, attempts: { increment: 1 } }
        });
        if (claimed.count === 0) continue;

        try {
          if (evt.eventType === 'FHIR_EXPORT') {
            await fhirQueue.add(
              'fhir-export',
              { outboxEventId: evt.id },
              {
                jobId: evt.idempotencyKey,
                attempts: 3,
                backoff: { type: 'exponential', delay: 1000 },
                removeOnComplete: 50,
                removeOnFail: 100
              }
            );
          } else if (evt.eventType === 'SANDBOX_NOTIFICATION') {
            await notifQueue.add(
              'sandbox-notification',
              { outboxEventId: evt.id },
              {
                jobId: evt.idempotencyKey,
                attempts: 3,
                backoff: { type: 'exponential', delay: 1000 },
                removeOnComplete: 50,
                removeOnFail: 100
              }
            );
          }
          dispatched++;
        } catch {
          // Redis unavailable — revert back to PENDING so event is never lost
          await this.prisma.outboxEvent.update({
            where: { id: evt.id },
            data: { status: OutboxStatus.PENDING }
          });
        }
      }
    } finally {
      await Promise.allSettled([notifQueue.close(), fhirQueue.close()]);
    }

    return dispatched;
  }

  async processFhirOutboxEvent(outboxEventId: string): Promise<{ status: string }> {
    const outbox = await this.prisma.outboxEvent.findUnique({ where: { id: outboxEventId } });
    if (!outbox) throw new NotFoundError('Outbox event not found');

    const payload = outbox.payload as {
      integrationEventId: string;
      resourceType: FhirResourceType;
      resourceId: string;
      patientId: string;
    };

    // Recheck consent before delayed exchange!
    const consented = await this.hasActiveExchangeConsent(payload.patientId);
    if (!consented) {
      await this.prisma.$transaction(async (tx) => {
        await tx.integrationEvent.update({
          where: { id: payload.integrationEventId },
          data: { status: 'BLOCKED_NO_CONSENT' }
        });
        await tx.outboxEvent.update({
          where: { id: outbox.id },
          data: { status: OutboxStatus.FAILED, processedAt: new Date() }
        });
      });
      return { status: 'BLOCKED_NO_CONSENT' };
    }

    let fhirResource: Record<string, unknown>;
    if (payload.resourceType === 'Patient') {
      const p = await this.prisma.patient.findUnique({ where: { id: payload.resourceId } });
      if (!p) throw new NotFoundError('Patient not found');
      fhirResource = mapPatientToFhir(p);
    } else if (payload.resourceType === 'Appointment') {
      const a = await this.prisma.appointment.findUnique({ where: { id: payload.resourceId } });
      if (!a) throw new NotFoundError('Appointment not found');
      fhirResource = mapAppointmentToFhir(a);
    } else if (payload.resourceType === 'Encounter') {
      const e = await this.prisma.encounter.findUnique({ where: { id: payload.resourceId } });
      if (!e) throw new NotFoundError('Encounter not found');
      fhirResource = mapEncounterToFhir(e);
    } else {
      const r = await this.prisma.labResult.findUnique({
        where: { id: payload.resourceId },
        include: { labOrder: { include: { labTest: true } } }
      });
      if (!r) throw new NotFoundError('Lab result not found');
      fhirResource = mapLabResultToFhirObservation(r);
    }

    const env = getEnv();
    const url = `${env.FHIR_BASE_URL.replace(/\/$/, '')}/${payload.resourceType}/${payload.resourceId}`;

    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/fhir+json',
        'X-Internal-Service-Token': env.FHIR_SERVICE_TOKEN,
        'X-Idempotency-Key': outbox.idempotencyKey
      },
      body: JSON.stringify(fhirResource),
      signal: AbortSignal.timeout(5000)
    });

    if (!res.ok) {
      await this.prisma.integrationEvent.update({
        where: { id: payload.integrationEventId },
        data: { status: 'FAILED', payloadMeta: { ...payload, lastHttpStatus: res.status } }
      });
      await this.prisma.outboxEvent.update({
        where: { id: outbox.id },
        data: { status: OutboxStatus.FAILED }
      });
      throw new ServiceUnavailableError(`FHIR mock server returned HTTP ${res.status}`);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.integrationEvent.update({
        where: { id: payload.integrationEventId },
        data: { status: 'SENT' }
      });
      await tx.outboxEvent.update({
        where: { id: outbox.id },
        data: { status: OutboxStatus.PUBLISHED, processedAt: new Date() }
      });
    });

    return { status: 'SENT' };
  }

  async sendSandboxNotifications(params: {
    recipientEmail: string;
    recipientId: string;
    subject: string;
    bodyText: string;
    idempotencyKey: string;
  }) {
    const env = getEnv();
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: false
    });

    await transporter.sendMail({
      from: env.SMTP_FROM,
      to: params.recipientEmail,
      subject: params.subject,
      text: params.bodyText
    });

    const smsRes = await fetch(`${env.SMS_SANDBOX_URL.replace(/\/$/, '')}/sms/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Service-Token': env.SMS_SANDBOX_TOKEN
      },
      body: JSON.stringify({
        recipientId: params.recipientId,
        message: `${params.subject}: ${params.bodyText}`.slice(0, 160),
        idempotencyKey: params.idempotencyKey
      }),
      signal: AbortSignal.timeout(5000)
    });

    if (!smsRes.ok) {
      throw new ServiceUnavailableError(`SMS sandbox returned HTTP ${smsRes.status}`);
    }
    return { emailSent: true, smsAccepted: true };
  }

  async listIntegrationEvents(page: number, limit: number) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.integrationEvent.findMany({
        orderBy: { updatedAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          targetSystem: true,
          eventType: true,
          correlationId: true,
          status: true,
          createdAt: true,
          updatedAt: true
        }
      }),
      this.prisma.integrationEvent.count()
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async retryIntegrationEvent(actor: AuthenticatedUser, eventId: string, requestId: string) {
    if (actor.role !== UserRole.HOSPITAL_ADMIN) {
      throw new ForbiddenError('Only hospital administrators can retry integration events');
    }
    const evt = await this.prisma.integrationEvent.findUnique({ where: { id: eventId } });
    if (!evt) throw new NotFoundError('Integration event not found');
    if (evt.status !== 'FAILED' && evt.status !== 'BLOCKED_NO_CONSENT') {
      throw new ConflictError(`Cannot retry event in status ${evt.status}`);
    }

    const outbox = await this.prisma.outboxEvent.findFirst({
      where: {
        aggregateId: (evt.payloadMeta as { resourceId?: string } | null)?.resourceId ?? undefined,
        eventType: 'FHIR_EXPORT'
      },
      orderBy: { createdAt: 'desc' }
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.integrationEvent.update({
        where: { id: eventId },
        data: { status: 'PENDING' }
      });
      if (outbox) {
        await tx.outboxEvent.update({
          where: { id: outbox.id },
          data: { status: OutboxStatus.PENDING }
        });
      }
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'INTEGRATION_RETRY',
          resourceType: 'INTEGRATION_EVENT',
          resourceId: eventId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
    });

    await this.dispatchPendingOutbox().catch(() => undefined);
    return { retried: true, eventId };
  }

  async getWorkerStats() {
    const [pending, processing, published, failed] = await Promise.all([
      this.prisma.outboxEvent.count({ where: { status: OutboxStatus.PENDING } }),
      this.prisma.outboxEvent.count({ where: { status: OutboxStatus.PROCESSING } }),
      this.prisma.outboxEvent.count({ where: { status: OutboxStatus.PUBLISHED } }),
      this.prisma.outboxEvent.count({ where: { status: OutboxStatus.FAILED } })
    ]);
    return { outbox: { pending, processing, published, failed } };
  }
}

export const integrationsService = new IntegrationsService();
