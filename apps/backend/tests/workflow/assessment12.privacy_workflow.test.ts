import {
  CareAssignmentRole,
  ConsentScope,
  ConsentStatus,
  PrismaClient,
  UserRole
} from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { resetEnvCache } from '../../src/config/env';
import { disconnectPrisma } from '../../src/config/prisma';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from '../../src/middleware/csrf';
import { closeTestPrisma, getTestPrisma, resetTestDatabase } from '../setup/testDb';

function extractCookie(setCookies: string[] | undefined, name: string): string | undefined {
  if (!setCookies) return undefined;
  const match = setCookies.find((c) => c.startsWith(`${name}=`));
  return match ? match.split(';')[0].slice(name.length + 1) : undefined;
}

describe('Assessment 12 – Comprehensive Privacy, Concurrency, Lifecycle & Security Regression Tests', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;
  const password = 'A12SyntheticPassword!2026';

  let doc1Sess: { cookieHeader: string[]; csrfToken: string };
  let doc2Sess: { cookieHeader: string[]; csrfToken: string };
  let nurseSess: { cookieHeader: string[]; csrfToken: string };
  let labSess: { cookieHeader: string[]; csrfToken: string };
  let billSess: { cookieHeader: string[]; csrfToken: string };
  let pat1Sess: { cookieHeader: string[]; csrfToken: string };
  let pat2Sess: { cookieHeader: string[]; csrfToken: string };

  let provider1Id = '';
  let provider2Id = '';
  let patient1Id = '';
  let labTestId = '';
  let encounter1Id = '';

  async function loginAs(email: string) {
    const csrfRes = await request(app).get('/api/v1/auth/csrf');
    const csrfCookies = csrfRes.headers['set-cookie'] as unknown as string[];
    const csrfToken = extractCookie(csrfCookies, CSRF_COOKIE_NAME)!;
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Cookie', [`${CSRF_COOKIE_NAME}=${csrfToken}`])
      .set(CSRF_HEADER_NAME, csrfToken)
      .send({ email: email.toLowerCase(), password });
    expect(res.status).toBe(200);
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

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-characters-long-a12';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-characters-long-a12';
    process.env.FRONTEND_URL = 'http://localhost:3000';
    process.env.RATE_LIMIT_ENABLED = 'false';
    prisma = getTestPrisma();
    resetEnvCache();
    app = createApp();
    await resetTestDatabase(prisma);

    const pwHash = await argon2.hash(password, { type: argon2.argon2id });

    const dept = await prisma.department.create({
      data: { code: 'CARD-A12', name: 'Cardiology A12', timezone: 'Asia/Kolkata' }
    });

    const labTest = await prisma.labTest.create({
      data: { code: 'GLU-A12', name: 'Fasting Glucose', unit: 'mg/dL', referenceRange: '70-99', priceCents: 35000 }
    });
    labTestId = labTest.id;

    const doc1User = await prisma.user.create({
      data: { email: 'doc1.a12@medicore.example', passwordHash: pwHash, role: UserRole.DOCTOR, isActive: true }
    });
    const doc1Staff = await prisma.staff.create({
      data: { userId: doc1User.id, departmentId: dept.id, employeeCode: 'DOC-A12-1', firstName: 'DrOne', lastName: 'A12' }
    });
    const prov1 = await prisma.provider.create({
      data: { staffId: doc1Staff.id, departmentId: dept.id, specialty: 'Cardiology', licenseNumber: 'LIC-A12-1', timezone: 'Asia/Kolkata', isAcceptingPatients: true }
    });
    provider1Id = prov1.id;

    const doc2User = await prisma.user.create({
      data: { email: 'doc2.a12@medicore.example', passwordHash: pwHash, role: UserRole.DOCTOR, isActive: true }
    });
    const doc2Staff = await prisma.staff.create({
      data: { userId: doc2User.id, departmentId: dept.id, employeeCode: 'DOC-A12-2', firstName: 'DrTwo', lastName: 'A12' }
    });
    const prov2 = await prisma.provider.create({
      data: { staffId: doc2Staff.id, departmentId: dept.id, specialty: 'Cardiology', licenseNumber: 'LIC-A12-2', timezone: 'Asia/Kolkata', isAcceptingPatients: true }
    });
    provider2Id = prov2.id;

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

    const nurseUser = await prisma.user.create({
      data: { email: 'nurse.a12@medicore.example', passwordHash: pwHash, role: UserRole.NURSE, isActive: true }
    });
    await prisma.staff.create({
      data: { userId: nurseUser.id, departmentId: dept.id, employeeCode: 'NUR-A12-1', firstName: 'Nurse', lastName: 'A12' }
    });

    const labUser = await prisma.user.create({
      data: { email: 'lab.a12@medicore.example', passwordHash: pwHash, role: UserRole.LAB_TECHNICIAN, isActive: true }
    });
    await prisma.staff.create({
      data: { userId: labUser.id, departmentId: dept.id, employeeCode: 'LAB-A12-1', firstName: 'Lab', lastName: 'A12' }
    });

    const billUser = await prisma.user.create({
      data: { email: 'bill.a12@medicore.example', passwordHash: pwHash, role: UserRole.BILLING_OFFICER, isActive: true }
    });
    await prisma.staff.create({
      data: { userId: billUser.id, departmentId: dept.id, employeeCode: 'BIL-A12-1', firstName: 'Billing', lastName: 'A12' }
    });

    const p1User = await prisma.user.create({
      data: { email: 'pat1.a12@patient.example', passwordHash: pwHash, role: UserRole.PATIENT, isActive: true }
    });
    const p1 = await prisma.patient.create({
      data: { userId: p1User.id, mrn: 'MRN-A12-001', firstName: 'Patient', lastName: 'OneA12', dateOfBirth: new Date('1990-01-01T00:00:00Z'), gender: 'FEMALE', phone: '9000000001' }
    });
    patient1Id = p1.id;

    const p2User = await prisma.user.create({
      data: { email: 'pat2.a12@patient.example', passwordHash: pwHash, role: UserRole.PATIENT, isActive: true }
    });
    await prisma.patient.create({
      data: { userId: p2User.id, mrn: 'MRN-A12-002', firstName: 'Patient', lastName: 'TwoA12', dateOfBirth: new Date('1992-02-02T00:00:00Z'), gender: 'MALE', phone: '9000000002' }
    });

    await prisma.careAssignment.create({
      data: { patientId: patient1Id, staffId: doc1Staff.id, role: CareAssignmentRole.PRIMARY_DOCTOR, isActive: true }
    });
    await prisma.consent.create({
      data: { patientId: patient1Id, granteeStaffId: doc1Staff.id, scope: ConsentScope.FULL_CARE, status: ConsentStatus.GRANTED, purpose: 'Care' }
    });

    const enc = await prisma.encounter.create({
      data: {
        patientId: patient1Id,
        providerId: provider1Id,
        status: 'IN_PROGRESS',
        chiefComplaint: 'Synthetic checkup',
        startedAt: new Date()
      }
    });
    encounter1Id = enc.id;

    doc1Sess = await loginAs('doc1.a12@medicore.example');
    doc2Sess = await loginAs('doc2.a12@medicore.example');
    nurseSess = await loginAs('nurse.a12@medicore.example');
    labSess = await loginAs('lab.a12@medicore.example');
    billSess = await loginAs('bill.a12@medicore.example');
    pat1Sess = await loginAs('pat1.a12@patient.example');
    pat2Sess = await loginAs('pat2.a12@patient.example');
  });

  afterAll(async () => {
    await disconnectPrisma();
    await closeTestPrisma();
  });

  it('allows different doctors at the same time slot & enforces waitlist duplicate prevention', async () => {
    // 04:30-05:00 UTC = 10:00-10:30 IST (within 09:00-17:00 IST availability)
    const startAt = '2027-06-10T04:30:00.000Z';
    const endAt = '2027-06-10T05:00:00.000Z';

    const [a1, a2] = await Promise.all([
      request(app).post('/api/v1/appointments').set('Cookie', pat1Sess.cookieHeader).set(CSRF_HEADER_NAME, pat1Sess.csrfToken).send({
        providerId: provider1Id, startAt, endAt, reason: 'Doc1 slot'
      }),
      request(app).post('/api/v1/appointments').set('Cookie', pat1Sess.cookieHeader).set(CSRF_HEADER_NAME, pat1Sess.csrfToken).send({
        providerId: provider2Id, startAt, endAt, reason: 'Doc2 same time slot'
      })
    ]);
    expect(a1.status).toBe(201);
    expect(a2.status).toBe(201);

    const w1 = await request(app).post('/api/v1/waitlist').set('Cookie', pat1Sess.cookieHeader).set(CSRF_HEADER_NAME, pat1Sess.csrfToken).send({
      providerId: provider1Id,
      preferredStart: '2027-06-11T04:30:00.000Z',
      preferredEnd: '2027-06-11T05:00:00.000Z'
    });
    expect(w1.status).toBe(201);

    const wDup = await request(app).post('/api/v1/waitlist').set('Cookie', pat1Sess.cookieHeader).set(CSRF_HEADER_NAME, pat1Sess.csrfToken).send({
      providerId: provider1Id,
      preferredStart: '2027-06-11T04:30:00.000Z',
      preferredEnd: '2027-06-11T05:00:00.000Z'
    });
    expect([400, 409]).toContain(wDup.status);
  });

  it('enforces prescription negative validation, role restrictions, draft hiding, and post-issue immutability', async () => {
    const missingItems = await request(app)
      .post('/api/v1/prescriptions')
      .set('Cookie', doc1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, doc1Sess.csrfToken)
      .send({ encounterId: encounter1Id, items: [] });
    expect(missingItems.status).toBe(400);

    const nurseCreate = await request(app)
      .post('/api/v1/prescriptions')
      .set('Cookie', nurseSess.cookieHeader)
      .set(CSRF_HEADER_NAME, nurseSess.csrfToken)
      .send({
        encounterId: encounter1Id,
        items: [{ medicationName: 'Synthetic Med', dosage: '10mg', frequency: 'OD', durationDays: 5 }]
      });
    expect(nurseCreate.status).toBe(403);

    const draftRes = await request(app)
      .post('/api/v1/prescriptions')
      .set('Cookie', doc1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, doc1Sess.csrfToken)
      .send({
        encounterId: encounter1Id,
        notes: 'Synthetic draft',
        items: [{ medicationName: 'Synthetic Med A', dosage: '500mg', frequency: 'BID', durationDays: 7, quantity: 14 }]
      });
    expect(draftRes.status).toBe(201);
    const rxId = draftRes.body.data.prescription.id;

    const patListDraft = await request(app).get('/api/v1/prescriptions').set('Cookie', pat1Sess.cookieHeader);
    expect(patListDraft.status).toBe(200);
    expect(patListDraft.body.data.items.some((p: { id: string }) => p.id === rxId)).toBe(false);

    const doc2Issue = await request(app)
      .post(`/api/v1/prescriptions/${rxId}/issue`)
      .set('Cookie', doc2Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, doc2Sess.csrfToken)
      .send({});
    expect(doc2Issue.status).toBe(403);

    const doc1Issue = await request(app)
      .post(`/api/v1/prescriptions/${rxId}/issue`)
      .set('Cookie', doc1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, doc1Sess.csrfToken)
      .send({});
    expect(doc1Issue.status).toBe(200);

    const editAfterIssue = await request(app)
      .patch(`/api/v1/prescriptions/${rxId}`)
      .set('Cookie', doc1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, doc1Sess.csrfToken)
      .send({ notes: 'Tampered after issue' });
    expect(editAfterIssue.status).toBe(409);

    const patListIssued = await request(app).get('/api/v1/prescriptions').set('Cookie', pat1Sess.cookieHeader);
    expect(patListIssued.status).toBe(200);
    expect(patListIssued.body.data.items.some((p: { id: string }) => p.id === rxId)).toBe(true);
  });

  it('enforces laboratory lifecycle guards, unpublished result hiding, and published immutability', async () => {
    const orderRes = await request(app)
      .post('/api/v1/lab-orders')
      .set('Cookie', doc1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, doc1Sess.csrfToken)
      .send({ encounterId: encounter1Id, labTestId, priority: 'ROUTINE' });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.data.labOrder.id;

    const badEnter = await request(app)
      .post(`/api/v1/lab-orders/${orderId}/results`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({ resultValue: '92', unit: 'mg/dL', isAbnormal: false });
    expect(badEnter.status).toBe(409);

    const collectRes = await request(app).post(`/api/v1/lab-orders/${orderId}/collect`).set('Cookie', labSess.cookieHeader).set(CSRF_HEADER_NAME, labSess.csrfToken).send({});
    expect(collectRes.status).toBe(200);
    const processRes = await request(app).post(`/api/v1/lab-orders/${orderId}/start-processing`).set('Cookie', labSess.cookieHeader).set(CSRF_HEADER_NAME, labSess.csrfToken).send({});
    expect(processRes.status).toBe(200);

    const enterRes = await request(app)
      .post(`/api/v1/lab-orders/${orderId}/results`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({ resultValue: '92', unit: 'mg/dL', isAbnormal: false });
    expect(enterRes.status).toBe(201);
    const resultId = enterRes.body.data.labResult.id;

    const patUnpub = await request(app).get(`/api/v1/lab-orders/${orderId}`).set('Cookie', pat1Sess.cookieHeader);
    expect(patUnpub.status).toBe(200);
    expect((patUnpub.body.data.labOrder.results ?? []).length).toBe(0);

    const badPub = await request(app)
      .post(`/api/v1/lab-orders/${orderId}/publish`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({});
    expect(badPub.status).toBe(409);

    const verRes = await request(app)
      .post(`/api/v1/lab-orders/${orderId}/verify`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({});
    expect(verRes.status).toBe(200);

    const pubRes = await request(app)
      .post(`/api/v1/lab-orders/${orderId}/publish`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({});
    expect(pubRes.status).toBe(200);

    const patPub = await request(app).get(`/api/v1/lab-orders/${orderId}`).set('Cookie', pat1Sess.cookieHeader);
    expect(patPub.status).toBe(200);
    expect((patPub.body.data.labOrder.results ?? []).length).toBe(1);

    const editPublished = await request(app)
      .patch(`/api/v1/lab-orders/${orderId}/results/${resultId}`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({ resultValue: '999' });
    expect(editPublished.status).toBe(409);
  });

  it('enforces billing server-side totals, partial payments, overpayment rejection, idempotency, and cross-patient isolation', async () => {
    const invRes = await request(app)
      .post('/api/v1/invoices')
      .set('Cookie', billSess.cookieHeader)
      .set(CSRF_HEADER_NAME, billSess.csrfToken)
      .send({
        patientId: patient1Id,
        currency: 'INR',
        items: [{ description: 'Synthetic Consultation', quantity: 2, unitPriceCents: 50000 }]
      });
    expect(invRes.status).toBe(201);
    const invId = invRes.body.data.invoice.id;
    expect(invRes.body.data.invoice.totalCents).toBe(100000);

    const issueRes = await request(app)
      .post(`/api/v1/invoices/${invId}/issue`)
      .set('Cookie', billSess.cookieHeader)
      .set(CSRF_HEADER_NAME, billSess.csrfToken)
      .send({});
    expect(issueRes.status).toBe(200);

    const pat2Read = await request(app).get(`/api/v1/invoices/${invId}`).set('Cookie', pat2Sess.cookieHeader);
    expect(pat2Read.status).toBe(403);

    const idemKey = `pay-a12-${Date.now()}`;
    const p1 = await request(app)
      .post(`/api/v1/invoices/${invId}/payments`)
      .set('Cookie', billSess.cookieHeader)
      .set(CSRF_HEADER_NAME, billSess.csrfToken)
      .set('Idempotency-Key', idemKey)
      .send({ amountCents: 40000, method: 'SIMULATED_UPI' });
    expect(p1.status).toBe(201);
    expect(p1.body.data.invoice.status).toBe('PARTIALLY_PAID');

    const pReplay = await request(app)
      .post(`/api/v1/invoices/${invId}/payments`)
      .set('Cookie', billSess.cookieHeader)
      .set(CSRF_HEADER_NAME, billSess.csrfToken)
      .set('Idempotency-Key', idemKey)
      .send({ amountCents: 40000, method: 'SIMULATED_UPI' });
    expect(pReplay.status).toBe(201);

    const pConflict = await request(app)
      .post(`/api/v1/invoices/${invId}/payments`)
      .set('Cookie', billSess.cookieHeader)
      .set(CSRF_HEADER_NAME, billSess.csrfToken)
      .set('Idempotency-Key', idemKey)
      .send({ amountCents: 50000, method: 'SIMULATED_UPI' });
    expect(pConflict.status).toBe(409);

    const pOver = await request(app)
      .post(`/api/v1/invoices/${invId}/payments`)
      .set('Cookie', billSess.cookieHeader)
      .set(CSRF_HEADER_NAME, billSess.csrfToken)
      .send({ amountCents: 70000, method: 'SIMULATED_CARD' });
    expect(pOver.status).toBe(409);
  });

  it('rejects oversized Zod array/payload inputs safely & protects audit logs from modification', async () => {
    const oversizedItems = Array.from({ length: 30 }, (_, i) => ({
      medicationName: `Med-${i}`,
      dosage: '10mg',
      frequency: 'OD',
      durationDays: 1
    }));
    const rxOversized = await request(app)
      .post('/api/v1/prescriptions')
      .set('Cookie', doc1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, doc1Sess.csrfToken)
      .send({ encounterId: encounter1Id, items: oversizedItems });
    expect(rxOversized.status).toBe(400);

    const auditMutate = await request(app)
      .delete('/api/v1/audit-logs/00000000-0000-0000-0000-000000000001')
      .set('Cookie', pat1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, pat1Sess.csrfToken);
    expect([403, 404]).toContain(auditMutate.status);
  });
});
