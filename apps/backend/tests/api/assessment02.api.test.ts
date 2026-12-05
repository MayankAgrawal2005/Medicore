import {
  CareAssignmentRole,
  ConsentScope,
  ConsentStatus,
  PrismaClient,
  UserRole
} from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { resetEnvCache } from '../../src/config/env';
import { disconnectPrisma } from '../../src/config/prisma';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from '../../src/middleware/csrf';
import { closeTestPrisma, getTestPrisma, resetTestDatabase } from '../setup/testDb';

describe('Assessment 02 – Hospital Backend APIs Integration Tests', () => {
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
      res,
      csrfToken: nextCsrf,
      cookieHeader: [
        access ? `medicore_access=${access}` : '',
        refresh ? `medicore_refresh=${refresh}` : '',
        `${CSRF_COOKIE_NAME}=${nextCsrf}`
      ].filter(Boolean)
    };
  }

  async function seedHospitalContext() {
    const hash = await argon2.hash(pw, { type: argon2.argon2id });
    const dept = await prisma.department.create({
      data: { code: 'CARD', name: 'Cardiology', timezone: 'Asia/Kolkata' }
    });

    const mkStaff = async (role: UserRole, email: string, code: string) => {
      const user = await prisma.user.create({ data: { email, passwordHash: hash, role, isActive: true } });
      const staff = await prisma.staff.create({
        data: { userId: user.id, departmentId: dept.id, employeeCode: code, firstName: role, lastName: 'User' }
      });
      return { user, staff };
    };

    const admin = await mkStaff(UserRole.HOSPITAL_ADMIN, 'admin@medicore.example', 'EMP-ADM');
    const rec = await mkStaff(UserRole.RECEPTIONIST, 'rec@medicore.example', 'EMP-REC');
    const doc = await mkStaff(UserRole.DOCTOR, 'doc@medicore.example', 'EMP-DOC');
    const nurse = await mkStaff(UserRole.NURSE, 'nurse@medicore.example', 'EMP-NUR');
    const lab = await mkStaff(UserRole.LAB_TECHNICIAN, 'lab@medicore.example', 'EMP-LAB');
    const billing = await mkStaff(UserRole.BILLING_OFFICER, 'bil@medicore.example', 'EMP-BIL');

    const provider = await prisma.provider.create({
      data: {
        staffId: doc.staff.id,
        departmentId: dept.id,
        licenseNumber: 'LIC-001',
        specialty: 'Cardiology',
        consultationMinutes: 30,
        timezone: 'Asia/Kolkata'
      }
    });

    await prisma.providerAvailability.createMany({
      data: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        providerId: provider.id,
        dayOfWeek,
        startTime: '09:00',
        endTime: '17:00',
        timezone: 'Asia/Kolkata',
        isActive: true
      }))
    });

    const mkPatient = async (email: string, mrn: string) => {
      const user = await prisma.user.create({
        data: { email, passwordHash: hash, role: UserRole.PATIENT, isActive: true }
      });
      const patient = await prisma.patient.create({
        data: {
          userId: user.id,
          mrn,
          firstName: 'Pat',
          lastName: mrn,
          dateOfBirth: new Date('1990-01-01T00:00:00Z'),
          gender: 'FEMALE'
        }
      });
      return { user, patient };
    };

    const pat1 = await mkPatient('pat1@patient.example', 'MRN-001');
    const pat2 = await mkPatient('pat2@patient.example', 'MRN-002');

    await prisma.careAssignment.createMany({
      data: [
        { patientId: pat1.patient.id, staffId: doc.staff.id, role: CareAssignmentRole.PRIMARY_DOCTOR, isActive: true },
        { patientId: pat1.patient.id, staffId: nurse.staff.id, role: CareAssignmentRole.ASSIGNED_NURSE, isActive: true }
      ]
    });

    await prisma.consent.createMany({
      data: [
        {
          patientId: pat1.patient.id,
          granteeStaffId: doc.staff.id,
          scope: ConsentScope.FULL_CARE,
          status: ConsentStatus.GRANTED,
          purpose: 'Cardiology care'
        },
        {
          patientId: pat1.patient.id,
          granteeStaffId: nurse.staff.id,
          scope: ConsentScope.CLINICAL_SUMMARY_READ,
          status: ConsentStatus.GRANTED,
          purpose: 'Nursing care'
        }
      ]
    });

    const labTest = await prisma.labTest.create({
      data: {
        code: 'CBC-01',
        name: 'Complete Blood Count',
        unit: '10^9/L',
        referenceRange: '4.5-11.0',
        priceCents: 35000
      }
    });

    return { dept, admin, rec, doc, nurse, lab, billing, provider, pat1, pat2, labTest };
  }

  it('Patient management: receptionist registration, directory scoping, profile update, cross-patient denial', async () => {
    const ctx = await seedHospitalContext();
    const recSess = await loginAs('rec@medicore.example');
    const pat1Sess = await loginAs('pat1@patient.example');
    const admSess = await loginAs('admin@medicore.example');

    // Receptionist registers synthetic patient
    const created = await request(app)
      .post('/api/v1/patients')
      .set('Cookie', recSess.cookieHeader)
      .set(CSRF_HEADER_NAME, recSess.csrfToken)
      .send({
        email: 'new.pat@patient.example',
        password: pw,
        firstName: 'New',
        lastName: 'Patient',
        dateOfBirth: '1995-03-10',
        gender: 'MALE'
      });
    expect(created.status).toBe(201);
    expect(created.body.data.patient.mrn).toMatch(/^MRN-/);

    // Patient directory scoped: Patient sees only self; Admin denied clinical directory
    const patList = await request(app).get('/api/v1/patients').set('Cookie', pat1Sess.cookieHeader);
    expect(patList.status).toBe(200);
    expect(patList.body.data.items).toHaveLength(1);

    const admList = await request(app).get('/api/v1/patients').set('Cookie', admSess.cookieHeader);
    expect(admList.status).toBe(403);

    // Cross-patient update rejected
    const crossUpdate = await request(app)
      .patch(`/api/v1/patients/${ctx.pat2.patient.id}`)
      .set('Cookie', pat1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, pat1Sess.csrfToken)
      .send({ phone: '+91-9999999999' });
    expect(crossUpdate.status).toBe(403);
  });

  it('Organization & staff: department creation, staff creation, role escalation rejection, last-admin protection', async () => {
    const ctx = await seedHospitalContext();
    const admSess = await loginAs('admin@medicore.example');
    const recSess = await loginAs('rec@medicore.example');

    // Authorized department creation
    const deptRes = await request(app)
      .post('/api/v1/departments')
      .set('Cookie', admSess.cookieHeader)
      .set(CSRF_HEADER_NAME, admSess.csrfToken)
      .send({ code: 'NEUR', name: 'Neurology', timezone: 'Asia/Kolkata' });
    expect(deptRes.status).toBe(201);

    // Unauthorized staff creation by receptionist rejected
    const unauthStaff = await request(app)
      .post('/api/v1/staff')
      .set('Cookie', recSess.cookieHeader)
      .set(CSRF_HEADER_NAME, recSess.csrfToken)
      .send({
        email: 'rogue@medicore.example',
        password: pw,
        role: UserRole.HOSPITAL_ADMIN,
        departmentId: ctx.dept.id,
        employeeCode: 'EMP-ROGUE',
        firstName: 'Rogue',
        lastName: 'User'
      });
    expect(unauthStaff.status).toBe(403);

    // Last active admin cannot be deactivated
    const deactivateLastAdmin = await request(app)
      .patch(`/api/v1/staff/${ctx.admin.staff.id}`)
      .set('Cookie', admSess.cookieHeader)
      .set(CSRF_HEADER_NAME, admSess.csrfToken)
      .send({ isActive: false });
    expect(deactivateLastAdmin.status).toBe(409);

    // Deactivate nurse revokes nurse sessions
    const nurseSess = await loginAs('nurse@medicore.example');
    const deactNurse = await request(app)
      .patch(`/api/v1/staff/${ctx.nurse.staff.id}`)
      .set('Cookie', admSess.cookieHeader)
      .set(CSRF_HEADER_NAME, admSess.csrfToken)
      .send({ isActive: false });
    expect(deactNurse.status).toBe(200);

    const nurseMeAfter = await request(app).get('/api/v1/auth/me').set('Cookie', nurseSess.cookieHeader);
    expect(nurseMeAfter.status).toBe(401);
  });

  it('Full care journey API: appointment -> check-in -> encounter -> vitals -> diagnosis -> rx -> lab -> billing', async () => {
    const ctx = await seedHospitalContext();
    const pat1Sess = await loginAs('pat1@patient.example');
    const recSess = await loginAs('rec@medicore.example');
    const nurseSess = await loginAs('nurse@medicore.example');
    const docSess = await loginAs('doc@medicore.example');
    const labSess = await loginAs('lab@medicore.example');
    const bilSess = await loginAs('bil@medicore.example');

    // Find next Monday 10:00-10:30 IST (04:30-05:00 UTC) in future
    const futureStart = new Date('2027-01-11T04:30:00.000Z').toISOString();
    const futureEnd = new Date('2027-01-11T05:00:00.000Z').toISOString();

    // 1. Patient books appointment -> notification created
    const bookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', pat1Sess.cookieHeader)
      .set(CSRF_HEADER_NAME, pat1Sess.csrfToken)
      .send({
        providerId: ctx.provider.id,
        startAt: futureStart,
        endAt: futureEnd,
        reason: 'Synthetic cardiology consultation'
      });
    expect(bookRes.status).toBe(201);
    const apptId = bookRes.body.data.appointment.id;

    // 2. Receptionist checks in patient
    const checkInRes = await request(app)
      .post(`/api/v1/appointments/${apptId}/check-in`)
      .set('Cookie', recSess.cookieHeader)
      .set(CSRF_HEADER_NAME, recSess.csrfToken)
      .send({});
    expect(checkInRes.status).toBe(200);
    expect(checkInRes.body.data.appointment.status).toBe('CHECKED_IN');

    // 3. Doctor creates & starts encounter
    const encRes = await request(app)
      .post('/api/v1/encounters')
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({ appointmentId: apptId, chiefComplaint: 'Synthetic chest tightness' });
    expect(encRes.status).toBe(201);
    const encId = encRes.body.data.encounter.id;

    await request(app)
      .post(`/api/v1/encounters/${encId}/start`)
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({});

    // 4. Nurse records vitals, but nurse is rejected from adding diagnosis
    const vitalsRes = await request(app)
      .post(`/api/v1/encounters/${encId}/vitals`)
      .set('Cookie', nurseSess.cookieHeader)
      .set(CSRF_HEADER_NAME, nurseSess.csrfToken)
      .send({ temperatureCelsius: 36.8, systolicBp: 120, diastolicBp: 80, heartRateBpm: 74, spo2Percent: 98 });
    expect(vitalsRes.status).toBe(201);

    const nurseDiag = await request(app)
      .post(`/api/v1/encounters/${encId}/diagnoses`)
      .set('Cookie', nurseSess.cookieHeader)
      .set(CSRF_HEADER_NAME, nurseSess.csrfToken)
      .send({ icd10Code: 'Z00.0', description: 'Unauthorized nurse diagnosis' });
    expect(nurseDiag.status).toBe(403);

    // 5. Doctor adds diagnosis
    const docDiag = await request(app)
      .post(`/api/v1/encounters/${encId}/diagnoses`)
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({ icd10Code: 'Z00.00', description: 'Synthetic general exam', isPrimary: true });
    expect(docDiag.status).toBe(201);

    // 6. Doctor creates draft prescription (patient cannot see draft), then issues it
    const rxDraft = await request(app)
      .post('/api/v1/prescriptions')
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({
        encounterId: encId,
        items: [{ medicationName: 'Synthetic Vitamin D', dosage: '1000 IU', route: 'Oral', frequency: 'OD', durationDays: 30, quantity: 30 }]
      });
    expect(rxDraft.status).toBe(201);
    const rxId = rxDraft.body.data.prescription.id;

    const patDraftView = await request(app)
      .get(`/api/v1/prescriptions/${rxId}`)
      .set('Cookie', pat1Sess.cookieHeader);
    expect(patDraftView.status).toBe(403);

    const rxIssue = await request(app)
      .post(`/api/v1/prescriptions/${rxId}/issue`)
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({});
    expect(rxIssue.status).toBe(200);
    expect(rxIssue.body.data.prescription.status).toBe('ACTIVE');

    // Editing issued prescription rejected
    const editIssued = await request(app)
      .patch(`/api/v1/prescriptions/${rxId}`)
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({ notes: 'Should fail' });
    expect(editIssued.status).toBe(409);

    // 7. Doctor creates lab order -> Lab tech collects, starts processing, enters result, verifies, publishes
    const labOrderRes = await request(app)
      .post('/api/v1/lab-orders')
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({ encounterId: encId, labTestId: ctx.labTest.id });
    expect(labOrderRes.status).toBe(201);
    const orderId = labOrderRes.body.data.labOrder.id;

    await request(app).post(`/api/v1/lab-orders/${orderId}/collect`).set('Cookie', labSess.cookieHeader).set(CSRF_HEADER_NAME, labSess.csrfToken).send({});
    await request(app).post(`/api/v1/lab-orders/${orderId}/start-processing`).set('Cookie', labSess.cookieHeader).set(CSRF_HEADER_NAME, labSess.csrfToken).send({});

    // Wrong unit rejected
    const badUnit = await request(app)
      .post(`/api/v1/lab-orders/${orderId}/results`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({ resultValue: '7.1', unit: 'mg/dL' });
    expect(badUnit.status).toBe(400);

    const enterRes = await request(app)
      .post(`/api/v1/lab-orders/${orderId}/results`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({ resultValue: '7.1', unit: '10^9/L', isAbnormal: false });
    expect(enterRes.status).toBe(201);
    const resultId = enterRes.body.data.labResult.id;

    // Cannot publish before verification
    const unverifiedPub = await request(app)
      .post(`/api/v1/lab-orders/${orderId}/publish`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({});
    expect(unverifiedPub.status).toBe(409);

    await request(app).post(`/api/v1/lab-orders/${orderId}/verify`).set('Cookie', labSess.cookieHeader).set(CSRF_HEADER_NAME, labSess.csrfToken).send({});
    const pubRes = await request(app)
      .post(`/api/v1/lab-orders/${orderId}/publish`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({});
    expect(pubRes.status).toBe(200);

    // Published result cannot be edited
    const editPub = await request(app)
      .patch(`/api/v1/lab-orders/${orderId}/results/${resultId}`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({ resultValue: '9.9' });
    expect(editPub.status).toBe(409);

    // 8. Billing: create invoice, issue, partial & full simulated payment with idempotency + overpayment check
    const invRes = await request(app)
      .post('/api/v1/invoices')
      .set('Cookie', bilSess.cookieHeader)
      .set(CSRF_HEADER_NAME, bilSess.csrfToken)
      .send({
        patientId: ctx.pat1.patient.id,
        items: [{ description: 'Consultation + CBC', quantity: 1, unitPriceCents: 100000 }]
      });
    expect(invRes.status).toBe(201);
    expect(invRes.body.data.invoice.totalCents).toBe(100000);
    const invId = invRes.body.data.invoice.id;

    await request(app).post(`/api/v1/invoices/${invId}/issue`).set('Cookie', bilSess.cookieHeader).set(CSRF_HEADER_NAME, bilSess.csrfToken).send({});

    // Partial payment with Idempotency-Key
    const idemKey = randomUUID();
    const p1 = await request(app)
      .post(`/api/v1/invoices/${invId}/payments`)
      .set('Cookie', bilSess.cookieHeader)
      .set(CSRF_HEADER_NAME, bilSess.csrfToken)
      .set('Idempotency-Key', idemKey)
      .send({ amountCents: 40000, method: 'SIMULATED_CARD' });
    expect(p1.status).toBe(201);
    expect(p1.body.data.invoice.status).toBe('PARTIALLY_PAID');
    expect(p1.body.data.invoice.balanceCents).toBe(60000);

    // Replay same Idempotency-Key returns same payment without double-charging
    const p1Retry = await request(app)
      .post(`/api/v1/invoices/${invId}/payments`)
      .set('Cookie', bilSess.cookieHeader)
      .set(CSRF_HEADER_NAME, bilSess.csrfToken)
      .set('Idempotency-Key', idemKey)
      .send({ amountCents: 40000, method: 'SIMULATED_CARD' });
    expect(p1Retry.status).toBe(201);
    expect(p1Retry.body.data.payment.id).toBe(p1.body.data.payment.id);

    // Overpayment rejected
    const overpay = await request(app)
      .post(`/api/v1/invoices/${invId}/payments`)
      .set('Cookie', bilSess.cookieHeader)
      .set(CSRF_HEADER_NAME, bilSess.csrfToken)
      .send({ amountCents: 70000, method: 'SIMULATED_CASH' });
    expect(overpay.status).toBe(409);

    // Complete payment
    const p2 = await request(app)
      .post(`/api/v1/invoices/${invId}/payments`)
      .set('Cookie', bilSess.cookieHeader)
      .set(CSRF_HEADER_NAME, bilSess.csrfToken)
      .send({ amountCents: 60000, method: 'SIMULATED_UPI' });
    expect(p2.status).toBe(201);
    expect(p2.body.data.invoice.status).toBe('PAID');

    // Notifications created for patient
    const notifRes = await request(app).get('/api/v1/notifications').set('Cookie', pat1Sess.cookieHeader);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.items.length).toBeGreaterThanOrEqual(4);
  });
});
