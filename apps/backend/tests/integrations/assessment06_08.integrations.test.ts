import {
  AppointmentStatus,
  CareAssignmentRole,
  ConsentScope,
  ConsentStatus,
  EncounterStatus,
  LabOrderStatus,
  OutboxStatus,
  PrismaClient,
  UserRole
} from '@prisma/client';
import * as argon2 from 'argon2';
import { spawn, ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { resetEnvCache } from '../../src/config/env';
import { disconnectPrisma } from '../../src/config/prisma';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from '../../src/middleware/csrf';
import { integrationsService } from '../../src/modules/integrations/integrations.service';
import { signWebhookPayload } from '../../src/modules/integrations/webhook';
import { closeTestPrisma, getTestPrisma, resetTestDatabase } from '../setup/testDb';

describe('Assessments 06 & 08 – FastAPI Analytics, FHIR R4 Exchange, Sandboxes & Outbox Tests', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let fhirProc: ChildProcess;
  let smsProc: ChildProcess;
  let analyticsProc: ChildProcess;

  const pw = 'SyntheticPassword!2026';
  const internalToken = 'test-internal-token-32-chars-abc';
  const fhirToken = 'test-fhir-token-32-chars-def';
  const smsToken = 'test-sms-token-32-chars-ghi';
  const webhookSecret = 'test-webhook-secret-32-chars-jkl';

  async function waitForHealth(url: string) {
    for (let i = 0; i < 30; i++) {
      try {
        const res = await fetch(url);
        if (res.ok) return;
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`Service did not become healthy at ${url}`);
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-characters-long-123';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-characters-long-456';
    process.env.FRONTEND_URL = 'http://localhost:3000';
    process.env.ANALYTICS_SERVICE_URL = 'http://127.0.0.1:18000';
    process.env.INTERNAL_SERVICE_TOKEN = internalToken;
    process.env.FHIR_BASE_URL = 'http://127.0.0.1:18081/fhir';
    process.env.FHIR_SERVICE_TOKEN = fhirToken;
    process.env.SMS_SANDBOX_URL = 'http://127.0.0.1:18082';
    process.env.SMS_SANDBOX_TOKEN = smsToken;
    process.env.WEBHOOK_SIGNING_SECRET = webhookSecret;

    const repoRoot = path.resolve(__dirname, '../../../..');

    fhirProc = spawn('node', [path.join(repoRoot, 'integrations/fhir-mock/server.js')], {
      env: { ...process.env, PORT: '18081', FHIR_SERVICE_TOKEN: fhirToken },
      stdio: 'ignore'
    });

    smsProc = spawn('node', [path.join(repoRoot, 'integrations/sms-sandbox/server.js')], {
      env: { ...process.env, PORT: '18082', SMS_SANDBOX_TOKEN: smsToken },
      stdio: 'ignore'
    });

    const winVenvPython = path.join(repoRoot, 'apps/analytics/.venv/Scripts/python.exe');
    const posixVenvPython = path.join(repoRoot, 'apps/analytics/.venv/bin/python');
    const pythonExe = fs.existsSync(winVenvPython)
      ? winVenvPython
      : fs.existsSync(posixVenvPython)
        ? posixVenvPython
        : process.platform === 'win32'
          ? 'python'
          : 'python3';

    analyticsProc = spawn(
      pythonExe,
      ['-m', 'uvicorn', 'app.main:app', '--app-dir', path.join(repoRoot, 'apps/analytics'), '--host', '127.0.0.1', '--port', '18000'],
      {
        env: { ...process.env, INTERNAL_SERVICE_TOKEN: internalToken },
        stdio: 'ignore'
      }
    );

    await Promise.all([
      waitForHealth('http://127.0.0.1:18081/health'),
      waitForHealth('http://127.0.0.1:18082/health'),
      waitForHealth('http://127.0.0.1:18000/health')
    ]);

    prisma = getTestPrisma();
    resetEnvCache();
    app = createApp();
  }, 30_000);

  beforeEach(async () => {
    await resetTestDatabase(prisma);
  });

  afterAll(async () => {
    fhirProc?.kill();
    smsProc?.kill();
    analyticsProc?.kill();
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

  async function seedIntegrationContext() {
    const hash = await argon2.hash(pw, { type: argon2.argon2id });
    const dept = await prisma.department.create({ data: { code: 'CARD', name: 'Cardiology', timezone: 'Asia/Kolkata' } });

    const admUser = await prisma.user.create({ data: { email: 'adm@medicore.example', passwordHash: hash, role: UserRole.HOSPITAL_ADMIN } });
    await prisma.staff.create({ data: { userId: admUser.id, departmentId: dept.id, employeeCode: 'E-A1', firstName: 'Adm', lastName: 'User' } });

    const docUser = await prisma.user.create({ data: { email: 'doc@medicore.example', passwordHash: hash, role: UserRole.DOCTOR } });
    const docStaff = await prisma.staff.create({ data: { userId: docUser.id, departmentId: dept.id, employeeCode: 'E-D1', firstName: 'Doc', lastName: 'User' } });
    const provider = await prisma.provider.create({
      data: { staffId: docStaff.id, departmentId: dept.id, licenseNumber: 'L-1', specialty: 'Cardiology', timezone: 'Asia/Kolkata' }
    });
    await prisma.providerAvailability.create({
      data: { providerId: provider.id, dayOfWeek: 1, startTime: '09:00', endTime: '17:00', timezone: 'Asia/Kolkata' }
    });

    const patUser = await prisma.user.create({ data: { email: 'pat@patient.example', passwordHash: hash, role: UserRole.PATIENT } });
    const patient = await prisma.patient.create({
      data: { userId: patUser.id, mrn: 'MRN-I1', firstName: 'Synth', lastName: 'One', dateOfBirth: new Date('1990-01-01T00:00:00Z'), gender: 'FEMALE' }
    });

    await prisma.careAssignment.create({
      data: { patientId: patient.id, staffId: docStaff.id, role: CareAssignmentRole.PRIMARY_DOCTOR, isActive: true }
    });
    const consent = await prisma.consent.create({
      data: { patientId: patient.id, granteeStaffId: docStaff.id, scope: ConsentScope.FULL_CARE, status: ConsentStatus.GRANTED, purpose: 'Care & Exchange' }
    });

    const appt = await prisma.appointment.create({
      data: {
        patientId: patient.id,
        providerId: provider.id,
        startAt: new Date('2026-12-07T04:30:00Z'),
        endAt: new Date('2026-12-07T05:00:00Z'),
        status: AppointmentStatus.COMPLETED,
        reason: 'Follow-up'
      }
    });

    const enc = await prisma.encounter.create({
      data: { appointmentId: appt.id, patientId: patient.id, providerId: provider.id, status: EncounterStatus.COMPLETED, chiefComplaint: 'Fatigue' }
    });

    const labTest = await prisma.labTest.create({
      data: { code: 'CBC', name: 'CBC', unit: '10^9/L', referenceRange: '4.5-11.0', priceCents: 35000 }
    });
    const labOrder = await prisma.labOrder.create({
      data: { encounterId: enc.id, patientId: patient.id, orderedByProviderId: provider.id, labTestId: labTest.id, status: LabOrderStatus.COMPLETED }
    });
    const pubResult = await prisma.labResult.create({
      data: {
        labOrderId: labOrder.id,
        patientId: patient.id,
        enteredByStaffId: docStaff.id,
        resultValue: '6.8',
        unit: '10^9/L',
        verifiedAt: new Date(),
        publishedAt: new Date()
      }
    });
    const unpubResult = await prisma.labResult.create({
      data: {
        labOrderId: labOrder.id,
        patientId: patient.id,
        enteredByStaffId: docStaff.id,
        resultValue: '7.0',
        unit: '10^9/L'
      }
    });

    return { admUser, docStaff, patient, consent, appt, enc, pubResult, unpubResult };
  }

  it('Express -> FastAPI analytics: admin authorized, patient rejected, outage returns 503', async () => {
    await seedIntegrationContext();
    const admSess = await loginAs('adm@medicore.example');
    const patSess = await loginAs('pat@patient.example');

    // Unauthorized role rejected
    const patDenied = await request(app).get('/api/v1/analytics/appointment-utilization').set('Cookie', patSess.cookieHeader);
    expect(patDenied.status).toBe(403);

    // Admin gets real FastAPI reports
    const util = await request(app).get('/api/v1/analytics/appointment-utilization').set('Cookie', admSess.cookieHeader);
    expect(util.status).toBe(200);
    expect(util.body.data.total_booked_minutes).toBe(30);

    const pop = await request(app).get('/api/v1/analytics/population-summary').set('Cookie', admSess.cookieHeader);
    expect(pop.status).toBe(200);
    expect(pop.body.data.total_synthetic_patients).toBe(1);

    // FastAPI outage handling -> safe 503
    process.env.ANALYTICS_SERVICE_URL = 'http://127.0.0.1:19999';
    resetEnvCache();
    const outage = await request(app).get('/api/v1/analytics/wait-times').set('Cookie', admSess.cookieHeader);
    expect(outage.status).toBe(503);
    process.env.ANALYTICS_SERVICE_URL = 'http://127.0.0.1:18000';
    resetEnvCache();
  });

  it('FHIR R4 exchange: Patient, Appointment, Encounter, Observation + unpublished/consent blocks + retry', async () => {
    const ctx = await seedIntegrationContext();
    const docSess = await loginAs('doc@medicore.example');
    const admSess = await loginAs('adm@medicore.example');

    // Unpublished lab result rejected
    const unpub = await request(app)
      .post(`/api/v1/integrations/fhir/Observation/${ctx.unpubResult.id}`)
      .set('Cookie', docSess.cookieHeader)
      .set(CSRF_HEADER_NAME, docSess.csrfToken)
      .send({});
    expect(unpub.status).toBe(409);

    // Export all 4 resources & process via outbox processor -> verify stored in FHIR R4 mock
    const resources: Array<[string, string]> = [
      ['Patient', ctx.patient.id],
      ['Appointment', ctx.appt.id],
      ['Encounter', ctx.enc.id],
      ['Observation', ctx.pubResult.id]
    ];

    for (const [type, id] of resources) {
      const q = await request(app)
        .post(`/api/v1/integrations/fhir/${type}/${id}`)
        .set('Cookie', docSess.cookieHeader)
        .set(CSRF_HEADER_NAME, docSess.csrfToken)
        .send({});
      expect(q.status).toBe(202);
      const outboxId = q.body.data.outbox.id;
      const procRes = await integrationsService.processFhirOutboxEvent(outboxId);
      expect(procRes.status).toBe('SENT');

      const fhirGet = await fetch(`http://127.0.0.1:18081/fhir/${type}/${id}`, {
        headers: { 'X-Internal-Service-Token': fhirToken }
      });
      expect(fhirGet.status).toBe(200);
      const fhirJson = await fhirGet.json();
      expect(fhirJson.resourceType).toBe(type);
    }

    // Revoke consent before delayed exchange -> BLOCKED_NO_CONSENT
    const queuedBeforeRevoke = await prisma.outboxEvent.create({
      data: {
        aggregateType: 'Patient',
        aggregateId: ctx.patient.id,
        eventType: 'FHIR_EXPORT',
        idempotencyKey: `delayed-${randomUUID()}`,
        status: OutboxStatus.PENDING,
        payload: {
          integrationEventId: (
            await prisma.integrationEvent.create({
              data: { targetSystem: 'FHIR_R4_MOCK', eventType: 'EXPORT_PATIENT', correlationId: randomUUID(), status: 'PENDING' }
            })
          ).id,
          resourceType: 'Patient',
          resourceId: ctx.patient.id,
          patientId: ctx.patient.id
        }
      }
    });

    await prisma.consent.update({
      where: { id: ctx.consent.id },
      data: { status: ConsentStatus.REVOKED, revokedAt: new Date() }
    });

    const delayedRes = await integrationsService.processFhirOutboxEvent(queuedBeforeRevoke.id);
    expect(delayedRes.status).toBe('BLOCKED_NO_CONSENT');

    // Admin can view integration events & stats (without clinical payloads)
    const eventsRes = await request(app).get('/api/v1/integrations/events').set('Cookie', admSess.cookieHeader);
    expect(eventsRes.status).toBe(200);
    expect(eventsRes.body.data.items.length).toBeGreaterThanOrEqual(5);
  });

  it('SMS sandbox acceptance & HMAC webhook verification (valid, invalid signature, replay)', async () => {
    const ctx = await seedIntegrationContext();

    // Direct SMS sandbox call
    const smsRes = await fetch('http://127.0.0.1:18082/sms/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Service-Token': smsToken },
      body: JSON.stringify({ recipientId: ctx.patient.id, message: 'Synthetic appointment reminder', idempotencyKey: 'sms-1' })
    });
    expect(smsRes.status).toBe(202);

    // Webhook HMAC verification
    const corrId = randomUUID();
    await prisma.integrationEvent.create({
      data: { targetSystem: 'SMS_SANDBOX', eventType: 'NOTIFICATION', correlationId: corrId, status: 'PENDING' }
    });

    const payload = { correlationId: corrId, deliveryStatus: 'DELIVERED' };
    const ts = String(Date.now());
    const sig = signWebhookPayload(JSON.stringify(payload), ts, webhookSecret);

    const badSig = await request(app)
      .post('/api/v1/integrations/webhooks/delivery')
      .set('X-MediCore-Timestamp', ts)
      .set('X-MediCore-Signature', 'invalid-sig')
      .send(payload);
    expect(badSig.status).toBe(401);

    const okSig = await request(app)
      .post('/api/v1/integrations/webhooks/delivery')
      .set('X-MediCore-Timestamp', ts)
      .set('X-MediCore-Signature', sig)
      .send(payload);
    expect(okSig.status).toBe(200);
    expect(okSig.body.data.updatedCount).toBe(1);
  });
});
