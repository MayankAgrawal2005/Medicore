import {
  AppointmentStatus,
  AuditOutcome,
  CareAssignmentRole,
  EncounterStatus,
  LabOrderStatus,
  Prisma,
  PrismaClient,
  UserRole,
  WaitlistStatus
} from '@prisma/client';
import { DateTime } from 'luxon';
import { getEnv } from '../../config/env';
import { getPrisma } from '../../config/prisma';
import { AuthenticatedUser } from '../../middleware/authenticate';
import { idempotencyService } from '../../services/idempotency.service';
import { createInAppNotification } from '../../services/notification.service';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError
} from '../../utils/errors';
import { DEFAULT_HOSPITAL_TIMEZONE, isIntervalWithinAvailability } from '../../utils/timezone';
import { auditService } from '../audit/audit.service';

function isExclusionConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('appointments_no_provider_overlap') ||
    msg.includes('23P01') ||
    msg.includes('40P01') ||
    msg.includes('deadlock detected') ||
    msg.includes('exclusion constraint')
  );
}

export class AppointmentsService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async listAppointments(
    actor: AuthenticatedUser,
    params: { page: number; limit: number; status?: AppointmentStatus; providerId?: string }
  ) {
    const skip = (params.page - 1) * params.limit;
    const where: Prisma.AppointmentWhereInput = {};
    if (params.status) where.status = params.status;
    if (params.providerId) where.providerId = params.providerId;

    if (actor.role === UserRole.PATIENT) {
      where.patientId = actor.patientId ?? '__none__';
    } else if (actor.role === UserRole.DOCTOR) {
      const provider = await this.prisma.provider.findUnique({
        where: { staffId: actor.staffId ?? '__none__' },
        select: { id: true }
      });
      where.providerId = provider?.id ?? '__none__';
    } else if (actor.role === UserRole.NURSE) {
      where.patient = {
        careAssignments: {
          some: { staffId: actor.staffId ?? '__none__', isActive: true }
        }
      };
    } else if (actor.role !== UserRole.RECEPTIONIST) {
      throw new ForbiddenError('Role is not authorized to list appointments');
    }

    const [items, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        orderBy: { startAt: 'asc' },
        skip,
        take: params.limit,
        include: {
          patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
          provider: {
            select: {
              id: true,
              specialty: true,
              timezone: true,
              staff: { select: { firstName: true, lastName: true } }
            }
          },
          encounter: { select: { id: true, status: true } }
        }
      }),
      this.prisma.appointment.count({ where })
    ]);

    return { items, pagination: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) } };
  }

  async getAppointmentById(actor: AuthenticatedUser, id: string) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id },
      include: {
        patient: { select: { id: true, userId: true, mrn: true, firstName: true, lastName: true } },
        provider: {
          select: {
            id: true,
            staffId: true,
            specialty: true,
            timezone: true,
            staff: { select: { firstName: true, lastName: true } }
          }
        },
        encounter: { select: { id: true, status: true } }
      }
    });
    if (!appt) throw new NotFoundError('Appointment not found');

    if (actor.role === UserRole.PATIENT) {
      if (appt.patientId !== actor.patientId) {
        throw new ForbiddenError('Cannot view another patient appointment');
      }
    } else if (actor.role === UserRole.DOCTOR) {
      if (appt.provider.staffId !== actor.staffId) {
        throw new ForbiddenError('Cannot view another provider appointment');
      }
    } else if (actor.role === UserRole.NURSE) {
      const assigned = await this.prisma.careAssignment.findFirst({
        where: { patientId: appt.patientId, staffId: actor.staffId ?? '__none__', isActive: true }
      });
      if (!assigned) throw new ForbiddenError('Not assigned to this patient');
    } else if (actor.role !== UserRole.RECEPTIONIST) {
      throw new ForbiddenError('Role is not authorized to view appointments');
    }

    return appt;
  }

  async createAppointment(
    actor: AuthenticatedUser,
    input: { patientId?: string; providerId: string; startAt: string; endAt: string; reason: string },
    requestId: string,
    idempotencyKey?: string
  ) {
    let targetPatientId: string;
    if (actor.role === UserRole.PATIENT) {
      if (!actor.patientId) throw new ForbiddenError('Patient profile required');
      if (input.patientId && input.patientId !== actor.patientId) {
        throw new ForbiddenError('Patients may only book appointments for themselves');
      }
      targetPatientId = actor.patientId;
    } else if (actor.role === UserRole.RECEPTIONIST) {
      if (!input.patientId) throw new BadRequestError('patientId is required for receptionist booking');
      targetPatientId = input.patientId;
    } else {
      throw new ForbiddenError('Role is not authorized to book appointments');
    }

    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      throw new BadRequestError('Invalid startAt or endAt timestamp');
    }
    if (endAt <= startAt) {
      throw new BadRequestError('Appointment endAt must be after startAt', 'INVALID_TIME_RANGE');
    }
    if (startAt <= new Date()) {
      throw new BadRequestError('Cannot book an appointment in the past', 'PAST_APPOINTMENT');
    }

    const [patient, provider] = await Promise.all([
      this.prisma.patient.findUnique({ where: { id: targetPatientId } }),
      this.prisma.provider.findUnique({
        where: { id: input.providerId },
        include: { availabilities: { where: { isActive: true } }, staff: true }
      })
    ]);

    if (!patient || !patient.isActive) throw new NotFoundError('Active patient not found');
    if (!provider || !provider.staff.isActive || !provider.isAcceptingPatients) {
      throw new BadRequestError('Provider not found, inactive, or not accepting patients', 'PROVIDER_UNAVAILABLE');
    }

    if (!isIntervalWithinAvailability(startAt, endAt, provider.availabilities)) {
      throw new BadRequestError(
        'Requested appointment time is outside provider availability',
        'OUTSIDE_AVAILABILITY'
      );
    }

    const providerZone = provider.timezone || DEFAULT_HOSPITAL_TIMEZONE;
    const localBookDate = DateTime.fromJSDate(startAt, { zone: 'utc' }).setZone(providerZone).toISODate();
    if (localBookDate) {
      const onLeave = await this.prisma.providerLeave.findUnique({
        where: { providerId_leaveDate: { providerId: input.providerId, leaveDate: localBookDate } }
      });
      if (onLeave) {
        throw new ConflictError('Doctor is unavailable on the selected date', 'PROVIDER_ON_LEAVE');
      }
    }

    try {
      const result = await idempotencyService.execute({
        actorUserId: actor.userId,
        operation: 'APPOINTMENT_BOOK',
        idempotencyKey,
        payload: { targetPatientId, providerId: input.providerId, startAt: startAt.toISOString(), endAt: endAt.toISOString(), reason: input.reason },
        run: async (tx) => {
          const appointment = await tx.appointment.create({
            data: {
              patientId: targetPatientId,
              providerId: input.providerId,
              startAt,
              endAt,
              status: AppointmentStatus.SCHEDULED,
              reason: input.reason.trim()
            }
          });

          await auditService.record(
            {
              actorUserId: actor.userId,
              actorRole: actor.role,
              action: 'APPOINTMENT_BOOK',
              resourceType: 'APPOINTMENT',
              resourceId: appointment.id,
              outcome: AuditOutcome.ALLOW,
              requestId
            },
            { tx }
          );

          await createInAppNotification(tx, {
            userId: patient.userId,
            subject: 'Appointment Booked',
            bodyPreview: `Your appointment is scheduled for ${startAt.toISOString()}.`
          });

          return { statusCode: 201, body: { appointment } };
        }
      });

      return result.body.appointment;
    } catch (err) {
      if (isExclusionConstraintError(err)) {
        await auditService.record({
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'APPOINTMENT_BOOK',
          resourceType: 'APPOINTMENT',
          outcome: AuditOutcome.DENY,
          requestId,
          reasonCode: 'APPOINTMENT_OVERLAP_CONFLICT'
        });
        throw new ConflictError(
          'Selected appointment slot conflicts with an existing booking',
          'APPOINTMENT_CONFLICT'
        );
      }
      throw err;
    }
  }

  private async revokeConsultingAssignmentIfUnused(
    tx: Prisma.TransactionClient,
    patientId: string,
    providerStaffId: string,
    providerId: string
  ) {
    const [otherActiveAppts, openEncounters, pendingLabs] = await Promise.all([
      tx.appointment.count({
        where: {
          patientId,
          providerId,
          status: { in: [AppointmentStatus.CHECKED_IN, AppointmentStatus.IN_PROGRESS] }
        }
      }),
      tx.encounter.count({
        where: {
          patientId,
          providerId,
          status: { in: [EncounterStatus.OPEN, EncounterStatus.IN_PROGRESS] }
        }
      }),
      tx.labOrder.count({
        where: {
          patientId,
          orderedByProviderId: providerId,
          status: { notIn: [LabOrderStatus.COMPLETED, LabOrderStatus.CANCELLED] }
        }
      })
    ]);

    if (otherActiveAppts === 0 && openEncounters === 0 && pendingLabs === 0) {
      await tx.careAssignment.updateMany({
        where: {
          patientId,
          staffId: providerStaffId,
          role: CareAssignmentRole.CONSULTING_DOCTOR,
          isActive: true
        },
        data: { isActive: false, endedAt: new Date() }
      });
    }
  }

  async confirmAppointment(actor: AuthenticatedUser, id: string, requestId: string) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id },
      include: { patient: true, provider: true }
    });
    if (!appt) throw new NotFoundError('Appointment not found');

    if (actor.role === UserRole.DOCTOR && appt.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Cannot confirm another provider appointment');
    } else if (actor.role !== UserRole.RECEPTIONIST && actor.role !== UserRole.DOCTOR) {
      throw new ForbiddenError('Only receptionists or the assigned doctor can confirm appointments');
    }

    if (appt.status === AppointmentStatus.CONFIRMED) {
      return appt;
    }
    if (appt.status !== AppointmentStatus.SCHEDULED) {
      throw new ConflictError(
        `Cannot confirm appointment in status ${appt.status}`,
        'INVALID_WORKFLOW_TRANSITION'
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id },
        data: { status: AppointmentStatus.CONFIRMED }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'APPOINTMENT_CONFIRM',
          resourceType: 'APPOINTMENT',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      await createInAppNotification(tx, {
        userId: appt.patient.userId,
        subject: 'Appointment Confirmed',
        bodyPreview: `Your appointment on ${appt.startAt.toISOString()} has been confirmed.`
      });
      return updated;
    });
  }

  async cancelAppointment(
    actor: AuthenticatedUser,
    id: string,
    reason: string | undefined,
    requestId: string
  ) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id },
      include: { patient: true, provider: true }
    });
    if (!appt) throw new NotFoundError('Appointment not found');

    if (actor.role === UserRole.PATIENT && appt.patientId !== actor.patientId) {
      throw new ForbiddenError('Cannot cancel another patient appointment');
    } else if (actor.role === UserRole.DOCTOR && appt.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Cannot cancel another provider appointment');
    } else if (
      actor.role !== UserRole.PATIENT &&
      actor.role !== UserRole.RECEPTIONIST &&
      actor.role !== UserRole.DOCTOR
    ) {
      throw new ForbiddenError('Role is not authorized to cancel appointments');
    }

    if (appt.status === AppointmentStatus.CANCELLED) {
      return appt; // Safe idempotent retry
    }
    if (appt.status !== AppointmentStatus.SCHEDULED && appt.status !== AppointmentStatus.CONFIRMED) {
      throw new ConflictError(
        `Cannot cancel appointment in status ${appt.status}`,
        'INVALID_WORKFLOW_TRANSITION'
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id },
        data: {
          status: AppointmentStatus.CANCELLED,
          cancellationReason: reason?.trim() ?? 'Cancelled by user'
        }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'APPOINTMENT_CANCEL',
          resourceType: 'APPOINTMENT',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );

      await createInAppNotification(tx, {
        userId: appt.patient.userId,
        subject: 'Appointment Cancelled',
        bodyPreview: `Your appointment on ${appt.startAt.toISOString()} has been cancelled.`
      });

      await this.revokeConsultingAssignmentIfUnused(tx, appt.patientId, appt.provider.staffId, appt.providerId);

      return updated;
    });
  }

  async rescheduleAppointment(
    actor: AuthenticatedUser,
    id: string,
    input: { startAt: string; endAt: string },
    requestId: string
  ) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id },
      include: {
        patient: true,
        provider: { include: { availabilities: { where: { isActive: true } }, staff: true } }
      }
    });
    if (!appt) throw new NotFoundError('Appointment not found');

    if (actor.role === UserRole.PATIENT && appt.patientId !== actor.patientId) {
      throw new ForbiddenError('Cannot reschedule another patient appointment');
    } else if (actor.role !== UserRole.PATIENT && actor.role !== UserRole.RECEPTIONIST) {
      throw new ForbiddenError('Role is not authorized to reschedule appointments');
    }

    if (appt.status !== AppointmentStatus.SCHEDULED && appt.status !== AppointmentStatus.CONFIRMED) {
      throw new ConflictError(
        `Cannot reschedule appointment in status ${appt.status}`,
        'INVALID_WORKFLOW_TRANSITION'
      );
    }

    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
      throw new BadRequestError('Invalid reschedule time range');
    }
    if (startAt <= new Date()) {
      throw new BadRequestError('Cannot reschedule an appointment into the past');
    }
    if (!isIntervalWithinAvailability(startAt, endAt, appt.provider.availabilities)) {
      throw new BadRequestError('New slot is outside provider availability', 'OUTSIDE_AVAILABILITY');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.appointment.update({
          where: { id },
          data: { startAt, endAt }
        });

        await auditService.record(
          {
            actorUserId: actor.userId,
            actorRole: actor.role,
            action: 'APPOINTMENT_RESCHEDULE',
            resourceType: 'APPOINTMENT',
            resourceId: id,
            outcome: AuditOutcome.ALLOW,
            requestId
          },
          { tx }
        );

        await createInAppNotification(tx, {
          userId: appt.patient.userId,
          subject: 'Appointment Rescheduled',
          bodyPreview: `Your appointment has been moved to ${startAt.toISOString()}.`
        });

        return updated;
      });
    } catch (err) {
      if (isExclusionConstraintError(err)) {
        throw new ConflictError('New slot conflicts with an existing booking', 'APPOINTMENT_CONFLICT');
      }
      throw err;
    }
  }

  async checkInAppointment(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.RECEPTIONIST && actor.role !== UserRole.NURSE) {
      throw new ForbiddenError('Only receptionists or nurses can check in patients');
    }
    const appt = await this.prisma.appointment.findUnique({
      where: { id },
      include: {
        provider: {
          select: {
            id: true,
            staffId: true,
            timezone: true,
            department: { select: { timezone: true } },
            staff: { select: { userId: true } }
          }
        },
        encounter: { select: { id: true, status: true } }
      }
    });
    if (!appt) throw new NotFoundError('Appointment not found');

    if (appt.status !== AppointmentStatus.SCHEDULED && appt.status !== AppointmentStatus.CONFIRMED) {
      throw new ConflictError(`Cannot check in appointment in status ${appt.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }

    const env = getEnv();
    if (env.NODE_ENV !== 'test' || process.env.ENFORCE_CHECKIN_WINDOW === 'true') {
      const tz = appt.provider.timezone || appt.provider.department?.timezone || DEFAULT_HOSPITAL_TIMEZONE;
      const nowLocal = DateTime.now().setZone(tz);
      const startLocal = DateTime.fromJSDate(appt.startAt, { zone: 'utc' }).setZone(tz);
      const endLocal = DateTime.fromJSDate(appt.endAt, { zone: 'utc' }).setZone(tz);

      if (nowLocal.toISODate() !== startLocal.toISODate()) {
        throw new ConflictError(
          `Check-in is only permitted on the scheduled appointment date (${startLocal.toFormat('dd LLL yyyy')}, ${tz}).`,
          'CHECKIN_WINDOW_INVALID'
        );
      }
      if (nowLocal < startLocal.minus({ hours: 2 })) {
        throw new ConflictError(
          `Check-in opens 2 hours before the appointment (${startLocal.minus({ hours: 2 }).toFormat('HH:mm')} ${tz}).`,
          'CHECKIN_WINDOW_INVALID'
        );
      }
      if (nowLocal > endLocal.plus({ hours: 2 })) {
        throw new ConflictError(
          `Check-in window has closed for this appointment (${startLocal.toFormat('dd LLL yyyy HH:mm')} ${tz}).`,
          'CHECKIN_WINDOW_INVALID'
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id },
        data: { status: AppointmentStatus.CHECKED_IN }
      });

      await tx.careAssignment.upsert({
        where: {
          patientId_staffId_role: {
            patientId: appt.patientId,
            staffId: appt.provider.staffId,
            role: CareAssignmentRole.CONSULTING_DOCTOR
          }
        },
        create: {
          patientId: appt.patientId,
          staffId: appt.provider.staffId,
          role: CareAssignmentRole.CONSULTING_DOCTOR,
          isActive: true
        },
        update: {
          isActive: true,
          endedAt: null
        }
      });

      const encounter =
        appt.encounter ??
        (await tx.encounter.create({
          data: {
            appointmentId: appt.id,
            patientId: appt.patientId,
            providerId: appt.providerId,
            status: EncounterStatus.OPEN,
            chiefComplaint: appt.reason
          },
          select: { id: true, status: true }
        }));

      await createInAppNotification(tx, {
        userId: appt.provider.staff.userId,
        subject: 'Patient Checked In',
        bodyPreview: `A patient has checked in for "${appt.reason}". Consultation is ready.`
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'APPOINTMENT_CHECK_IN',
          resourceType: 'APPOINTMENT',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId,
          reasonCode: 'AUTO_CONSULTING_CARE_ASSIGNED'
        },
        { tx }
      );
      return { ...updated, encounter };
    });
  }

  async markNoShow(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.RECEPTIONIST && actor.role !== UserRole.DOCTOR) {
      throw new ForbiddenError('Only receptionists or doctors can mark no-show');
    }
    const appt = await this.prisma.appointment.findUnique({ where: { id }, include: { provider: true } });
    if (!appt) throw new NotFoundError('Appointment not found');

    if (actor.role === UserRole.DOCTOR && appt.provider.staffId !== actor.staffId) {
      throw new ForbiddenError('Cannot update another provider appointment');
    }
    if (appt.status !== AppointmentStatus.SCHEDULED && appt.status !== AppointmentStatus.CONFIRMED) {
      throw new ConflictError(`Cannot mark no-show in status ${appt.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.update({
        where: { id },
        data: { status: AppointmentStatus.NO_SHOW }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'APPOINTMENT_NO_SHOW',
          resourceType: 'APPOINTMENT',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      await this.revokeConsultingAssignmentIfUnused(tx, appt.patientId, appt.provider.staffId, appt.providerId);
      return updated;
    });
  }

  // --------------------------------------------------------------------------
  // WAITING LIST WORKFLOW
  // --------------------------------------------------------------------------
  async listWaitlist(actor: AuthenticatedUser, page: number, limit: number) {
    const skip = (page - 1) * limit;
    const where: Prisma.WaitlistWhereInput = {};
    if (actor.role === UserRole.PATIENT) {
      where.patientId = actor.patientId ?? '__none__';
    } else if (actor.role === UserRole.DOCTOR) {
      const prov = await this.prisma.provider.findUnique({ where: { staffId: actor.staffId ?? '__none__' } });
      where.providerId = prov?.id ?? '__none__';
    } else if (actor.role !== UserRole.RECEPTIONIST) {
      throw new ForbiddenError('Role is not authorized to view waitlist');
    }

    const [items, total] = await Promise.all([
      this.prisma.waitlist.findMany({
        where,
        orderBy: { createdAt: 'asc' }, // FIFO
        skip,
        take: limit,
        include: {
          patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
          provider: { select: { id: true, specialty: true, staff: { select: { firstName: true, lastName: true } } } }
        }
      }),
      this.prisma.waitlist.count({ where })
    ]);
    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async joinWaitlist(
    actor: AuthenticatedUser,
    input: { patientId?: string; providerId: string; preferredStart: string; preferredEnd: string; notes?: string },
    requestId: string
  ) {
    let targetPatientId: string;
    if (actor.role === UserRole.PATIENT) {
      if (!actor.patientId) throw new ForbiddenError('Patient profile required');
      targetPatientId = actor.patientId;
    } else if (actor.role === UserRole.RECEPTIONIST) {
      if (!input.patientId) throw new BadRequestError('patientId is required');
      targetPatientId = input.patientId;
    } else {
      throw new ForbiddenError('Not authorized to create waitlist entry');
    }

    const start = new Date(input.preferredStart);
    const end = new Date(input.preferredEnd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new BadRequestError('Invalid preferred time range');
    }

    const existingActive = await this.prisma.waitlist.findFirst({
      where: {
        patientId: targetPatientId,
        providerId: input.providerId,
        status: { in: [WaitlistStatus.WAITING, WaitlistStatus.OFFERED] }
      }
    });
    if (existingActive) {
      throw new ConflictError('Patient already has an active waitlist entry for this provider');
    }

    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.waitlist.create({
        data: {
          patientId: targetPatientId,
          providerId: input.providerId,
          preferredStart: start,
          preferredEnd: end,
          status: WaitlistStatus.WAITING,
          notes: input.notes?.trim()
        }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'WAITLIST_JOIN',
          resourceType: 'WAITLIST',
          resourceId: entry.id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return entry;
    });
  }

  async cancelWaitlist(actor: AuthenticatedUser, id: string, requestId: string) {
    const entry = await this.prisma.waitlist.findUnique({ where: { id } });
    if (!entry) throw new NotFoundError('Waitlist entry not found');

    if (actor.role === UserRole.PATIENT && entry.patientId !== actor.patientId) {
      throw new ForbiddenError('Cannot cancel another patient waitlist entry');
    } else if (actor.role !== UserRole.PATIENT && actor.role !== UserRole.RECEPTIONIST) {
      throw new ForbiddenError('Not authorized to cancel waitlist entry');
    }

    if (entry.status !== WaitlistStatus.WAITING && entry.status !== WaitlistStatus.OFFERED) {
      throw new ConflictError(`Cannot cancel waitlist entry in status ${entry.status}`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.waitlist.update({
        where: { id },
        data: { status: WaitlistStatus.CANCELLED }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'WAITLIST_CANCEL',
          resourceType: 'WAITLIST',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }

  async offerWaitlistSlot(
    actor: AuthenticatedUser,
    id: string,
    input: { preferredStart?: string; preferredEnd?: string; offerExpiresAt?: string },
    requestId: string
  ) {
    if (actor.role !== UserRole.RECEPTIONIST) {
      throw new ForbiddenError('Only receptionists can offer waitlist slots');
    }

    const entry = await this.prisma.waitlist.findUnique({ where: { id }, include: { patient: true } });
    if (!entry) throw new NotFoundError('Waitlist entry not found');
    if (entry.status !== WaitlistStatus.WAITING) {
      throw new ConflictError(`Cannot offer slot for waitlist entry in status ${entry.status}`);
    }

    const expiresAt = input.offerExpiresAt
      ? new Date(input.offerExpiresAt)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
      throw new BadRequestError('offerExpiresAt must be in the future');
    }

    const preferredStart = input.preferredStart ? new Date(input.preferredStart) : entry.preferredStart;
    const preferredEnd = input.preferredEnd ? new Date(input.preferredEnd) : entry.preferredEnd;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.waitlist.update({
        where: { id },
        data: {
          status: WaitlistStatus.OFFERED,
          preferredStart,
          preferredEnd,
          offerExpiresAt: expiresAt
        }
      });
      await createInAppNotification(tx, {
        userId: entry.patient.userId,
        subject: 'Waitlist Slot Offered',
        bodyPreview: `An appointment slot is available for ${preferredStart.toISOString()}.`
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'WAITLIST_OFFER',
          resourceType: 'WAITLIST',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }

  async acceptWaitlistOffer(actor: AuthenticatedUser, id: string, requestId: string) {
    const entry = await this.prisma.waitlist.findUnique({ where: { id }, include: { patient: true } });
    if (!entry) throw new NotFoundError('Waitlist entry not found');

    if (actor.role !== UserRole.PATIENT || entry.patientId !== actor.patientId) {
      throw new ForbiddenError('Only the offered patient can accept this waitlist offer');
    }
    if (entry.status !== WaitlistStatus.OFFERED) {
      throw new ConflictError(`Waitlist entry is not in OFFERED status (${entry.status})`);
    }
    if (entry.offerExpiresAt && entry.offerExpiresAt <= new Date()) {
      await this.prisma.waitlist.update({ where: { id }, data: { status: WaitlistStatus.EXPIRED } });
      throw new ConflictError('Waitlist offer has expired', 'WAITLIST_OFFER_EXPIRED');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.waitlist.updateMany({
          where: { id, status: WaitlistStatus.OFFERED },
          data: { status: WaitlistStatus.BOOKED }
        });
        if (claimed.count === 0) {
          throw new ConflictError('Waitlist offer already claimed or expired');
        }

        const appointment = await tx.appointment.create({
          data: {
            patientId: entry.patientId,
            providerId: entry.providerId,
            startAt: entry.preferredStart,
            endAt: entry.preferredEnd,
            status: AppointmentStatus.SCHEDULED,
            reason: entry.notes ?? 'Booked from waitlist offer'
          }
        });

        await auditService.record(
          {
            actorUserId: actor.userId,
            actorRole: actor.role,
            action: 'WAITLIST_ACCEPT',
            resourceType: 'WAITLIST',
            resourceId: id,
            outcome: AuditOutcome.ALLOW,
            requestId
          },
          { tx }
        );

        return { waitlistId: id, appointment };
      });
    } catch (err) {
      if (isExclusionConstraintError(err)) {
        throw new ConflictError('Offered slot is no longer available', 'APPOINTMENT_CONFLICT');
      }
      throw err;
    }
  }
}

export const appointmentsService = new AppointmentsService();
