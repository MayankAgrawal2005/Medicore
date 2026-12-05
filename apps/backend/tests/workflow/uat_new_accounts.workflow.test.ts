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

  it('keeps pending invited doctor inactive and hidden from providers until activation, and blocks deactivated tokens', async () => {
    const adminSess = await loginAs('admin.uat@medicore.example', adminPw);
    expect(adminSess.status).toBe(200);
    const dept = await prisma.department.findFirstOrThrow();

    const createRes = await request(app)
      .post('/api/v1/staff')
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({
        email: 'pending.doc@medicore.example',
        role: UserRole.DOCTOR,
        departmentId: dept.id,
        employeeCode: 'EMP-PEND-1',
        firstName: 'Pending',
        lastName: 'Doctor',
        licenseNumber: 'LIC-PEND-1',
        specialty: 'Neurology'
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.user.isActive).toBe(false);
    expect(createRes.body.data.staff.isActive).toBe(false);
    expect(createRes.body.data.staff.inviteStatus).toBe('PENDING_ACTIVATION');

    const providersBefore = await request(app).get('/api/v1/providers?limit=100').set('Cookie', adminSess.cookieHeader);
    expect(providersBefore.status).toBe(200);
    expect(
      providersBefore.body.data.items.some((p: { staff: { id: string } }) => p.staff.id === createRes.body.data.staff.id)
    ).toBe(false);

    const pendingLogin = await loginAs('pending.doc@medicore.example', 'AnyPassword!2026');
    expect(pendingLogin.status).toBe(401);

    const token = extractTokenForEmail('pending.doc@medicore.example');
    const actRes = await request(app)
      .post('/api/v1/auth/activate-staff')
      .set('Cookie', [`${CSRF_COOKIE_NAME}=${adminSess.csrfToken}`])
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({ token, password: 'PendingDocPassword!2026' });
    expect(actRes.status).toBe(200);

    const providersAfter = await request(app).get('/api/v1/providers?limit=100').set('Cookie', adminSess.cookieHeader);
    expect(
      providersAfter.body.data.items.some((p: { staff: { id: string } }) => p.staff.id === createRes.body.data.staff.id)
    ).toBe(true);

    const activeLogin = await loginAs('pending.doc@medicore.example', 'PendingDocPassword!2026');
    expect(activeLogin.status).toBe(200);

    // Deactivate another pending staff and verify stale activation token cannot reactivate
    const createNurse = await request(app)
      .post('/api/v1/staff')
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({
        email: 'deact.nurse@medicore.example',
        role: UserRole.NURSE,
        departmentId: dept.id,
        employeeCode: 'EMP-DEACT-1',
        firstName: 'Deact',
        lastName: 'Nurse'
      });
    expect(createNurse.status).toBe(201);
    const nurseToken = extractTokenForEmail('deact.nurse@medicore.example');

    const deactRes = await request(app)
      .patch(`/api/v1/staff/${createNurse.body.data.staff.id}`)
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({ isActive: false });
    expect(deactRes.status).toBe(200);

    const staleActivate = await request(app)
      .post('/api/v1/auth/activate-staff')
      .set('Cookie', [`${CSRF_COOKIE_NAME}=${adminSess.csrfToken}`])
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({ token: nurseToken, password: 'NursePassword!2026' });
    expect(staleActivate.status).toBe(401);
  });

  it('rolls back user, staff, provider, and token on definitive SMTP failures and allows clean retry', async () => {
    const adminSess = await loginAs('admin.uat@medicore.example', adminPw);
    const dept = await prisma.department.findFirstOrThrow();

    // Case 1: SMTP connection refused (unused port)
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = '12099';
    process.env.SMTP_SECURE = 'false';
    resetEnvCache();

    const failConnRes = await request(app)
      .post('/api/v1/staff')
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({
        email: 'rollback.doc@medicore.example',
        role: UserRole.DOCTOR,
        departmentId: dept.id,
        employeeCode: 'EMP-RB-1',
        firstName: 'Rollback',
        lastName: 'Doctor',
        licenseNumber: 'LIC-RB-1',
        specialty: 'Cardiology'
      });
    expect(failConnRes.status).toBe(503);
    expect(failConnRes.body.error.message).toContain('rolled back');

    expect(await prisma.user.findUnique({ where: { email: 'rollback.doc@medicore.example' } })).toBeNull();
    expect(await prisma.staff.findUnique({ where: { employeeCode: 'EMP-RB-1' } })).toBeNull();
    expect(await prisma.provider.findUnique({ where: { licenseNumber: 'LIC-RB-1' } })).toBeNull();

    // Case 2: External SMTP disabled
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_PORT = '465';
    process.env.SMTP_SECURE = 'true';
    process.env.EMAIL_EXTERNAL_ENABLED = 'false';
    resetEnvCache();

    const failExtRes = await request(app)
      .post('/api/v1/staff')
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({
        email: 'rollback.doc@medicore.example',
        role: UserRole.DOCTOR,
        departmentId: dept.id,
        employeeCode: 'EMP-RB-1',
        firstName: 'Rollback',
        lastName: 'Doctor',
        licenseNumber: 'LIC-RB-1',
        specialty: 'Cardiology'
      });
    expect(failExtRes.status).toBe(503);
    expect(await prisma.user.findUnique({ where: { email: 'rollback.doc@medicore.example' } })).toBeNull();

    // Case 3: Restore working SMTP and retry with exact same email/employeeCode/licenseNumber
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = '12025';
    process.env.SMTP_SECURE = 'false';
    resetEnvCache();

    const retryRes = await request(app)
      .post('/api/v1/staff')
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({
        email: 'rollback.doc@medicore.example',
        role: UserRole.DOCTOR,
        departmentId: dept.id,
        employeeCode: 'EMP-RB-1',
        firstName: 'Rollback',
        lastName: 'Doctor',
        licenseNumber: 'LIC-RB-1',
        specialty: 'Cardiology'
      });
    expect(retryRes.status).toBe(201);
    expect(retryRes.body.data.emailDelivered).toBe(true);

    const rollbackAudit = await prisma.auditLog.findFirst({
      where: { action: 'STAFF_CREATE_ROLLED_BACK' }
    });
    expect(rollbackAudit).not.toBeNull();
  });

  it('enforces check-in window, auto-assigns consulting doctor without replacing primary, supports nurse/lab claims and billable visits', async () => {
    const adminSess = await loginAs('admin.uat@medicore.example', adminPw);
    const docUser = await prisma.user.findUniqueOrThrow({ where: { email: 'new.doc@medicore.example' }, include: { staff: { include: { provider: true } } } });
    const nurseUser = await prisma.user.findUniqueOrThrow({ where: { email: 'new.nurse@medicore.example' }, include: { staff: true } });
    const recSess = await loginAs('new.rec@medicore.example', 'RecPass!2026');
    const patient = await prisma.patient.findFirstOrThrow({ include: { user: { select: { email: true } } } });
    const patSess = await loginAs(patient.user.email, 'PatientUat!2026');
    const bilSess = await loginAs('new.bill@medicore.example', 'BillPass!2026');
    const labSess = await loginAs('new.lab@medicore.example', 'LabPass!2026');

    // Create a second specialist doctor in the same department with availability every day
    const doc2Res = await request(app)
      .post('/api/v1/staff')
      .set('Cookie', adminSess.cookieHeader)
      .set(CSRF_HEADER_NAME, adminSess.csrfToken)
      .send({
        email: 'specialist.doc@medicore.example',
        password: 'SpecDocPassword!2026',
        role: UserRole.DOCTOR,
        departmentId: nurseUser.staff!.departmentId,
        employeeCode: 'EMP-SPEC-2',
        firstName: 'Specialist',
        lastName: 'Doctor',
        licenseNumber: 'LIC-SPEC-2',
        specialty: 'Neurology'
      });
    expect(doc2Res.status).toBe(201);
    const specProvId = doc2Res.body.data.provider.id;
    const specStaffId = doc2Res.body.data.staff.id;
    const specSess = await loginAs('specialist.doc@medicore.example', 'SpecDocPassword!2026');

    // Add availability for every day of week for specialist
    for (let dow = 0; dow <= 6; dow++) {
      await request(app)
        .post(`/api/v1/providers/${specProvId}/availability`)
        .set('Cookie', specSess.cookieHeader)
        .set(CSRF_HEADER_NAME, specSess.csrfToken)
        .send({ dayOfWeek: dow, startTime: '00:00', endTime: '23:59', timezone: 'UTC' });
    }

    // 1. Far-future appointment check-in is blocked when ENFORCE_CHECKIN_WINDOW='true'
    const farStart = new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString();
    const farEnd = new Date(Date.now() + 60 * 24 * 3600 * 1000 + 30 * 60 * 1000).toISOString();
    const farBook = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', patSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patSess.csrfToken)
      .send({ providerId: specProvId, startAt: farStart, endAt: farEnd, reason: 'Future specialist visit' });
    expect(farBook.status).toBe(201);

    const confirmFar = await request(app)
      .post(`/api/v1/appointments/${farBook.body.data.appointment.id}/confirm`)
      .set('Cookie', recSess.cookieHeader)
      .set(CSRF_HEADER_NAME, recSess.csrfToken)
      .send({});
    expect(confirmFar.status).toBe(200);
    expect(confirmFar.body.data.appointment.status).toBe('CONFIRMED');

    process.env.ENFORCE_CHECKIN_WINDOW = 'true';
    const farCheckIn = await request(app)
      .post(`/api/v1/appointments/${farBook.body.data.appointment.id}/check-in`)
      .set('Cookie', recSess.cookieHeader)
      .set(CSRF_HEADER_NAME, recSess.csrfToken)
      .send({});
    expect(farCheckIn.status).toBe(409);

    // 2. Near-now appointment check-in succeeds, auto-creates CONSULTING_DOCTOR + OPEN encounter, preserves PRIMARY_DOCTOR
    const nearStart = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const nearEnd = new Date(Date.now() + 35 * 60 * 1000).toISOString();
    const nearBook = await request(app)
      .post('/api/v1/appointments')
      .set('Cookie', patSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patSess.csrfToken)
      .send({ providerId: specProvId, startAt: nearStart, endAt: nearEnd, reason: 'Same-day specialist consult' });
    expect(nearBook.status).toBe(201);
    const nearApptId = nearBook.body.data.appointment.id;

    const nearCheckIn = await request(app)
      .post(`/api/v1/appointments/${nearApptId}/check-in`)
      .set('Cookie', recSess.cookieHeader)
      .set(CSRF_HEADER_NAME, recSess.csrfToken)
      .send({});
    delete process.env.ENFORCE_CHECKIN_WINDOW;
    expect(nearCheckIn.status).toBe(200);
    const autoEncId = nearCheckIn.body.data.appointment.encounter?.id;
    expect(autoEncId).toBeDefined();

    // Primary doctor assignment for new.doc is preserved AND specialist got CONSULTING_DOCTOR
    const primaryCa = await prisma.careAssignment.findFirst({
      where: { patientId: patient.id, staffId: docUser.staff!.id, role: 'PRIMARY_DOCTOR', isActive: true }
    });
    const consultingCa = await prisma.careAssignment.findFirst({
      where: { patientId: patient.id, staffId: specStaffId, role: 'CONSULTING_DOCTOR', isActive: true }
    });
    expect(primaryCa).not.toBeNull();
    expect(consultingCa).not.toBeNull();

    // Nurse queue claim
    const nurseSess = await loginAs('new.nurse@medicore.example', 'NursePass!2026');
    await prisma.careAssignment.updateMany({
      where: { patientId: patient.id, staffId: nurseUser.staff!.id },
      data: { isActive: false }
    });
    const claimNurse = await request(app)
      .post(`/api/v1/encounters/${autoEncId}/claim-nurse`)
      .set('Cookie', nurseSess.cookieHeader)
      .set(CSRF_HEADER_NAME, nurseSess.csrfToken)
      .send({});
    expect(claimNurse.status).toBe(200);

    // Patient explicitly grants FULL_CARE consent to the specialist (check-in never auto-grants consent)
    const specConsent = await request(app)
      .post('/api/v1/consents')
      .set('Cookie', patSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patSess.csrfToken)
      .send({ granteeStaffId: specStaffId, scope: ConsentScope.FULL_CARE, purpose: 'Specialist consultation' });
    expect(specConsent.status).toBe(201);

    // Specialist starts, orders lab, lab claims, specialist completes
    await request(app).post(`/api/v1/encounters/${autoEncId}/start`).set('Cookie', specSess.cookieHeader).set(CSRF_HEADER_NAME, specSess.csrfToken).send({});
    const labTest = await prisma.labTest.findFirstOrThrow();
    const orderRes = await request(app)
      .post('/api/v1/lab-orders')
      .set('Cookie', specSess.cookieHeader)
      .set(CSRF_HEADER_NAME, specSess.csrfToken)
      .send({ encounterId: autoEncId, labTestId: labTest.id, priority: 'ROUTINE' });
    expect(orderRes.status).toBe(201);

    const claimLab = await request(app)
      .post(`/api/v1/lab-orders/${orderRes.body.data.labOrder.id}/claim`)
      .set('Cookie', labSess.cookieHeader)
      .set(CSRF_HEADER_NAME, labSess.csrfToken)
      .send({});
    expect(claimLab.status).toBe(200);

    const completeSpec = await request(app)
      .post(`/api/v1/encounters/${autoEncId}/complete`)
      .set('Cookie', specSess.cookieHeader)
      .set(CSRF_HEADER_NAME, specSess.csrfToken)
      .send({ clinicalNotes: 'Specialist consultation completed' });
    expect(completeSpec.status).toBe(200);

    // Consulting assignment preserved because lab order is still pending!
    const stillActiveCa = await prisma.careAssignment.findFirst({
      where: { patientId: patient.id, staffId: specStaffId, role: 'CONSULTING_DOCTOR', isActive: true }
    });
    expect(stillActiveCa).not.toBeNull();

    // Billing officer sees completed visit
    const billable = await request(app).get('/api/v1/invoices/billable-visits').set('Cookie', bilSess.cookieHeader);
    expect(billable.status).toBe(200);
    expect(billable.body.data.items.some((v: { id: string }) => v.id === autoEncId)).toBe(true);
  });
});
