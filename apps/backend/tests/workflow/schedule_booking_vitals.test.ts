import { AppointmentStatus, PrismaClient, UserRole } from '@prisma/client';
import { DateTime } from 'luxon';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { auditService } from '../../src/modules/audit/audit.service';
import { AppointmentsService } from '../../src/modules/appointments/appointments.service';
import { OrganizationService } from '../../src/modules/organization/organization.service';

describe('Doctor Availability, Leave & IST Slot Workflow (Mocked Prisma)', () => {
  const doctorActor = {
    userId: 'user-doc-1',
    role: UserRole.DOCTOR,
    staffId: 'staff-doc-1',
    patientId: null
  };

  const patientActor = {
    userId: 'user-pat-1',
    role: UserRole.PATIENT,
    staffId: null,
    patientId: 'pat-1'
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('generates 03:30–11:30 UTC slots for 09:00–17:00 Asia/Kolkata availability', async () => {
    // Pick a future Monday in Asia/Kolkata
    let futureMonday = DateTime.now().setZone('Asia/Kolkata').plus({ days: 7 }).startOf('day');
    while (futureMonday.weekday !== 1) {
      futureMonday = futureMonday.plus({ days: 1 });
    }
    const dateIso = futureMonday.toISODate()!;

    const prismaMock = {
      provider: {
        findUnique: vi.fn(async () => ({
          id: 'prov-1',
          staffId: 'staff-doc-1',
          timezone: 'Asia/Kolkata',
          consultationMinutes: 30,
          isAcceptingPatients: true,
          staff: { isActive: true },
          availabilities: [
            {
              id: 'av-1',
              providerId: 'prov-1',
              dayOfWeek: 1,
              startTime: '09:00',
              endTime: '17:00',
              timezone: 'Asia/Kolkata',
              isActive: true
            }
          ]
        }))
      },
      providerLeave: {
        findUnique: vi.fn(async () => null)
      },
      appointment: {
        findMany: vi.fn(async () => [])
      }
    } as unknown as PrismaClient;

    const orgService = new OrganizationService(prismaMock);
    const result = await orgService.getAvailableSlots('prov-1', dateIso);

    expect(result.timezone).toBe('Asia/Kolkata');
    expect(result.consultationMinutes).toBe(30);
    expect(result.isOnLeave).toBe(false);
    expect(result.slots.length).toBe(16);

    const firstStartIst = DateTime.fromISO(result.slots[0].startAt, { zone: 'utc' }).setZone('Asia/Kolkata');
    const lastEndIst = DateTime.fromISO(result.slots[result.slots.length - 1].endAt, { zone: 'utc' }).setZone('Asia/Kolkata');

    expect(firstStartIst.toFormat('HH:mm')).toBe('09:00');
    expect(lastEndIst.toFormat('HH:mm')).toBe('17:00');

    // Verify UTC shift is exactly -05:30 (03:30 UTC to 11:30 UTC)
    const firstStartUtc = DateTime.fromISO(result.slots[0].startAt, { zone: 'utc' });
    const lastEndUtc = DateTime.fromISO(result.slots[result.slots.length - 1].endAt, { zone: 'utc' });
    expect(firstStartUtc.toFormat('HH:mm')).toBe('03:30');
    expect(lastEndUtc.toFormat('HH:mm')).toBe('11:30');
  });

  it('rejects overlapping or duplicate availability periods on the same day', async () => {
    vi.spyOn(auditService, 'record').mockResolvedValue(undefined as never);

    const prismaMock = {
      provider: {
        findUnique: vi.fn(async () => ({
          id: 'prov-1',
          staffId: 'staff-doc-1',
          timezone: 'Asia/Kolkata'
        }))
      },
      providerAvailability: {
        findMany: vi.fn(async () => [
          {
            id: 'av-existing',
            providerId: 'prov-1',
            dayOfWeek: 1,
            startTime: '09:00',
            endTime: '13:00',
            timezone: 'Asia/Kolkata',
            isActive: true
          }
        ])
      }
    } as unknown as PrismaClient;

    const orgService = new OrganizationService(prismaMock);
    await expect(
      orgService.createAvailability(
        doctorActor,
        'prov-1',
        { dayOfWeek: 1, startTime: '12:00', endTime: '15:00' },
        'req-1'
      )
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT'
    });
  });

  it('warns on updateAvailability when existing appointments conflict without cancelling them', async () => {
    vi.spyOn(auditService, 'record').mockResolvedValue(undefined as never);
    const apptCancelMock = vi.fn();

    // Pick a future Monday 10:00-10:30 IST
    let futureMonday = DateTime.now().setZone('Asia/Kolkata').plus({ days: 7 }).startOf('day');
    while (futureMonday.weekday !== 1) {
      futureMonday = futureMonday.plus({ days: 1 });
    }
    const apptStart = futureMonday.set({ hour: 10, minute: 0 }).toUTC().toJSDate();
    const apptEnd = futureMonday.set({ hour: 10, minute: 30 }).toUTC().toJSDate();

    const prismaMock = {
      provider: {
        findUnique: vi.fn(async () => ({
          id: 'prov-1',
          staffId: 'staff-doc-1',
          timezone: 'Asia/Kolkata'
        }))
      },
      providerAvailability: {
        findFirst: vi.fn(async () => ({
          id: 'av-1',
          providerId: 'prov-1',
          dayOfWeek: 1,
          startTime: '09:00',
          endTime: '17:00',
          timezone: 'Asia/Kolkata',
          isActive: true
        })),
        findMany: vi.fn(async () => [])
      },
      appointment: {
        findMany: vi.fn(async () => [
          { id: 'appt-1', startAt: apptStart, endAt: apptEnd, status: AppointmentStatus.CONFIRMED }
        ]),
        update: apptCancelMock,
        updateMany: apptCancelMock
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          providerAvailability: {
            update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
              id: 'av-1',
              providerId: 'prov-1',
              dayOfWeek: 1,
              ...data
            }))
          }
        })
      )
    } as unknown as PrismaClient;

    const orgService = new OrganizationService(prismaMock);
    const updated = await orgService.updateAvailability(
      doctorActor,
      'prov-1',
      'av-1',
      { isActive: false },
      'req-2'
    );

    expect(updated.conflictingAppointmentsCount).toBe(1);
    expect(updated.warning).toContain('preserved');
    expect(apptCancelMock).not.toHaveBeenCalled();
  });

  it('blocks slots and appointment creation when a provider is on leave for that date', async () => {
    vi.spyOn(auditService, 'record').mockResolvedValue(undefined as never);

    let futureMonday = DateTime.now().setZone('Asia/Kolkata').plus({ days: 7 }).startOf('day');
    while (futureMonday.weekday !== 1) {
      futureMonday = futureMonday.plus({ days: 1 });
    }
    const leaveDate = futureMonday.toISODate()!;
    const slotStart = futureMonday.set({ hour: 10, minute: 0 }).toUTC().toISO()!;
    const slotEnd = futureMonday.set({ hour: 10, minute: 30 }).toUTC().toISO()!;

    const leaveRecord = {
      id: 'leave-1',
      providerId: 'prov-1',
      leaveDate,
      reason: 'Conference'
    };

    const prismaMock = {
      patient: {
        findUnique: vi.fn(async () => ({ id: 'pat-1', isActive: true }))
      },
      provider: {
        findUnique: vi.fn(async () => ({
          id: 'prov-1',
          staffId: 'staff-doc-1',
          timezone: 'Asia/Kolkata',
          consultationMinutes: 30,
          isAcceptingPatients: true,
          staff: { isActive: true },
          availabilities: [
            {
              id: 'av-1',
              providerId: 'prov-1',
              dayOfWeek: 1,
              startTime: '09:00',
              endTime: '17:00',
              timezone: 'Asia/Kolkata',
              isActive: true
            }
          ]
        }))
      },
      providerLeave: {
        findUnique: vi.fn(async () => leaveRecord)
      },
      appointment: {
        findMany: vi.fn(async () => [])
      }
    } as unknown as PrismaClient;

    const orgService = new OrganizationService(prismaMock);
    const slotsResp = await orgService.getAvailableSlots('prov-1', leaveDate);
    expect(slotsResp.isOnLeave).toBe(true);
    expect(slotsResp.slots).toEqual([]);

    const apptService = new AppointmentsService(prismaMock);
    await expect(
      apptService.createAppointment(
        patientActor,
        {
          providerId: 'prov-1',
          startAt: slotStart,
          endAt: slotEnd,
          reason: 'Routine checkup'
        },
        'req-3'
      )
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'PROVIDER_ON_LEAVE'
    });
  });
});
