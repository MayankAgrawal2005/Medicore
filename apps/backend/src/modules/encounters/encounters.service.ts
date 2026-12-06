import {
  AppointmentStatus,
  AuditOutcome,
  CareAssignmentRole,
  ConsentScope,
  ConsentStatus,
  EncounterStatus,
  LabOrderStatus,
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
      const nurseStaff = actor.staffId
        ? await this.prisma.staff.findUnique({ where: { id: actor.staffId }, select: { departmentId: true } })
        : null;
      where.OR = [
        {
          patient: {
            careAssignments: { some: { staffId: actor.staffId ?? '__none__', isActive: true } }
          }
        },
        ...(nurseStaff
          ? [
              {
                status: { in: [EncounterStatus.OPEN, EncounterStatus.IN_PROGRESS] },
                provider: { departmentId: nurseStaff.departmentId }
              }
            ]
          : [])
      ];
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
          patient: {
            select: {
              id: true,
              mrn: true,
              firstName: true,
              lastName: true,
              ...(actor.staffId
                ? {
                    careAssignments: {
                      where: { staffId: actor.staffId, isActive: true },
                      select: { id: true, role: true }
                    }
                  }
                : {})
            }
          },
          provider: {
            select: {
              id: true,
              departmentId: true,
              specialty: true,
              staff: { select: { firstName: true, lastName: true } }
            }
          },
          appointment: { select: { id: true, startAt: true, endAt: true, status: true, reason: true } },
          diagnoses: true,
          vitals: {
            orderBy: { recordedAt: 'desc' },
            include: { recordedByStaff: { select: { id: true, firstName: true, lastName: true } } }
          }
        }
      }),
      this.prisma.encounter.count({ where })
    ]);

    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async claimNurseEncounter(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.NURSE || !actor.staffId) {
      throw new ForbiddenError('Only active nurses can claim nursing queue consultations');
    }
    const [nurseStaff, encounter] = await Promise.all([
      this.prisma.staff.findUnique({ where: { id: actor.staffId }, select: { id: true, departmentId: true, isActive: true } }),
      this.prisma.encounter.findUnique({
        where: { id },
        include: { provider: { select: { departmentId: true } } }
      })
    ]);
    if (!nurseStaff || !nurseStaff.isActive) {
      throw new ForbiddenError('Active nurse profile required');
    }
    if (!encounter) throw new NotFoundError('Consultation not found');
    if (encounter.provider.departmentId !== nurseStaff.departmentId) {
      throw new ForbiddenError('Cannot claim consultations outside your department');
    }
    if (encounter.status !== EncounterStatus.OPEN && encounter.status !== EncounterStatus.IN_PROGRESS) {
      throw new ConflictError(`Cannot claim consultation in status ${encounter.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }

    const now = new Date();
    const consent = await this.prisma.consent.findFirst({
      where: {
        patientId: encounter.patientId,
        status: ConsentStatus.GRANTED,
        revokedAt: null,
        effectiveAt: { lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        AND: [
          { OR: [{ granteeStaffId: actor.staffId }, { granteeStaffId: null }] },
          { scope: { in: [ConsentScope.CLINICAL_SUMMARY_READ, ConsentScope.FULL_CARE] } }
        ]
      },
      select: { id: true }
    });
    if (!consent) {
      throw new ForbiddenError('Required patient consent is missing or revoked');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.careAssignment.upsert({
        where: {
          patientId_staffId_role: {
            patientId: encounter.patientId,
            staffId: actor.staffId!,
            role: CareAssignmentRole.ASSIGNED_NURSE
          }
        },
        create: {
          patientId: encounter.patientId,
          staffId: actor.staffId!,
          role: CareAssignmentRole.ASSIGNED_NURSE,
          isActive: true
        },
        update: { isActive: true, endedAt: null }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'NURSE_QUEUE_CLAIM',
          resourceType: 'ENCOUNTER',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
    });

    return { claimed: true, encounterId: id };
  }

  async getEncounterById(actor: AuthenticatedUser, id: string, requestId: string) {
    const encounter = await this.prisma.encounter.findUnique({
      where: { id },
      include: {
        patient: {
          select: {
            id: true,
            mrn: true,
            firstName: true,
            lastName: true,
            ...(actor.staffId
              ? {
                  careAssignments: {
                    where: { staffId: actor.staffId, isActive: true },
                    select: { id: true, role: true, isActive: true }
                  }
                }
              : {})
          }
        },
        provider: {
          select: {
            id: true,
            staffId: true,
            specialty: true,
            department: { select: { id: true, name: true, code: true, timezone: true } },
            staff: { select: { firstName: true, lastName: true } }
          }
        },
        appointment: { select: { id: true, startAt: true, endAt: true, status: true, reason: true } },
        diagnoses: true,
        vitals: {
          orderBy: { recordedAt: 'desc' },
          include: { recordedByStaff: { select: { id: true, firstName: true, lastName: true } } }
        },
        prescriptions: {
          where: actor.role === UserRole.PATIENT ? { status: { not: 'DRAFT' } } : undefined,
          include: { items: true },
          orderBy: { createdAt: 'desc' }
        },
        labOrders: { include: { labTest: true, results: true }, orderBy: { orderedAt: 'desc' } }
      }
    });
    if (!encounter) throw new NotFoundError('Encounter not found');

    await authorizationPolicy.authorizeClinicalSummaryRead(actor, encounter.patientId, requestId);
    return { ...encounter, consentGranted: true };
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
      if (
        appt.encounter.status === EncounterStatus.OPEN &&
        appt.encounter.chiefComplaint === appt.reason &&
        input.chiefComplaint.trim() !== appt.reason
      ) {
        return this.prisma.encounter.update({
          where: { id: appt.encounter.id },
          data: {
            chiefComplaint: input.chiefComplaint.trim(),
            ...(input.clinicalNotes !== undefined ? { clinicalNotes: input.clinicalNotes } : {})
          }
        });
      }
      throw new ConflictError('A consultation already exists for this appointment', 'DUPLICATE_ENCOUNTER');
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

  async completeEncounter(actor: AuthenticatedUser, id: string, requestId: string, clinicalNotes?: string) {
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
        data: {
          status: EncounterStatus.COMPLETED,
          endedAt: new Date(),
          ...(clinicalNotes !== undefined ? { clinicalNotes: clinicalNotes.trim() } : {})
        }
      });
      if (encounter.appointmentId) {
        await tx.appointment.update({
          where: { id: encounter.appointmentId },
          data: { status: AppointmentStatus.COMPLETED }
        });
      }

      // End temporary CONSULTING_DOCTOR access if no other open encounters, checked-in appts, or pending labs exist
      const [otherOpenEnc, otherCheckedInAppt, pendingLabs] = await Promise.all([
        tx.encounter.count({
          where: {
            patientId: encounter.patientId,
            providerId: encounter.providerId,
            id: { not: id },
            status: { in: [EncounterStatus.OPEN, EncounterStatus.IN_PROGRESS] }
          }
        }),
        tx.appointment.count({
          where: {
            patientId: encounter.patientId,
            providerId: encounter.providerId,
            status: { in: [AppointmentStatus.CHECKED_IN, AppointmentStatus.IN_PROGRESS] }
          }
        }),
        tx.labOrder.count({
          where: {
            patientId: encounter.patientId,
            orderedByProviderId: encounter.providerId,
            status: { notIn: [LabOrderStatus.COMPLETED, LabOrderStatus.CANCELLED] }
          }
        })
      ]);

      if (otherOpenEnc === 0 && otherCheckedInAppt === 0 && pendingLabs === 0) {
        await tx.careAssignment.updateMany({
          where: {
            patientId: encounter.patientId,
            staffId: encounter.provider.staffId,
            role: CareAssignmentRole.CONSULTING_DOCTOR,
            isActive: true
          },
          data: { isActive: false, endedAt: new Date() }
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
