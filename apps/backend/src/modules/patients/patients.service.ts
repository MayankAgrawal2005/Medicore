import { UserRole } from '@prisma/client';
import { PrismaClient } from '@prisma/client';
import { getPrisma } from '../../config/prisma';
import { AuthenticatedUser } from '../../middleware/authenticate';
import { ForbiddenError, NotFoundError } from '../../utils/errors';
import { authorizationPolicy } from '../authorization/policy.service';

export class PatientsService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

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
        emergencyContactName: true,
        bloodGroup: true,
        isActive: true,
        createdAt: true,
        updatedAt: true
      }
    });

    if (!patient) {
      throw new NotFoundError('Patient profile not found');
    }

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

    if (!patient) {
      throw new NotFoundError('Patient not found');
    }

    return { accessLevel: level, patient };
  }

  async getClinicalSummary(actor: AuthenticatedUser, patientId: string, requestId: string) {
    // 1. Check patient exists first (without leaking clinical data) or authorize first to prevent IDOR enumeration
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
            diagnoses: {
              select: {
                id: true,
                icd10Code: true,
                description: true,
                isPrimary: true,
                diagnosedAt: true
              }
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
              select: {
                id: true,
                status: true,
                issuedAt: true,
                items: {
                  select: {
                    id: true,
                    medicationName: true,
                    dosage: true,
                    frequency: true,
                    durationDays: true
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
            labTest: {
              select: {
                code: true,
                name: true,
                unit: true,
                referenceRange: true
              }
            },
            results: {
              select: {
                id: true,
                resultValue: true,
                unit: true,
                isAbnormal: true,
                reportedAt: true
              }
            }
          }
        }
      }
    });

    if (!patient) {
      throw new NotFoundError('Patient not found');
    }

    return patient;
  }
}

export const patientsService = new PatientsService();
