import {
  AppointmentStatus,
  AuditOutcome,
  EncounterStatus,
  Prisma,
  PrismaClient,
  UserRole
} from '@prisma/client';
import { getPrisma } from '../../config/prisma';
import { AuthenticatedUser } from '../../middleware/authenticate';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError
} from '../../utils/errors';
import { auditService } from '../audit/audit.service';
import { authorizationPolicy } from '../authorization/policy.service';

export class EncountersService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async listEncounters(actor: AuthenticatedUser, page: number, limit: number) {
    const skip = (page - 1) * limit;
    const where: Prisma.EncounterWhereInput = {};

    if (actor.role === UserRole.PATIENT) {
      where.patientId = actor.patientId ?? '__none__';
    } else if (actor.role === UserRole.DOCTOR) {
      const prov = await this.prisma.provider.findUnique({ where: { staffId: actor.staffId ?? '__none__' } });
      where.providerId = prov?.id ?? '__none__';
    } else if (actor.role === UserRole.NURSE) {
      where.patient = {
        careAssignments: { some: { staffId: actor.staffId ?? '__none__', isActive: true } }
      };
    } else {
      throw new ForbiddenError('Role is not authorized to list encounters');
    }

    const [items, total] = await Promise.all([
      this.prisma.encounter.findMany({
        where,
        orderBy: { startedAt: 'desc' },
        skip,
        take: limit,
        include: {
          patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
          provider: { select: { id: true, specialty: true, staff: { select: { firstName: true, lastName: true } } } },
          diagnoses: true,
          vitals: true
        }
      }),
      this.prisma.encounter.count({ where })
    ]);

    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async getEncounterById(actor: AuthenticatedUser, id: string, requestId: string) {
    const encounter = await this.prisma.encounter.findUnique({
      where: { id },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        provider: { select: { id: true, staffId: true, specialty: true, staff: { select: { firstName: true, lastName: true } } } },
        diagnoses: true,
        vitals: { orderBy: { recordedAt: 'desc' } },
        prescriptions: {
          where: actor.role === UserRole.PATIENT ? { status: { not: 'DRAFT' } } : undefined,
          include: { items: true }
        },
        labOrders: { include: { labTest: true, results: true } }
      }
    });
    if (!encounter) throw new NotFoundError('Encounter not found');

    await authorizationPolicy.authorizeClinicalSummaryRead(actor, encounter.patientId, requestId);
    return encounter;
  }

  async createEncounter(
    actor: AuthenticatedUser,
    input: { appointmentId: string; chiefComplaint: string; clinicalNotes?: string },
    requestId: string
  ) {
    if (actor.role !== UserRole.DOCTOR || !actor.staffId) {
      throw new ForbiddenError('Only doctors can create encounters');
    }

    const provider = await this.prisma.provider.findUnique({ where: { staffId: actor.staffId } });
    if (!provider) throw new ForbiddenError('Doctor provider profile not found');

    const appt = await this.prisma.appointment.findUnique({
      where: { id: input.appointmentId },
      include: { encounter: true }
    });
    if (!appt) throw new NotFoundError('Appointment not found');
    if (appt.providerId !== provider.id) {
      throw new ForbiddenError('Appointment belongs to a different provider');
    }
    if (appt.encounter) {
      throw new ConflictError('An encounter already exists for this appointment', 'DUPLICATE_ENCOUNTER');
    }
    if (
      appt.status !== AppointmentStatus.CHECKED_IN &&
      appt.status !== AppointmentStatus.CONFIRMED &&
      appt.status !== AppointmentStatus.SCHEDULED
    ) {
      throw new ConflictError(`Cannot create encounter for appointment in status ${appt.status}`);
    }

    await authorizationPolicy.authorizeClinicalSummaryRead(actor, appt.patientId, requestId);

    return this.prisma.$transaction(async (tx) => {
      const encounter = await tx.encounter.create({
        data: {
          appointmentId: appt.id,
          patientId: appt.patientId,
          providerId: provider.id,
          status: EncounterStatus.OPEN,
          chiefComplaint: input.chiefComplaint.trim(),
          clinicalNotes: input.clinicalNotes?.trim()
        }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'ENCOUNTER_CREATE',
          resourceType: 'ENCOUNTER',
          resourceId: encounter.id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return encounter;
    });
  }

  async startEncounter(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.DOCTOR || !actor.staffId) {
      throw new ForbiddenError('Only doctors can start encounters');
    }
    const encounter = await this.prisma.encounter.findUnique({
      where: { id },
      include: { provider: true }
    });
    if (!encounter) throw new NotFoundError('Encounter not found');
    if (encounter.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Not the owning provider for this encounter');
    }
    if (encounter.status !== EncounterStatus.OPEN) {
      throw new ConflictError(`Cannot start encounter in status ${encounter.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.encounter.update({
        where: { id },
        data: { status: EncounterStatus.IN_PROGRESS }
      });
      if (encounter.appointmentId) {
        await tx.appointment.update({
          where: { id: encounter.appointmentId },
          data: { status: AppointmentStatus.IN_PROGRESS }
        });
      }
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'ENCOUNTER_START',
          resourceType: 'ENCOUNTER',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }

  async recordVitals(
    actor: AuthenticatedUser,
    encounterId: string,
    input: {
      temperatureCelsius?: number;
      systolicBp?: number;
      diastolicBp?: number;
      heartRateBpm?: number;
      spo2Percent?: number;
    },
    requestId: string
  ) {
    if ((actor.role !== UserRole.NURSE && actor.role !== UserRole.DOCTOR) || !actor.staffId) {
      throw new ForbiddenError('Only assigned nurses or doctors can record vitals');
    }

    const encounter = await this.prisma.encounter.findUnique({ where: { id: encounterId } });
    if (!encounter) throw new NotFoundError('Encounter not found');
    if (encounter.status === EncounterStatus.COMPLETED || encounter.status === EncounterStatus.CANCELLED) {
      throw new ConflictError('Cannot record vitals on a finalized encounter');
    }

    await authorizationPolicy.authorizeClinicalSummaryRead(actor, encounter.patientId, requestId);

    return this.prisma.$transaction(async (tx) => {
      const vital = await tx.vital.create({
        data: {
          encounterId,
          recordedByStaffId: actor.staffId!,
          temperatureCelsius: input.temperatureCelsius,
          systolicBp: input.systolicBp,
          diastolicBp: input.diastolicBp,
          heartRateBpm: input.heartRateBpm,
          spo2Percent: input.spo2Percent
        }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'VITALS_RECORD',
          resourceType: 'ENCOUNTER',
          resourceId: encounterId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return vital;
    });
  }

  async addDiagnosis(
    actor: AuthenticatedUser,
    encounterId: string,
    input: { icd10Code: string; description: string; isPrimary?: boolean },
    requestId: string
  ) {
    if (actor.role !== UserRole.DOCTOR || !actor.staffId) {
      throw new ForbiddenError('Only doctors can record diagnoses');
    }
    const encounter = await this.prisma.encounter.findUnique({
      where: { id: encounterId },
      include: { provider: true }
    });
    if (!encounter) throw new NotFoundError('Encounter not found');
    if (encounter.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Not the owning provider for this encounter');
    }
    if (encounter.status === EncounterStatus.COMPLETED || encounter.status === EncounterStatus.CANCELLED) {
      throw new ConflictError('Cannot add diagnosis to a finalized encounter');
    }

    await authorizationPolicy.authorizeClinicalSummaryRead(actor, encounter.patientId, requestId);

    return this.prisma.$transaction(async (tx) => {
      const diagnosis = await tx.diagnosis.create({
        data: {
          encounterId,
          icd10Code: input.icd10Code.trim().toUpperCase(),
          description: input.description.trim(),
          isPrimary: input.isPrimary ?? false
        }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'DIAGNOSIS_ADD',
          resourceType: 'ENCOUNTER',
          resourceId: encounterId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return diagnosis;
    });
  }

  async updateClinicalNotes(
    actor: AuthenticatedUser,
    encounterId: string,
    clinicalNotes: string,
    requestId: string
  ) {
    if (actor.role !== UserRole.DOCTOR || !actor.staffId) {
      throw new ForbiddenError('Only doctors can update clinical notes');
    }
    const encounter = await this.prisma.encounter.findUnique({
      where: { id: encounterId },
      include: { provider: true }
    });
    if (!encounter) throw new NotFoundError('Encounter not found');
    if (encounter.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Not the owning provider for this encounter');
    }
    if (encounter.status === EncounterStatus.COMPLETED || encounter.status === EncounterStatus.CANCELLED) {
      throw new ConflictError('Cannot edit notes on a completed or cancelled encounter');
    }

    await authorizationPolicy.authorizeClinicalSummaryRead(actor, encounter.patientId, requestId);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.encounter.update({
        where: { id: encounterId },
        data: { clinicalNotes: clinicalNotes.trim() }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'ENCOUNTER_NOTES_UPDATE',
          resourceType: 'ENCOUNTER',
          resourceId: encounterId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }

  async completeEncounter(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.DOCTOR || !actor.staffId) {
      throw new ForbiddenError('Only doctors can complete encounters');
    }
    const encounter = await this.prisma.encounter.findUnique({
      where: { id },
      include: { provider: true }
    });
    if (!encounter) throw new NotFoundError('Encounter not found');
    if (encounter.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Not the owning provider for this encounter');
    }
    if (encounter.status !== EncounterStatus.IN_PROGRESS) {
      throw new ConflictError(
        `Encounter must be IN_PROGRESS before completion (current: ${encounter.status})`,
        'INVALID_WORKFLOW_TRANSITION'
      );
    }
    if (!encounter.chiefComplaint) {
      throw new BadRequestError('Chief complaint is required');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.encounter.update({
        where: { id },
        data: { status: EncounterStatus.COMPLETED, endedAt: new Date() }
      });
      if (encounter.appointmentId) {
        await tx.appointment.update({
          where: { id: encounter.appointmentId },
          data: { status: AppointmentStatus.COMPLETED }
        });
      }
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'ENCOUNTER_COMPLETE',
          resourceType: 'ENCOUNTER',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }
}

export const encountersService = new EncountersService();
