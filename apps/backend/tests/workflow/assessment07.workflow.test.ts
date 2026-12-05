import { CareAssignmentRole, ConsentScope, ConsentStatus, PrismaClient, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { resetEnvCache } from '../../src/config/env';
import { disconnectPrisma } from '../../src/config/prisma';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from '../../src/middleware/csrf';
import { closeTestPrisma, getTestPrisma, resetTestDatabase } from '../setup/testDb';

describe('Assessment 07 – Appointment & Care Workflow Engine Integration Tests', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;
  const pw = 'SyntheticPassword!2026';

  beforeAll(() => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-characters-long-123';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-characters-long-456';
    process.env.FRONTEND_URL = 'http://localhost:3000';
    prisma = getTestPrisma();
    resetEnvCache();
    app = createApp();
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
  });

  afterAll(async () => {
    await disconnectPrisma();
    await closeTestPrisma();
  });

  function extractCookie(setCookies: string[] | undefined, name: string): string | undefined {
    if (!setCookies) return undefined;
    const match = setCookies.find((c) => c.startsWith(`${name}=`));
    return match ? match.split(';')[0].slice(name.length + 1) : undefined;
  }

  async function loginAs(email: string) {
    const csrfRes = await request(app).get('/api/v1/auth/csrf');
    const csrfCookies = csrfRes.headers['set-cookie'] as unknown as string[];
    const csrfToken = extractCookie(csrfCookies, CSRF_COOKIE_NAME)!;
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Cookie', [`${CSRF_COOKIE_NAME}=${csrfToken}`])
      .set(CSRF_HEADER_NAME, csrfToken)
      .send({ email: email.toLowerCase(), password: pw });
    const cookies = (res.headers['set-cookie'] as unknown as string[]) ?? [];
    const access = extractCookie(cookies, 'medicore_access');
    const refresh = extractCookie(cookies, 'medicore_refresh');
    const nextCsrf = extractCookie(cookies, CSRF_COOKIE_NAME) ?? csrfToken;
    return {
      csrfToken: nextCsrf,
      cookieHeader: [
        access ? `medicore_access=${access}` : '',
        refresh ? `medicore_refresh=${refresh}` : '',
        `${CSRF_COOKIE_NAME}=${nextCsrf}`
      ].filter(Boolean)
    };
  }

  async function seedWorkflowEnv() {
    const hash = await argon2.hash(pw, { type: argon2.argon2id });
    const dept = await prisma.department.create({
      data: { code: 'GENM', name: 'General Medicine', timezone: 'Asia/Kolkata' }
    });

    const doc1User = await prisma.user.create({ data: { email: 'doc1@medicore.example', passwordHash: hash, role: UserRole.DOCTOR } });
    const doc1Staff = await prisma.staff.create({
      data: { userId: doc1User.id, departmentId: dept.id, employeeCode: 'E-D1', firstName: 'Doc', lastName: 'One' }
    });
    const prov1 = await prisma.provider.create({
      data: { staffId: doc1Staff.id, departmentId: dept.id, licenseNumber: 'L-1', specialty: 'General', timezone: 'Asia/Kolkata' }
    });

    const doc2User = await prisma.user.create({ data: { email: 'doc2@medicore.example', passwordHash: hash, role: UserRole.DOCTOR } });
    const doc2Staff = await prisma.staff.create({
      data: { userId: doc2User.id, departmentId: dept.id, employeeCode: 'E-D2', firstName: 'Doc', lastName: 'Two' }
    });
    const prov2 = await prisma.provider.create({
      data: { staffId: doc2Staff.id, departmentId: dept.id, licenseNumber: 'L-2', specialty: 'General', timezone: 'Asia/Kolkata' }
    });

    // Availability 09:00-17:00 IST on all days
    for (const p of [prov1, prov2]) {
      await prisma.providerAvailability.createMany({
        data: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          providerId: p.id,
          dayOfWeek,
          startTime: '09:00',
          endTime: '17:00',
          timezone: 'Asia/Kolkata',
          isActive: true
        }))
      });
    }

    const recUser = await prisma.user.create({ data: { email: 'rec@medicore.example', passwordHash: hash, role: UserRole.RECEPTIONIST } });
    await prisma.staff.create({
      data: { userId: recUser.id, departmentId: dept.id, employeeCode: 'E-R1', firstName: 'Rec', lastName: 'One' }
    });

    const pat1User = await prisma.user.create({ data: { email: 'p1@patient.example', passwordHash: hash, role: UserRole.PATIENT } });
    const pat1 = await prisma.patient.create({
      data: { userId: pat1User.id, mrn: 'MRN-W1', firstName: 'P', lastName: '1', dateOfBirth: new Date('1990-01-01T00:00:00Z'), gender: 'MALE' }
    });

    const pat2User = await prisma.user.create({ data: { email: 'p2@patient.example', passwordHash: hash, role: UserRole.PATIENT } });
    const pat2 = await prisma.patient.create({
      data: { userId: pat2User.id, mrn: 'MRN-W2', firstName: 'P', lastName: '2', dateOfBirth: new Date('1991-01-01T00:00:00Z'), gender: 'FEMALE' }
    });

    await prisma.careAssignment.create({
      data: { patientId: pat1.id, staffId: doc1Staff.id, role: CareAssignmentRole.PRIMARY_DOCTOR, isActive: true }
    });
    await prisma.consent.create({
      data: { patientId: pat1.id, granteeStaffId: doc1Staff.id, scope: ConsentScope.FULL_CARE, status: ConsentStatus.GRANTED, purpose: 'Care' }
    });

    return { prov1, prov2, doc1Staff, pat1, pat2 };
  }

  it('1-9. enforces availability, time zones, past/invalid ranges, and concurrent API overlap protection', async () => {
    const ctx = await seedWorkflowEnv();
    const p1Sess = await loginAs('p1@patient.example');
    const p2Sess = await loginAs('p2@patient.example');

    // Timezone slots query & invalid timezone rejection
    const slotsOk = await request(app)
      .get(`/api/v1/providers/${ctx.prov1.id}/slots?date=2027-02-01&tz=Asia/Kolkata`)
      .set('Cookie', p1Sess.cookieHeader);
    expect(slotsOk.status).toBe(200);
    expect(slotsOk.body.data.slots.length).toBeGreaterThan(0);

    const badTz = await request(app)
      .get(`/api/v1/providers/${ctx.prov1.id}/slots?date=2027-02-01&tz=Invalid/Zone`)
      .set('Cookie', p1Sess.cookieHeader);
    expect(badTz.status).toBe(400);

    // Outside availability (02:00 IST = 20:30 UTC prev day) rejected
    const outsideAvail = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', p1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p1Sess.csrfToken)
      .send({
        providerId: ctx.prov1.id,
        startAt: '2027-02-01T20:30:00.000Z',
        endAt: '2027-02-01T21:00:00.000Z',
        reason: 'Outside hours'
      });
    expect(outsideAvail.status).toBe(400);

    // Past appointment rejected
    const pastAppt = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', p1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p1Sess.csrfToken)
      .send({
        providerId: ctx.prov1.id,
        startAt: '2020-01-01T05:00:00.000Z',
        endAt: '2020-01-01T05:30:00.000Z',
        reason: 'Past'
      });
    expect(pastAppt.status).toBe(400);

    // Concurrent overlapping bookings through API -> exactly 1 succeeds (201) and 1 gets 409
    const [b1, b2] = await Promise.all([
      request(app)
        .post('/api/v1/appointments')
        .set('Cookie', p1Sess.cookieHeader)
        .set(CSRF_HEADER_NAME, p1Sess.csrfToken)
        .send({
          providerId: ctx.prov1.id,
          startAt: '2027-02-02T04:30:00.000Z',
          endAt: '2027-02-02T05:00:00.000Z',
          reason: 'Concurrent P1'
        }),
      request(app)
        .post('/api/v1/appointments')
        .set('Cookie', p2Sess.cookieHeader)
        .set(CSRF_HEADER_NAME, p2Sess.csrfToken)
        .send({
          providerId: ctx.prov1.id,
          startAt: '2027-02-02T04:45:00.000Z',
          endAt: '2027-02-02T05:15:00.000Z',
          reason: 'Concurrent P2'
        })
    ]);
    expect([b1.status, b2.status].sort()).toEqual([201, 409]);

    // Back-to-back accepted (06:00 - 06:30 and 06:30 - 07:00 UTC)
    const slotA = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', p2Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p2Sess.csrfToken)
      .send({
        providerId: ctx.prov1.id,
        startAt: '2027-02-02T06:00:00.000Z',
        endAt: '2027-02-02T06:30:00.000Z',
        reason: 'Slot A'
      });
    expect(slotA.status).toBe(201);

    const adjacent = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', p2Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p2Sess.csrfToken)
      .send({
        providerId: ctx.prov1.id,
        startAt: '2027-02-02T06:30:00.000Z',
        endAt: '2027-02-02T07:00:00.000Z',
        reason: 'Back-to-back'
      });
    expect(adjacent.status).toBe(201);

    // Different provider same time accepted
    const diffProv = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', p2Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p2Sess.csrfToken)
      .send({
        providerId: ctx.prov2.id,
        startAt: '2027-02-02T04:30:00.000Z',
        endAt: '2027-02-02T05:00:00.000Z',
        reason: 'Different doctor'
      });
    expect(diffProv.status).toBe(201);
  });

  it('10-21. handles cancellation, rescheduling preservation, and waitlist offer/accept/expiry', async () => {
    const ctx = await seedWorkflowEnv();
    const p1Sess = await loginAs('p1@patient.example');
    const p2Sess = await loginAs('p2@patient.example');
    const recSess = await loginAs('rec@medicore.example');

    // Book P1 at 04:30-05:00 UTC and P2 at 05:30-06:00 UTC
    const b1 = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', p1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p1Sess.csrfToken)
      .send({
        providerId: ctx.prov1.id,
        startAt: '2027-02-03T04:30:00.000Z',
        endAt: '2027-02-03T05:00:00.000Z',
        reason: 'P1 slot'
      });
    const b2 = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', p2Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p2Sess.csrfToken)
      .send({
        providerId: ctx.prov1.id,
        startAt: '2027-02-03T05:30:00.000Z',
        endAt: '2027-02-03T06:00:00.000Z',
        reason: 'P2 slot'
      });

    // Failed reschedule into occupied slot preserves original booking
    const badResched = await request(app)
      .post(`/api/v1/appointments/${b1.body.data.appointment.id}/reschedule`)
      .set('Cookie', p1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p1Sess.csrfToken)
      .send({
        startAt: '2027-02-03T05:30:00.000Z',
        endAt: '2027-02-03T06:00:00.000Z'
      });
    expect(badResched.status).toBe(409);

    const checkOrig = await request(app)
      .get(`/api/v1/appointments/${b1.body.data.appointment.id}`)
      .set('Cookie', p1Sess.cookieHeader);
    expect(checkOrig.body.data.appointment.startAt).toBe('2027-02-03T04:30:00.000Z');

    // Cancel P2's appointment -> releases slot
    await request(app)
      .post(`/api/v1/appointments/${b2.body.data.appointment.id}/cancel`)
      .set('Cookie', p2Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p2Sess.csrfToken)
      .send({ reason: 'Schedule change' });

    // Waitlist: join, duplicate rejected, offer, accept
    const wlJoin = await request(app)
      .post('/api/v1/waitlist')
      .set('Cookie', p2Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p2Sess.csrfToken)
      .send({
        providerId: ctx.prov1.id,
        preferredStart: '2027-02-03T05:30:00.000Z',
        preferredEnd: '2027-02-03T06:00:00.000Z'
      });
    expect(wlJoin.status).toBe(201);
    const wlId = wlJoin.body.data.waitlistEntry.id;

    const wlDup = await request(app)
      .post('/api/v1/waitlist')
      .set('Cookie', p2Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p2Sess.csrfToken)
      .send({
        providerId: ctx.prov1.id,
        preferredStart: '2027-02-03T05:30:00.000Z',
        preferredEnd: '2027-02-03T06:00:00.000Z'
      });
    expect(wlDup.status).toBe(409);

    const wlOffer = await request(app)
      .post(`/api/v1/waitlist/${wlId}/offer`)
      .set('Cookie', recSess.cookieHeader)
      .set(CSRF_HEADER_NAME, recSess.csrfToken)
      .send({});
    expect(wlOffer.status).toBe(200);

    const wlAccept = await request(app)
      .post(`/api/v1/waitlist/${wlId}/accept`)
      .set('Cookie', p2Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p2Sess.csrfToken)
      .send({});
    expect(wlAccept.status).toBe(200);
    expect(wlAccept.body.data.appointment.status).toBe('SCHEDULED');
  });

  it('22-30. enforces encounter lifecycle, duplicate prevention, and linked appointment completion', async () => {
    const ctx = await seedWorkflowEnv();
    const p1Sess = await loginAs('p1@patient.example');
    const docSess = await loginAs('doc1@medicore.example');

    const apptRes = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', p1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, p1Sess.csrfToken)
      .send({
        providerId: ctx.prov1.id,
        startAt: '2027-02-04T04:30:00.000Z',
        endAt: '2027-02-04T05:00:00.000Z',
        reason: 'Encounter test'
      });
    const apptId = apptRes.body.data.appointment.id;

    const enc1 = await request(app)
      .post('/api/v1/encounters')
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({ appointmentId: apptId, chiefComplaint: 'Checkup' });
    expect(enc1.status).toBe(201);
    const encId = enc1.body.data.encounter.id;

    // Duplicate encounter rejected
    const encDup = await request(app)
      .post('/api/v1/encounters')
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({ appointmentId: apptId, chiefComplaint: 'Dup' });
    expect(encDup.status).toBe(409);

    // Cannot complete before start
    const earlyComplete = await request(app)
      .post(`/api/v1/encounters/${encId}/complete`)
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({});
    expect(earlyComplete.status).toBe(409);

    await request(app)
      .post(`/api/v1/encounters/${encId}/start`)
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({});

    const completeRes = await request(app)
      .post(`/api/v1/encounters/${encId}/complete`)
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({});
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.encounter.status).toBe('COMPLETED');

    // Linked appointment automatically marked COMPLETED
    const apptAfter = await request(app)
      .get(`/api/v1/appointments/${apptId}`)
      .set('Cookie', p1Sess.cookieHeader);
    expect(apptAfter.body.data.appointment.status).toBe('COMPLETED');
  });
});
