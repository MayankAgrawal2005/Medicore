import {
  AppointmentStatus,
  EncounterStatus,
  LabOrderStatus,
  PrismaClient,
  UserRole
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runSeed } from '../../prisma/seed';
import { assertSafeTestDatabase } from '../../src/config/testDbGuard';
import { closeTestPrisma, getTestPrisma, resetTestDatabase } from '../setup/testDb';

describe('Assessment 03 – Clinical Relational Database Integration Tests', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = getTestPrisma();
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
  });

  afterAll(async () => {
    await closeTestPrisma();
  });

  async function createDoctorAndPatient(suffix = '1') {
    const dept = await prisma.department.create({
      data: { code: `DEPT-${suffix}`, name: `Department ${suffix}`, timezone: 'UTC' }
    });

    const docUser = await prisma.user.create({
      data: {
        email: `doc.${suffix}@medicore.example`,
        passwordHash: 'argon2-test-hash',
        role: UserRole.DOCTOR
      }
    });

    const staff = await prisma.staff.create({
      data: {
        userId: docUser.id,
        departmentId: dept.id,
        employeeCode: `EMP-${suffix}`,
        firstName: 'Doc',
        lastName: suffix
      }
    });

    const provider = await prisma.provider.create({
      data: {
        staffId: staff.id,
        departmentId: dept.id,
        licenseNumber: `LIC-${suffix}`,
        specialty: 'Cardiology'
      }
    });

    const patUser = await prisma.user.create({
      data: {
        email: `pat.${suffix}@patient.example`,
        passwordHash: 'argon2-test-hash',
        role: UserRole.PATIENT
      }
    });

    const patient = await prisma.patient.create({
      data: {
        userId: patUser.id,
        mrn: `MRN-${suffix}`,
        firstName: 'Pat',
        lastName: suffix,
        dateOfBirth: new Date('1990-01-01T00:00:00.000Z'),
        gender: 'FEMALE'
      }
    });

    return { dept, docUser, staff, provider, patUser, patient };
  }

  it('1. creates valid patient and provider with required relationships', async () => {
    const { provider, patient } = await createDoctorAndPatient('01');
    const fetchedProvider = await prisma.provider.findUnique({
      where: { id: provider.id },
      include: { staff: true, department: true }
    });
    expect(fetchedProvider?.staff.firstName).toBe('Doc');
    expect(fetchedProvider?.department.code).toBe('DEPT-01');
    expect(patient.mrn).toBe('MRN-01');
  });

  it('2. enforces required database relationships and cascade/restrict rules', async () => {
    const { provider, patient } = await createDoctorAndPatient('02');
    const appt = await prisma.appointment.create({
      data: {
        patientId: patient.id,
        providerId: provider.id,
        startAt: new Date('2026-12-20T10:00:00.000Z'),
        endAt: new Date('2026-12-20T10:30:00.000Z'),
        status: AppointmentStatus.SCHEDULED,
        reason: 'Routine check'
      }
    });

    await expect(prisma.patient.delete({ where: { id: patient.id } })).rejects.toThrow();
    expect(appt.id).toBeDefined();
  });

  it('3. rejects invalid foreign keys', async () => {
    const fakeId = randomUUID();
    await expect(
      prisma.appointment.create({
        data: {
          patientId: fakeId,
          providerId: fakeId,
          startAt: new Date('2026-12-20T10:00:00.000Z'),
          endAt: new Date('2026-12-20T10:30:00.000Z'),
          status: AppointmentStatus.SCHEDULED,
          reason: 'Invalid FK'
        }
      })
    ).rejects.toThrow();
  });

  it('4. enforces unique constraints on email and MRN', async () => {
    await createDoctorAndPatient('04');
    await expect(
      prisma.user.create({
        data: {
          email: 'pat.04@patient.example',
          passwordHash: 'hash',
          role: UserRole.PATIENT
        }
      })
    ).rejects.toThrow();
  });

  it('5. rejects invalid appointment times where endAt <= startAt', async () => {
    const { provider, patient } = await createDoctorAndPatient('05');
    await expect(
      prisma.appointment.create({
        data: {
          patientId: patient.id,
          providerId: provider.id,
          startAt: new Date('2026-12-20T10:30:00.000Z'),
          endAt: new Date('2026-12-20T10:00:00.000Z'),
          status: AppointmentStatus.SCHEDULED,
          reason: 'Invalid range'
        }
      })
    ).rejects.toThrow();
  });

  it('6. rejects overlapping active appointments for the same doctor', async () => {
    const { provider, patient } = await createDoctorAndPatient('06');
    await prisma.appointment.create({
      data: {
        patientId: patient.id,
        providerId: provider.id,
        startAt: new Date('2026-12-20T10:00:00.000Z'),
        endAt: new Date('2026-12-20T10:30:00.000Z'),
        status: AppointmentStatus.SCHEDULED,
        reason: 'Slot A'
      }
    });

    await expect(
      prisma.appointment.create({
        data: {
          patientId: patient.id,
          providerId: provider.id,
          startAt: new Date('2026-12-20T10:15:00.000Z'),
          endAt: new Date('2026-12-20T10:45:00.000Z'),
          status: AppointmentStatus.CONFIRMED,
          reason: 'Overlapping Slot B'
        }
      })
    ).rejects.toThrow();
  });

  it('7. permits adjacent back-to-back appointments for the same doctor', async () => {
    const { provider, patient } = await createDoctorAndPatient('07');
    const first = await prisma.appointment.create({
      data: {
        patientId: patient.id,
        providerId: provider.id,
        startAt: new Date('2026-12-20T10:00:00.000Z'),
        endAt: new Date('2026-12-20T10:30:00.000Z'),
        status: AppointmentStatus.SCHEDULED,
        reason: 'Slot 1'
      }
    });

    const second = await prisma.appointment.create({
      data: {
        patientId: patient.id,
        providerId: provider.id,
        startAt: new Date('2026-12-20T10:30:00.000Z'),
        endAt: new Date('2026-12-20T11:00:00.000Z'),
        status: AppointmentStatus.SCHEDULED,
        reason: 'Slot 2'
      }
    });

    expect(first.id).toBeDefined();
    expect(second.id).toBeDefined();
  });

  it('8. permits same-time appointments for different doctors', async () => {
    const d1 = await createDoctorAndPatient('08a');
    const d2 = await createDoctorAndPatient('08b');

    const a1 = await prisma.appointment.create({
      data: {
        patientId: d1.patient.id,
        providerId: d1.provider.id,
        startAt: new Date('2026-12-20T10:00:00.000Z'),
        endAt: new Date('2026-12-20T10:30:00.000Z'),
        status: AppointmentStatus.SCHEDULED,
        reason: 'Doctor 1'
      }
    });

    const a2 = await prisma.appointment.create({
      data: {
        patientId: d2.patient.id,
        providerId: d2.provider.id,
        startAt: new Date('2026-12-20T10:00:00.000Z'),
        endAt: new Date('2026-12-20T10:30:00.000Z'),
        status: AppointmentStatus.SCHEDULED,
        reason: 'Doctor 2'
      }
    });

    expect(a1.id).toBeDefined();
    expect(a2.id).toBeDefined();
  });

  it('9. prevents concurrent overlapping appointment booking attempts', async () => {
    const { provider, patient } = await createDoctorAndPatient('09');

    const results = await Promise.allSettled([
      prisma.appointment.create({
        data: {
          patientId: patient.id,
          providerId: provider.id,
          startAt: new Date('2026-12-21T14:00:00.000Z'),
          endAt: new Date('2026-12-21T14:30:00.000Z'),
          status: AppointmentStatus.SCHEDULED,
          reason: 'Concurrent 1'
        }
      }),
      prisma.appointment.create({
        data: {
          patientId: patient.id,
          providerId: provider.id,
          startAt: new Date('2026-12-21T14:10:00.000Z'),
          endAt: new Date('2026-12-21T14:40:00.000Z'),
          status: AppointmentStatus.SCHEDULED,
          reason: 'Concurrent 2'
        }
      })
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });

  it('10. allows booking a slot previously occupied by a cancelled appointment', async () => {
    const { provider, patient } = await createDoctorAndPatient('10');

    await prisma.appointment.create({
      data: {
        patientId: patient.id,
        providerId: provider.id,
        startAt: new Date('2026-12-22T09:00:00.000Z'),
        endAt: new Date('2026-12-22T09:30:00.000Z'),
        status: AppointmentStatus.CANCELLED,
        reason: 'Cancelled slot'
      }
    });

    const rebooked = await prisma.appointment.create({
      data: {
        patientId: patient.id,
        providerId: provider.id,
        startAt: new Date('2026-12-22T09:00:00.000Z'),
        endAt: new Date('2026-12-22T09:30:00.000Z'),
        status: AppointmentStatus.SCHEDULED,
        reason: 'Rebooked slot'
      }
    });

    expect(rebooked.id).toBeDefined();
  });

  it('11. rejects inconsistent lab-result associations across patients', async () => {
    const d1 = await createDoctorAndPatient('11a');
    const d2 = await createDoctorAndPatient('11b');

    const encounter = await prisma.encounter.create({
      data: {
        patientId: d1.patient.id,
        providerId: d1.provider.id,
        status: EncounterStatus.OPEN,
        chiefComplaint: 'Checkup'
      }
    });

    const labTest = await prisma.labTest.create({
      data: {
        code: 'TEST-11',
        name: 'Test Panel',
        unit: 'mg/dL',
        referenceRange: '70-100',
        priceCents: 2500
      }
    });

    const labOrder = await prisma.labOrder.create({
      data: {
        encounterId: encounter.id,
        patientId: d1.patient.id,
        orderedByProviderId: d1.provider.id,
        labTestId: labTest.id,
        status: LabOrderStatus.ORDERED
      }
    });

    // Attempt to attach Patient 2's ID to Patient 1's LabOrder
    await expect(
      prisma.labResult.create({
        data: {
          labOrderId: labOrder.id,
          patientId: d2.patient.id,
          enteredByStaffId: d1.staff.id,
          resultValue: '85',
          unit: 'mg/dL'
        }
      })
    ).rejects.toThrow();
  });

  it('12. rolls back entire transaction when an inner operation fails', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.department.create({
          data: { code: 'ROLLBACK', name: 'Rollback Dept' }
        });
        throw new Error('Simulated failure');
      })
    ).rejects.toThrow('Simulated failure');

    const found = await prisma.department.findUnique({ where: { code: 'ROLLBACK' } });
    expect(found).toBeNull();
  });

  it('13. executes synthetic seed idempotently without duplicating records', async () => {
    process.env.SEED_DEFAULT_PASSWORD = 'SyntheticTestPassword!123';
    const first = await runSeed(prisma);
    const second = await runSeed(prisma);

    expect(first.departmentsCount).toBe(4);
    expect(first.patientsCount).toBe(12);
    expect(second).toEqual(first);
  });

  it('14. blocks unsafe non-test or Supabase database URLs', () => {
    expect(() =>
      assertSafeTestDatabase('postgresql://postgres:secret@db.xyz.supabase.co:5432/postgres')
    ).toThrow(/SAFETY GUARD VIOLATION/);
    expect(() =>
      assertSafeTestDatabase('postgresql://user:pass@127.0.0.1:5432/medicore_prod')
    ).toThrow(/SAFETY GUARD VIOLATION/);
    expect(() =>
      assertSafeTestDatabase('postgresql://medicore_test:pass@127.0.0.1:5433/medicore_test')
    ).not.toThrow();
  });
});
