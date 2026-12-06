import { AuditOutcome, Prisma, PrismaClient, PrescriptionStatus, UserRole } from '@prisma/client';
import { getPrisma } from '../../config/prisma';
import { AuthenticatedUser } from '../../middleware/authenticate';
import { createInAppNotification } from '../../services/notification.service';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError
} from '../../utils/errors';
import { auditService } from '../audit/audit.service';
import { authorizationPolicy } from '../authorization/policy.service';

export interface PrescriptionItemInput {
  medicationName: string;
  dosage: string;
  route?: string;
  frequency: string;
  durationDays: number;
  quantity?: number;
  instructions?: string;
}

export class PrescriptionsService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async listPrescriptions(actor: AuthenticatedUser, page: number, limit: number) {
    const skip = (page - 1) * limit;
    const where: Prisma.PrescriptionWhereInput = {};

    if (actor.role === UserRole.PATIENT) {
      where.encounter = { patientId: actor.patientId ?? '__none__' };
      where.status = { not: PrescriptionStatus.DRAFT }; // Patients never see unreleased drafts
    } else if (actor.role === UserRole.DOCTOR) {
      const prov = await this.prisma.provider.findUnique({ where: { staffId: actor.staffId ?? '__none__' } });
      where.providerId = prov?.id ?? '__none__';
    } else {
      throw new ForbiddenError('Role is not authorized to list prescriptions');
    }

    const [items, total] = await Promise.all([
      this.prisma.prescription.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          items: true,
          provider: {
            select: {
              id: true,
              specialty: true,
              department: { select: { id: true, name: true, code: true } },
              staff: { select: { id: true, firstName: true, lastName: true } }
            }
          },
          encounter: {
            select: {
              id: true,
              chiefComplaint: true,
              startedAt: true,
              endedAt: true,
              patient: { select: { id: true, mrn: true, firstName: true, lastName: true } }
            }
          }
        }
      }),
      this.prisma.prescription.count({ where })
    ]);

    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async getPrescriptionById(actor: AuthenticatedUser, id: string, requestId: string) {
    const rx = await this.prisma.prescription.findUnique({
      where: { id },
      include: {
        items: true,
        encounter: {
          select: {
            id: true,
            patientId: true,
            chiefComplaint: true,
            startedAt: true,
            patient: { select: { id: true, mrn: true, firstName: true, lastName: true } }
          }
        },
        provider: {
          select: {
            id: true,
            staffId: true,
            specialty: true,
            department: { select: { id: true, name: true, code: true } },
            staff: { select: { firstName: true, lastName: true } }
          }
        }
      }
    });
    if (!rx) throw new NotFoundError('Prescription not found');

    if (actor.role === UserRole.PATIENT && rx.status === PrescriptionStatus.DRAFT) {
      throw new ForbiddenError('Draft prescriptions are not visible to patients');
    }

    await authorizationPolicy.authorizeClinicalSummaryRead(actor, rx.encounter.patientId, requestId);
    return rx;
  }

  async createDraftPrescription(
    actor: AuthenticatedUser,
    input: { encounterId: string; notes?: string; items: PrescriptionItemInput[] },
    requestId: string
  ) {
    if (actor.role !== UserRole.DOCTOR || !actor.staffId) {
      throw new ForbiddenError('Only doctors can create prescriptions');
    }

    const encounter = await this.prisma.encounter.findUnique({
      where: { id: input.encounterId },
      include: { provider: true }
    });
    if (!encounter) throw new NotFoundError('Encounter not found');
    if (encounter.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Not the owning provider for this encounter');
    }

    await authorizationPolicy.authorizeClinicalSummaryRead(actor, encounter.patientId, requestId);

    return this.prisma.$transaction(async (tx) => {
      const rx = await tx.prescription.create({
        data: {
          encounterId: encounter.id,
          providerId: encounter.providerId,
          status: PrescriptionStatus.DRAFT,
          notes: input.notes?.trim(),
          items: {
            create: input.items.map((item) => ({
              medicationName: item.medicationName.trim(),
              dosage: item.dosage.trim(),
              route: item.route?.trim(),
              frequency: item.frequency.trim(),
              durationDays: item.durationDays,
              quantity: item.quantity,
              instructions: item.instructions?.trim()
            }))
          }
        },
        include: { items: true }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PRESCRIPTION_DRAFT_CREATE',
          resourceType: 'PRESCRIPTION',
          resourceId: rx.id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return rx;
    });
  }

  async updateDraftPrescription(
    actor: AuthenticatedUser,
    id: string,
    input: { notes?: string; items?: PrescriptionItemInput[] },
    requestId: string
  ) {
    if (actor.role !== UserRole.DOCTOR || !actor.staffId) {
      throw new ForbiddenError('Only doctors can edit prescriptions');
    }

    const rx = await this.prisma.prescription.findUnique({
      where: { id },
      include: { provider: true, encounter: true }
    });
    if (!rx) throw new NotFoundError('Prescription not found');
    if (rx.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Not the owning provider for this prescription');
    }
    if (rx.status !== PrescriptionStatus.DRAFT) {
      throw new ConflictError('Only DRAFT prescriptions can be edited', 'INVALID_WORKFLOW_TRANSITION');
    }

    return this.prisma.$transaction(async (tx) => {
      if (input.items) {
        await tx.prescriptionItem.deleteMany({ where: { prescriptionId: id } });
      }
      const updated = await tx.prescription.update({
        where: { id },
        data: {
          notes: input.notes?.trim(),
          ...(input.items
            ? {
                items: {
                  create: input.items.map((item) => ({
                    medicationName: item.medicationName.trim(),
                    dosage: item.dosage.trim(),
                    route: item.route?.trim(),
                    frequency: item.frequency.trim(),
                    durationDays: item.durationDays,
                    quantity: item.quantity,
                    instructions: item.instructions?.trim()
                  }))
                }
              }
            : {})
        },
        include: { items: true }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PRESCRIPTION_DRAFT_UPDATE',
          resourceType: 'PRESCRIPTION',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }

  async issuePrescription(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.DOCTOR || !actor.staffId) {
      throw new ForbiddenError('Only doctors can issue prescriptions');
    }
    const rx = await this.prisma.prescription.findUnique({
      where: { id },
      include: {
        items: true,
        provider: true,
        encounter: { include: { patient: true } }
      }
    });
    if (!rx) throw new NotFoundError('Prescription not found');
    if (rx.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Not the owning provider for this prescription');
    }
    if (rx.status !== PrescriptionStatus.DRAFT) {
      throw new ConflictError(`Cannot issue prescription in status ${rx.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }
    if (rx.items.length === 0) {
      throw new BadRequestError('Cannot issue prescription without medication items');
    }

    return this.prisma.$transaction(async (tx) => {
      const issued = await tx.prescription.update({
        where: { id },
        data: { status: PrescriptionStatus.ACTIVE, issuedAt: new Date() },
        include: { items: true }
      });
      await createInAppNotification(tx, {
        userId: rx.encounter.patient.userId,
        subject: 'Prescription Released',
        bodyPreview: 'A new synthetic prescription has been released to your portal.'
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PRESCRIPTION_ISSUE',
          resourceType: 'PRESCRIPTION',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return issued;
    });
  }

  async cancelPrescription(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.DOCTOR || !actor.staffId) {
      throw new ForbiddenError('Only doctors can cancel prescriptions');
    }
    const rx = await this.prisma.prescription.findUnique({
      where: { id },
      include: { provider: true }
    });
    if (!rx) throw new NotFoundError('Prescription not found');
    if (rx.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Not the owning provider for this prescription');
    }
    if (rx.status !== PrescriptionStatus.DRAFT && rx.status !== PrescriptionStatus.ACTIVE) {
      throw new ConflictError(`Cannot cancel prescription in status ${rx.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }

    return this.prisma.$transaction(async (tx) => {
      const cancelled = await tx.prescription.update({
        where: { id },
        data: { status: PrescriptionStatus.CANCELLED }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PRESCRIPTION_CANCEL',
          resourceType: 'PRESCRIPTION',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return cancelled;
    });
  }
}

export const prescriptionsService = new PrescriptionsService();
