import { AuditOutcome, Prisma, PrismaClient, PrescriptionStatus, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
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

export class PatientsService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async listPatients(actor: AuthenticatedUser, page: number, limit: number, search?: string) {
    const skip = (page - 1) * limit;
    const searchFilter: Prisma.PatientWhereInput = search
      ? {
          OR: [
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
            { mrn: { contains: search, mode: 'insensitive' } }
          ]
        }
      : {};

    let scopeFilter: Prisma.PatientWhereInput;
    const minimalSelect =
      actor.role === UserRole.RECEPTIONIST ||
      actor.role === UserRole.BILLING_OFFICER ||
      actor.role === UserRole.LAB_TECHNICIAN;

    if (actor.role === UserRole.PATIENT) {
      scopeFilter = { id: actor.patientId ?? '__none__' };
    } else if (actor.role === UserRole.DOCTOR || actor.role === UserRole.NURSE) {
      scopeFilter = {
        careAssignments: {
          some: { staffId: actor.staffId ?? '__none__', isActive: true }
        }
      };
    } else if (actor.role === UserRole.LAB_TECHNICIAN) {
      scopeFilter = {
        labOrders: { some: {} }
      };
    } else if (actor.role === UserRole.RECEPTIONIST || actor.role === UserRole.BILLING_OFFICER) {
      scopeFilter = {};
    } else {
      throw new ForbiddenError('Role is not permitted to browse patient directory');
    }

    const where: Prisma.PatientWhereInput = { AND: [scopeFilter, searchFilter] };

    const [items, total] = await Promise.all([
      this.prisma.patient.findMany({
        where,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        skip,
        take: limit,
        select: minimalSelect
          ? {
              id: true,
              mrn: true,
              firstName: true,
              lastName: true,
              dateOfBirth: true,
              gender: true,
              isActive: true
            }
          : {
              id: true,
              mrn: true,
              firstName: true,
              lastName: true,
              dateOfBirth: true,
              gender: true,
              phone: true,
              bloodGroup: true,
              isActive: true
            }
      }),
      this.prisma.patient.count({ where })
    ]);

    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async registerPatientByReceptionist(
    actor: AuthenticatedUser,
    input: {
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      dateOfBirth: string;
      gender: string;
      phone?: string;
      emergencyContactName?: string;
      bloodGroup?: string;
    },
    requestId: string
  ) {
    if (actor.role !== UserRole.RECEPTIONIST) {
      throw new ForbiddenError('Only receptionists can perform assisted patient registration');
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const dob = new Date(input.dateOfBirth);
    if (Number.isNaN(dob.getTime())) {
      throw new BadRequestError('Invalid dateOfBirth');
    }

    const existing = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) throw new ConflictError('Email already exists');

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1
    });

    const mrn = `MRN-${randomUUID().slice(0, 8).toUpperCase()}`;

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { email: normalizedEmail, passwordHash, role: UserRole.PATIENT, isActive: true },
        select: { id: true, email: true, role: true, isActive: true }
      });
      const patient = await tx.patient.create({
        data: {
          userId: user.id,
          mrn,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          dateOfBirth: dob,
          gender: input.gender.trim(),
          phone: input.phone?.trim(),
          emergencyContactName: input.emergencyContactName?.trim(),
          bloodGroup: input.bloodGroup?.trim()
        }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PATIENT_REGISTER_ASSISTED',
          resourceType: 'PATIENT',
          resourceId: patient.id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );

      return { user, patient };
    });
  }

  async updatePatientDemographics(
    actor: AuthenticatedUser,
    patientId: string,
    input: {
      firstName?: string;
      lastName?: string;
      dateOfBirth?: string;
      gender?: string;
      phone?: string;
      address?: string;
      emergencyContactName?: string;
      emergencyContactPhone?: string;
      emergencyContactRelation?: string;
      bloodGroup?: string;
    },
    requestId: string
  ) {
    if (actor.role === UserRole.PATIENT) {
      if (actor.patientId !== patientId) {
        throw new ForbiddenError('Cannot update another patient profile');
      }
    } else if (actor.role !== UserRole.RECEPTIONIST) {
      throw new ForbiddenError('Not authorized to update patient demographics');
    }

    const existing = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!existing) throw new NotFoundError('Patient not found');

    let parsedDob: Date | undefined;
    if (input.dateOfBirth) {
      parsedDob = new Date(input.dateOfBirth);
      if (Number.isNaN(parsedDob.getTime())) {
        throw new BadRequestError('Invalid dateOfBirth');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.patient.update({
        where: { id: patientId },
        data: {
          firstName: input.firstName?.trim(),
          lastName: input.lastName?.trim(),
          dateOfBirth: parsedDob,
          gender: input.gender,
          phone: input.phone?.trim(),
          address: input.address?.trim(),
          emergencyContactName: input.emergencyContactName?.trim(),
          emergencyContactPhone: input.emergencyContactPhone?.trim(),
          emergencyContactRelation: input.emergencyContactRelation?.trim(),
          bloodGroup: input.bloodGroup?.trim()
        }
      });

      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PATIENT_PROFILE_UPDATE',
          resourceType: 'PATIENT',
          resourceId: patientId,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return updated;
    });
  }

  async getMyProfile(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.PATIENT || !actor.patientId) {
      throw new ForbiddenError('Only patient accounts have a personal patient profile');
    }

    const patient = await this.prisma.patient.findUnique({
      where: { id: actor.patientId },
      select: {
        id: true,
        mrn: true,
        firstName: true,
        lastName: true,
        dateOfBirth: true,
        gender: true,
        phone: true,
        address: true,
        emergencyContactName: true,
        emergencyContactPhone: true,
        emergencyContactRelation: true,
        bloodGroup: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        user: { select: { email: true } }
      }
    });

    if (!patient) throw new NotFoundError('Patient profile not found');
    return patient;
  }

  async getPatientById(actor: AuthenticatedUser, patientId: string, requestId: string) {
    const level = await authorizationPolicy.authorizePatientProfileRead(actor, patientId, requestId);

    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select:
        level === 'MINIMAL_DEMOGRAPHIC'
          ? {
              id: true,
              mrn: true,
              firstName: true,
              lastName: true,
              dateOfBirth: true,
              gender: true,
              isActive: true
            }
          : {
              id: true,
              mrn: true,
              firstName: true,
              lastName: true,
              dateOfBirth: true,
              gender: true,
              phone: true,
              emergencyContactName: true,
              bloodGroup: true,
              isActive: true,
              createdAt: true,
              updatedAt: true
            }
    });

    if (!patient) throw new NotFoundError('Patient not found');
    return { accessLevel: level, patient };
  }

  async getClinicalSummary(actor: AuthenticatedUser, patientId: string, requestId: string) {
    await authorizationPolicy.authorizeClinicalSummaryRead(actor, patientId, requestId);

    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: {
        id: true,
        mrn: true,
        firstName: true,
        lastName: true,
        dateOfBirth: true,
        bloodGroup: true,
        encounters: {
          orderBy: { startedAt: 'desc' },
          take: 10,
          select: {
            id: true,
            status: true,
            chiefComplaint: true,
            startedAt: true,
            endedAt: true,
            provider: {
              select: {
                id: true,
                specialty: true,
                department: { select: { id: true, name: true, code: true } },
                staff: { select: { firstName: true, lastName: true } }
              }
            },
            diagnoses: {
              select: { id: true, icd10Code: true, description: true, isPrimary: true, diagnosedAt: true }
            },
            vitals: {
              orderBy: { recordedAt: 'desc' },
              take: 3,
              select: {
                id: true,
                temperatureCelsius: true,
                systolicBp: true,
                diastolicBp: true,
                heartRateBpm: true,
                spo2Percent: true,
                recordedAt: true
              }
            },
            prescriptions: {
              where: { status: { not: PrescriptionStatus.DRAFT } },
              select: {
                id: true,
                status: true,
                issuedAt: true,
                items: {
                  select: {
                    id: true,
                    medicationName: true,
                    dosage: true,
                    route: true,
                    frequency: true,
                    durationDays: true,
                    quantity: true
                  }
                }
              }
            }
          }
        },
        labOrders: {
          orderBy: { orderedAt: 'desc' },
          take: 10,
          select: {
            id: true,
            status: true,
            orderedAt: true,
            labTest: { select: { code: true, name: true, unit: true, referenceRange: true } },
            results: {
              where: actor.role === UserRole.PATIENT ? { publishedAt: { not: null } } : undefined,
              select: { id: true, resultValue: true, unit: true, isAbnormal: true, reportedAt: true, publishedAt: true }
            }
          }
        }
      }
    });

    if (!patient) throw new NotFoundError('Patient not found');
    return patient;
  }

  async getPatientAppointments(actor: AuthenticatedUser, patientId: string, requestId: string) {
    await authorizationPolicy.authorizePatientProfileRead(actor, patientId, requestId);
    return this.prisma.appointment.findMany({
      where: { patientId },
      orderBy: { startAt: 'desc' },
      take: 50,
      include: {
        provider: {
          select: {
            id: true,
            specialty: true,
            timezone: true,
            staff: { select: { firstName: true, lastName: true } }
          }
        }
      }
    });
  }

  async getPatientEncounters(actor: AuthenticatedUser, patientId: string, requestId: string) {
    await authorizationPolicy.authorizeClinicalSummaryRead(actor, patientId, requestId);
    return this.prisma.encounter.findMany({
      where: { patientId },
      orderBy: { startedAt: 'desc' },
      take: 50,
      include: { diagnoses: true, vitals: true }
    });
  }

  async getPatientPrescriptions(actor: AuthenticatedUser, patientId: string, requestId: string) {
    await authorizationPolicy.authorizeClinicalSummaryRead(actor, patientId, requestId);
    return this.prisma.prescription.findMany({
      where: {
        encounter: { patientId },
        ...(actor.role === UserRole.PATIENT ? { status: { not: PrescriptionStatus.DRAFT } } : {})
      },
      orderBy: { issuedAt: 'desc' },
      take: 50,
      include: { items: true }
    });
  }

  async getPatientLabResults(actor: AuthenticatedUser, patientId: string, requestId: string) {
    await authorizationPolicy.authorizeClinicalSummaryRead(actor, patientId, requestId);
    return this.prisma.labResult.findMany({
      where: {
        patientId,
        ...(actor.role === UserRole.PATIENT ? { publishedAt: { not: null } } : {})
      },
      orderBy: { reportedAt: 'desc' },
      take: 50,
      include: {
        labOrder: {
          select: {
            id: true,
            status: true,
            labTest: { select: { code: true, name: true, unit: true, referenceRange: true } }
          }
        }
      }
    });
  }

  async getPatientInvoices(actor: AuthenticatedUser, patientId: string) {
    if (actor.role === UserRole.PATIENT && actor.patientId !== patientId) {
      throw new ForbiddenError('Cannot access another patient invoices');
    }
    if (actor.role !== UserRole.PATIENT && actor.role !== UserRole.BILLING_OFFICER) {
      throw new ForbiddenError('Not authorized to view patient invoices');
    }
    return this.prisma.invoice.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { items: true, payments: true }
    });
  }
}

export const patientsService = new PatientsService();
