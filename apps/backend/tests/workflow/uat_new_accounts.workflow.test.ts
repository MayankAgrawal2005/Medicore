import net from 'node:net';
import {
  ConsentScope,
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

describe('UAT New-Account Complete Workflow, Staff Invites & Profile Regressions', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let smtpServer: net.Server;
  const capturedEmails: Array<{ to: string; body: string }> = [];
  const adminPw = 'AdminUatPassword!2026';

  const origSmtpHost = process.env.SMTP_HOST;
  const origSmtpPort = process.env.SMTP_PORT;
  const origSmtpSecure = process.env.SMTP_SECURE;

  async function loginAs(email: string, pw: string) {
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
      status: res.status,
      body: res.body,
      csrfToken: nextCsrf,
      cookieHeader: [
        access ? `medicore_access=${access}` : '',
        refresh ? `medicore_refresh=${refresh}` : '',
        `${CSRF_COOKIE_NAME}=${nextCsrf}`
      ].filter(Boolean)
    };
  }

  function extractTokenForEmail(email: string): string {
    const matches = capturedEmails.filter((m) => m.body.includes(email));
    const latest = matches[matches.length - 1];
    expect(latest).toBeDefined();
    const m = latest.body.match(/\/activate\?token=([a-f0-9]+)/i);
    expect(m).not.toBeNull();
    return m![1];
  }

  beforeAll(async () => {
    smtpServer = net.createServer((socket) => {
      let dataMode = false;
      let buf = '';
      socket.write('220 medicore-test-smtp ESMTP\r\n');
      socket.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        if (dataMode) {
          buf += text;
          if (buf.includes('\r\n.\r\n')) {
            capturedEmails.push({ to: '', body: buf.replace(/=\r\n/g, '').replace(/=3D/g, '=') });
            dataMode = false;
            buf = '';
            socket.write('250 2.0.0 OK\r\n');
          }
          return;
        }
        const up = text.trim().toUpperCase();
        if (up.startsWith('EHLO') || up.startsWith('HELO')) {
          socket.write('250-medicore-test-smtp\r\n250 OK\r\n');
        } else if (up.startsWith('DATA')) {
          dataMode = true;
          socket.write('354 End data\r\n');
        } else if (up.startsWith('QUIT')) {
          socket.write('221 Bye\r\n');
          socket.end();
        } else {
          socket.write('250 OK\r\n');
        }
      });
    });
    await new Promise<void>((resolve) => smtpServer.listen(12025, '127.0.0.1', resolve));

    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-characters-long-uat';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-characters-long-uat';
    process.env.FRONTEND_URL = 'http://localhost:3000';
    process.env.RATE_LIMIT_ENABLED = 'false';
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = '12025';
    process.env.SMTP_SECURE = 'false';
    prisma = getTestPrisma();
    resetEnvCache();
    app = createApp();
    await resetTestDatabase(prisma);

    const hash = await argon2.hash(adminPw, { type: argon2.argon2id });
    const dept = await prisma.department.create({
      data: { code: 'ADM-INIT', name: 'Administration', timezone: 'Asia/Kolkata' }
    });
    const adminUser = await prisma.user.create({
      data: { email: 'admin.uat@medicore.example', passwordHash: hash, role: UserRole.HOSPITAL_ADMIN, isActive: true }
    });
    await prisma.staff.create({
      data: { userId: adminUser.id, departmentId: dept.id, employeeCode: 'ADM-001', firstName: 'Admin', lastName: 'UAT' }
    });
    await prisma.labTest.create({
      data: { code: 'CBC-UAT', name: 'Complete Blood Count', unit: 'g/dL', referenceRange: '12.0-17.5', priceCents: 45000 }
    });
  });

  afterAll(async () => {
    process.env.SMTP_HOST = origSmtpHost;
    process.env.SMTP_PORT = origSmtpPort;
    process.env.SMTP_SECURE = origSmtpSecure;
    resetEnvCache();
    await new Promise<void>((resolve) => smtpServer.close(() => resolve()));
    await disconnectPrisma();
    await closeTestPrisma();
  });

  it('executes complete hospital workflow exclusively with newly created & activated accounts', async () => {
    // 1. Admin logs in & creates new Department
    const adminSess = await loginAs('admin.uat@medicore.example', adminPw);
    expect(adminSess.status).toBe(200);

    const deptRes = await request(app)
      .post('/api/v1/departments')
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({ code: 'ORTH', name: 'Orthopedics', description: 'Bone & Joint Care', timezone: 'Asia/Kolkata' });
    expect(deptRes.status).toBe(201);
    const deptId = deptRes.body.data.department.id;

    // 2-6. Admin creates 5 new staff members via invite flow (no password)
    const createStaff = async (payload: Record<string, unknown>) =>
      request(app)
        .post('/api/v1/staff')
        .set('Cookie', adminSess.cookieHeader)
        .set(CSRF_HEADER_NAME, adminSess.csrfToken)
        .send(payload);

    const docRes = await createStaff({
      email: 'new.doc@medicore.example',
      role: 'DOCTOR',
      departmentId: deptId,
      employeeCode: 'DOC-NEW-1',
      firstName: 'Asha',
      lastName: 'Rao',
      phone: '9111100001',
      licenseNumber: 'LIC-ORTH-01',
      specialty: 'Orthopedics'
    });
    expect(docRes.status).toBe(201);
    expect(docRes.body.data.emailDelivered).toBe(true);
    const newDoctorStaffId = docRes.body.data.staff.id;
    const newProviderId = docRes.body.data.provider.id;

    // Duplicate email, code, and license rejected (409)
    const dupEmail = await createStaff({
      email: 'new.doc@medicore.example', role: 'NURSE', departmentId: deptId, employeeCode: 'NUR-X', firstName: 'X', lastName: 'Y'
    });
    expect(dupEmail.status).toBe(409);
    const dupCode = await createStaff({
      email: 'other@medicore.example', role: 'NURSE', departmentId: deptId, employeeCode: 'DOC-NEW-1', firstName: 'X', lastName: 'Y'
    });
    expect(dupCode.status).toBe(409);

    const nurseRes = await createStaff({
      email: 'new.nurse@medicore.example', role: 'NURSE', departmentId: deptId, employeeCode: 'NUR-NEW-1', firstName: 'Maya', lastName: 'Nair'
    });
    expect(nurseRes.status).toBe(201);
    const newNurseStaffId = nurseRes.body.data.staff.id;

    const recRes = await createStaff({
      email: 'new.rec@medicore.example', role: 'RECEPTIONIST', departmentId: deptId, employeeCode: 'REC-NEW-1', firstName: 'Riya', lastName: 'Sen'
    });
    expect(recRes.status).toBe(201);

    const labRes = await createStaff({
      email: 'new.lab@medicore.example', role: 'LAB_TECHNICIAN', departmentId: deptId, employeeCode: 'LAB-NEW-1', firstName: 'Kabir', lastName: 'Das'
    });
    expect(labRes.status).toBe(201);

    const billRes = await createStaff({
      email: 'new.bill@medicore.example', role: 'BILLING_OFFICER', departmentId: deptId, employeeCode: 'BIL-NEW-1', firstName: 'Neha', lastName: 'Roy'
    });
    expect(billRes.status).toBe(201);

    // 7. Pending account cannot log in before activation
    const preActLogin = await loginAs('new.doc@medicore.example', 'SomeRandomPass123!');
    expect(preActLogin.status).toBe(401);

    // Test resend-invite invalidates old token
    const oldDocToken = extractTokenForEmail('new.doc@medicore.example');
    const resendRes = await request(app)
      .post(`/api/v1/staff/${newDoctorStaffId}/resend-invite`)
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({});
    expect(resendRes.status).toBe(200);
    const freshDocToken = extractTokenForEmail('new.doc@medicore.example');
    expect(freshDocToken).not.toBe(oldDocToken);

    const csrfRes = await request(app).get('/api/v1/auth/csrf');
    const csrfCookie = extractCookie(csrfRes.headers['set-cookie'] as unknown as string[], CSRF_COOKIE_NAME)!;
    const activateWithToken = (token: string, pw: string) =>
      request(app)
        .post('/api/v1/auth/activate-staff')
        .set('Cookie', [`${CSRF_COOKIE_NAME}=${csrfCookie}`])
        .set(CSRF_HEADER_NAME, csrfCookie)
        .send({ token, password: pw });

    const oldUse = await activateWithToken(oldDocToken, 'DocPassword!2026');
    expect(oldUse.status).toBe(401);

    // 8. Activate all 5 staff accounts (and verify single-use / concurrent rejection)
    const [act1, actReplay] = await Promise.all([
      activateWithToken(freshDocToken, 'DocPassword!2026'),
      activateWithToken(freshDocToken, 'DocPassword!2026')
    ]);
    expect([act1.status, actReplay.status].sort()).toEqual([200, 401]);

    for (const [email, pw] of [
      ['new.nurse@medicore.example', 'NursePass!2026'],
      ['new.rec@medicore.example', 'RecPass!2026'],
      ['new.lab@medicore.example', 'LabPass!2026'],
      ['new.bill@medicore.example', 'BillPass!2026']
    ]) {
      const tok = extractTokenForEmail(email);
      const act = await activateWithToken(tok, pw);
      expect(act.status).toBe(200);
    }

    // 9. Log in with newly activated credentials & verify staff profile GET/PATCH
    const docSess = await loginAs('new.doc@medicore.example', 'DocPassword!2026');
    const nurseSess = await loginAs('new.nurse@medicore.example', 'NursePass!2026');
    const recSess = await loginAs('new.rec@medicore.example', 'RecPass!2026');
    const labSess = await loginAs('new.lab@medicore.example', 'LabPass!2026');
    const billSess = await loginAs('new.bill@medicore.example', 'BillPass!2026');
    expect(docSess.status).toBe(200);
    expect(nurseSess.status).toBe(200);
    expect(recSess.status).toBe(200);
    expect(labSess.status).toBe(200);
    expect(billSess.status).toBe(200);

    const docProf = await request(app).get('/api/v1/staff/me/profile').set('Cookie', docSess.cookieHeader);
    expect(docProf.status).toBe(200);
    expect(docProf.body.data.staff.employeeCode).toBe('DOC-NEW-1');
    const docProfUpd = await request(app)
      .patch('/api/v1/staff/me/profile')
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({ phone: '9998887770' });
    expect(docProfUpd.status).toBe(200);

    // 10-12. New Patient registers, updates profile (bloodGroup, address, emergency contact), grants consent
    const patPw = 'PatientUat!2026';
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .set('Cookie', [`${CSRF_COOKIE_NAME}=${csrfCookie}`])
      .set(CSRF_HEADER_NAME, csrfCookie)
      .send({
      email: 'new.patient@patient.example',
      password: patPw,
      firstName: 'Zara',
      lastName: 'Khan',
      dateOfBirth: '1994-05-15',
      gender: 'FEMALE'
    });
    expect(regRes.status).toBe(201);

    const patSess = await loginAs('new.patient@patient.example', patPw);
    expect(patSess.status).toBe(200);

    const meRes = await request(app).get('/api/v1/patients/me').set('Cookie', patSess.cookieHeader);
    expect(meRes.status).toBe(200);
    const patientId = meRes.body.data.patient.id;

    const profUpd = await request(app)
      .patch(`/api/v1/patients/${patientId}`)
      .set('Cookie', patSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patSess.csrfToken)
      .send({
        phone: '9876501234',
        address: '42 Synthetic Wellness Ave',
        bloodGroup: 'O+',
        emergencyContactName: 'Imran Khan',
        emergencyContactPhone: '9876509999',
        emergencyContactRelation: 'Spouse'
      });
    expect(profUpd.status).toBe(200);

    const meAfter = await request(app).get('/api/v1/patients/me').set('Cookie', patSess.cookieHeader);
    expect(meAfter.body.data.patient.address).toBe('42 Synthetic Wellness Ave');
    expect(meAfter.body.data.patient.bloodGroup).toBe('O+');
    expect(meAfter.body.data.patient.emergencyContactRelation).toBe('Spouse');

    await request(app)
      .post('/api/v1/consents')
      .set('Cookie', patSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patSess.csrfToken)
      .send({ granteeStaffId: newDoctorStaffId, scope: ConsentScope.FULL_CARE, purpose: 'UAT Care' });
    await request(app)
      .post('/api/v1/consents')
      .set('Cookie', patSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patSess.csrfToken)
      .send({ granteeStaffId: newNurseStaffId, scope: ConsentScope.FULL_CARE, purpose: 'UAT Vitals' });

    // 13. Admin creates Care Assignments
    const opts = await request(app).get('/api/v1/care-assignments/options').set('Cookie', adminSess.cookieHeader);
    expect(opts.status).toBe(200);
    expect(opts.body.data.patients.some((p: { id: string }) => p.id === patientId)).toBe(true);

    const caDoc = await request(app)
      .post('/api/v1/care-assignments')
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({ patientId, staffId: newDoctorStaffId, role: 'PRIMARY_DOCTOR' });
    expect(caDoc.status).toBe(201);

    const caNurse = await request(app)
      .post('/api/v1/care-assignments')
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({ patientId, staffId: newNurseStaffId, role: 'ASSIGNED_NURSE' });
    expect(caNurse.status).toBe(201);

    // 14-26. Doctor sets availability -> Patient books -> Rec checks in -> Doc starts encounter -> Nurse vitals -> Doc Rx + Lab -> Lab publishes -> Doc completes -> Billing invoice/payment -> Patient views
    const availRes = await request(app)
      .post(`/api/v1/providers/${newProviderId}/availability`)
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({
        dayOfWeek: 6,
        startTime: '09:00',
        endTime: '17:00',
        timezone: 'Asia/Kolkata'
      });
    expect(availRes.status).toBe(201);

    const apptRes = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', patSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patSess.csrfToken)
      .send({
        providerId: newProviderId,
        startAt: '2027-07-10T04:30:00.000Z',
        endAt: '2027-07-10T05:00:00.000Z',
        reason: 'New account UAT consultation'
      });
    expect(apptRes.status).toBe(201);
    const apptId = apptRes.body.data.appointment.id;

    const checkinRes = await request(app)
      .post(`/api/v1/appointments/${apptId}/check-in`)
      .set('Cookie', recSess.cookieHeader)
      .set(CSRF_HEADER_NAME, recSess.csrfToken)
      .send({});
    expect(checkinRes.status).toBe(200);

    const encRes = await request(app)
      .post('/api/v1/encounters')
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({ appointmentId: apptId, chiefComplaint: 'Knee stiffness (synthetic)' });
    expect(encRes.status).toBe(201);
    const encId = encRes.body.data.encounter.id;

    await request(app).post(`/api/v1/encounters/${encId}/start`).set('Cookie', docSess.cookieHeader).set(CSRF_HEADER_NAME, docSess.csrfToken).send({});

    const vitalsRes = await request(app)
      .post(`/api/v1/encounters/${encId}/vitals`)
      .set('Cookie', nurseSess.cookieHeader)
      .set(CSRF_HEADER_NAME, nurseSess.csrfToken)
      .send({ systolicBp: 118, diastolicBp: 76, heartRateBpm: 72, temperatureCelsius: 36.8, spo2Percent: 99 });
    expect(vitalsRes.status).toBe(201);

    const rxRes = await request(app)
      .post('/api/v1/prescriptions')
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({
        encounterId: encId,
        items: [{ medicationName: 'Synthetic Gel', dosage: '10g', frequency: 'BID', durationDays: 5, quantity: 1 }]
      });
    expect(rxRes.status).toBe(201);
    await request(app).post(`/api/v1/prescriptions/${rxRes.body.data.prescription.id}/issue`).set('Cookie', docSess.cookieHeader).set(CSRF_HEADER_NAME, docSess.csrfToken).send({});

    const labTests = await request(app).get('/api/v1/lab-tests').set('Cookie', docSess.cookieHeader);
    const labTestId = labTests.body.data.items[0].id;
    const orderRes = await request(app)
      .post('/api/v1/lab-orders')
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({ encounterId: encId, labTestId, priority: 'ROUTINE' });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.data.labOrder.id;

    await request(app).post(`/api/v1/lab-orders/${orderId}/collect`).set('Cookie', labSess.cookieHeader).set(CSRF_HEADER_NAME, labSess.csrfToken).send({});
    await request(app).post(`/api/v1/lab-orders/${orderId}/start-processing`).set('Cookie', labSess.cookieHeader).set(CSRF_HEADER_NAME, labSess.csrfToken).send({});
    await request(app).post(`/api/v1/lab-orders/${orderId}/results`).set('Cookie', labSess.cookieHeader).set(CSRF_HEADER_NAME, labSess.csrfToken).send({ resultValue: '13.8', unit: 'g/dL', isAbnormal: false });
    await request(app).post(`/api/v1/lab-orders/${orderId}/verify`).set('Cookie', labSess.cookieHeader).set(CSRF_HEADER_NAME, labSess.csrfToken).send({});
    await request(app).post(`/api/v1/lab-orders/${orderId}/publish`).set('Cookie', labSess.cookieHeader).set(CSRF_HEADER_NAME, labSess.csrfToken).send({});

    const completeEnc = await request(app)
      .post(`/api/v1/encounters/${encId}/complete`)
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({ clinicalNotes: 'Completed synthetic UAT consultation' });
    expect(completeEnc.status).toBe(200);

    const invRes = await request(app)
      .post('/api/v1/invoices')
      .set('Cookie', billSess.cookieHeader)
      .set(CSRF_HEADER_NAME, billSess.csrfToken)
      .send({ patientId, currency: 'INR', items: [{ description: 'Orthopedics Visit', quantity: 1, unitPriceCents: 80000 }] });
    expect(invRes.status).toBe(201);
    const invId = invRes.body.data.invoice.id;
    await request(app).post(`/api/v1/invoices/${invId}/issue`).set('Cookie', billSess.cookieHeader).set(CSRF_HEADER_NAME, billSess.csrfToken).send({});
    const payRes = await request(app)
      .post(`/api/v1/invoices/${invId}/payments`)
      .set('Cookie', billSess.cookieHeader)
      .set(CSRF_HEADER_NAME, billSess.csrfToken)
      .send({ amountCents: 80000, method: 'SIMULATED_UPI' });
    expect(payRes.status).toBe(201);

    // Patient verifies completed records + Admin verifies audit logs
    const patRx = await request(app).get('/api/v1/prescriptions').set('Cookie', patSess.cookieHeader);
    expect(patRx.body.data.items.length).toBe(1);
    const patInv = await request(app).get('/api/v1/invoices').set('Cookie', patSess.cookieHeader);
    expect(patInv.body.data.items[0].status).toBe('PAID');
    const audits = await request(app).get('/api/v1/audit-logs?limit=100').set('Cookie', adminSess.cookieHeader);
    expect(audits.status).toBe(200);
    expect(audits.body.data.items.some((a: { action: string }) => a.action === 'STAFF_ACCOUNT_ACTIVATED')).toBe(true);
    expect(JSON.stringify(audits.body.data.items)).not.toContain('DocPassword!2026');
    expect(JSON.stringify(audits.body.data.items)).not.toContain(freshDocToken);
  });
});
