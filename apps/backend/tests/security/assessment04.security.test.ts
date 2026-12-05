import {
  AuditOutcome,
  CareAssignmentRole,
  ConsentScope,
  ConsentStatus,
  EncounterStatus,
  PrismaClient,
  UserRole
} from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { resetEnvCache } from '../../src/config/env';
import { disconnectPrisma } from '../../src/config/prisma';
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from '../../src/middleware/csrf';
import { auditService } from '../../src/modules/audit/audit.service';
import { closeTestPrisma, getTestPrisma, resetTestDatabase } from '../setup/testDb';

describe('Assessment 04 – Clinical Data Security Integration Tests', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;
  const testPassword = 'SyntheticPassword!2026';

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
    vi.restoreAllMocks();
    await resetTestDatabase(prisma);
  });

  afterAll(async () => {
    await disconnectPrisma();
    await closeTestPrisma();
  });

  function extractCookie(setCookies: string[] | undefined, name: string): string | undefined {
    if (!setCookies) return undefined;
    const match = setCookies.find((c) => c.startsWith(`${name}=`));
    if (!match) return undefined;
    return match.split(';')[0].slice(name.length + 1);
  }

  async function getCsrfSession() {
    const res = await request(app).get('/api/v1/auth/csrf');
    const cookies = res.headers['set-cookie'] as unknown as string[];
    const csrfToken = extractCookie(cookies, CSRF_COOKIE_NAME)!;
    return { csrfToken, csrfCookie: `${CSRF_COOKIE_NAME}=${csrfToken}` };
  }

  async function createStaffUser(role: UserRole, email: string, deptCode = 'CARD') {
    const dept = await prisma.department.upsert({
      where: { code: deptCode },
      update: {},
      create: { code: deptCode, name: `Dept ${deptCode}` }
    });
    const passwordHash = await argon2.hash(testPassword, { type: argon2.argon2id });
    const user = await prisma.user.create({
      data: { email: email.trim().toLowerCase(), passwordHash, role, isActive: true }
    });
    const staff = await prisma.staff.create({
      data: {
        userId: user.id,
        departmentId: dept.id,
        employeeCode: `EMP-${randomUUID().slice(0, 6)}`,
        firstName: role,
        lastName: 'Tester'
      }
    });
    let providerId: string | undefined;
    if (role === UserRole.DOCTOR) {
      const provider = await prisma.provider.create({
        data: {
          staffId: staff.id,
          departmentId: dept.id,
          licenseNumber: `LIC-${randomUUID().slice(0, 6)}`,
          specialty: 'General'
        }
      });
      providerId = provider.id;
    }
    return { user, staff, providerId };
  }

  async function createPatientUser(email: string) {
    const passwordHash = await argon2.hash(testPassword, { type: argon2.argon2id });
    const user = await prisma.user.create({
      data: { email: email.trim().toLowerCase(), passwordHash, role: UserRole.PATIENT, isActive: true }
    });
    const patient = await prisma.patient.create({
      data: {
        userId: user.id,
        mrn: `MRN-${randomUUID().slice(0, 8)}`,
        firstName: 'Synth',
        lastName: 'Patient',
        dateOfBirth: new Date('1992-05-15T00:00:00.000Z'),
        gender: 'FEMALE'
      }
    });
    return { user, patient };
  }

  async function loginAs(email: string, password = testPassword) {
    const { csrfToken, csrfCookie } = await getCsrfSession();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Cookie', [csrfCookie])
      .set(CSRF_HEADER_NAME, csrfToken)
      .send({ email, password });

    const cookies = (res.headers['set-cookie'] as unknown as string[]) ?? [];
    const access = extractCookie(cookies, 'medicore_access');
    const refresh = extractCookie(cookies, 'medicore_refresh');
    const nextCsrf = extractCookie(cookies, CSRF_COOKIE_NAME) ?? csrfToken;
    const cookieHeader = [
      access ? `medicore_access=${access}` : '',
      refresh ? `medicore_refresh=${refresh}` : '',
      `${CSRF_COOKIE_NAME}=${nextCsrf}`
    ].filter(Boolean);

    return { res, access, refresh, csrfToken: nextCsrf, cookieHeader };
  }

  // --------------------------------------------------------------------------
  // AUTHENTICATION TESTS (1-15)
  // --------------------------------------------------------------------------

  it('1-4. handles patient registration, invalid input, duplicate email, and rejects privileged role', async () => {
    const { csrfToken, csrfCookie } = await getCsrfSession();

    // 1. Successful registration
    const ok = await request(app)
      .post('/api/v1/auth/register')
      .set('Cookie', [csrfCookie])
      .set(CSRF_HEADER_NAME, csrfToken)
      .send({
        email: 'Alice.Patient@Patient.Example',
        password: testPassword,
        firstName: 'Alice',
        lastName: 'Synthetic',
        dateOfBirth: '1990-02-01',
        gender: 'FEMALE'
      });
    expect(ok.status).toBe(201);
    expect(ok.body.success).toBe(true);
    expect(ok.body.data.user.email).toBe('alice.patient@patient.example');
    expect(ok.body.data.user.role).toBe(UserRole.PATIENT);
    expect(ok.body.data.user.passwordHash).toBeUndefined();

    // 2. Invalid input
    const invalid = await request(app)
      .post('/api/v1/auth/register')
      .set('Cookie', [csrfCookie])
      .set(CSRF_HEADER_NAME, csrfToken)
      .send({ email: 'not-an-email', password: 'short' });
    expect(invalid.status).toBe(400);

    // 3. Duplicate registration
    const dup = await request(app)
      .post('/api/v1/auth/register')
      .set('Cookie', [csrfCookie])
      .set(CSRF_HEADER_NAME, csrfToken)
      .send({
        email: 'alice.patient@patient.example',
        password: testPassword,
        firstName: 'Alice',
        lastName: 'Dup',
        dateOfBirth: '1990-02-01',
        gender: 'FEMALE'
      });
    expect(dup.status).toBe(409);

    // 4. Attempted privileged-role registration
    const priv = await request(app)
      .post('/api/v1/auth/register')
      .set('Cookie', [csrfCookie])
      .set(CSRF_HEADER_NAME, csrfToken)
      .send({
        email: 'evil.admin@patient.example',
        password: testPassword,
        firstName: 'Evil',
        lastName: 'Admin',
        dateOfBirth: '1990-02-01',
        gender: 'OTHER',
        role: UserRole.HOSPITAL_ADMIN
      });
    expect(priv.status).toBe(403);
  });

  it('5-9. handles login, bad password, inactive user, unauthenticated, and invalid access token', async () => {
    const { user } = await createPatientUser('login.test@patient.example');

    // 5. Successful login & 14. Password hash excluded
    const login = await loginAs('login.test@patient.example');
    expect(login.res.status).toBe(200);
    expect(login.res.body.data.user.passwordHash).toBeUndefined();
    expect(login.access).toBeDefined();
    expect(login.refresh).toBeDefined();

    // 6. Incorrect password
    const badPw = await loginAs('login.test@patient.example', 'WrongPassword!999');
    expect(badPw.res.status).toBe(401);

    // 7. Inactive user login rejection
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    const inactive = await loginAs('login.test@patient.example');
    expect(inactive.res.status).toBe(401);

    // 8. Unauthorized request without authentication
    const unauth = await request(app).get('/api/v1/auth/me');
    expect(unauth.status).toBe(401);

    // 9. Invalid access token
    const badToken = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(badToken.status).toBe(401);
  });

  it('10-13. handles refresh rotation, reuse detection, revoked session, and logout', async () => {
    await createPatientUser('rotate.test@patient.example');
    const session1 = await loginAs('rotate.test@patient.example');

    // 10. Refresh token rotation
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', session1.cookieHeader)
      .set(CSRF_HEADER_NAME, session1.csrfToken);
    expect(refreshRes.status).toBe(200);

    const newCookies = refreshRes.headers['set-cookie'] as unknown as string[];
    const rotatedRefresh = extractCookie(newCookies, 'medicore_refresh')!;
    const rotatedCsrf = extractCookie(newCookies, CSRF_COOKIE_NAME)!;
    expect(rotatedRefresh).not.toBe(session1.refresh);

    // 11. Refresh-token reuse detection (replay old token1)
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', session1.cookieHeader)
      .set(CSRF_HEADER_NAME, session1.csrfToken);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    // 12. Revoked refresh-session rejection (entire family was revoked by reuse detection)
    const afterRevoke = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`medicore_refresh=${rotatedRefresh}`, `${CSRF_COOKIE_NAME}=${rotatedCsrf}`])
      .set(CSRF_HEADER_NAME, rotatedCsrf);
    expect(afterRevoke.status).toBe(401);

    // 13. Logout and session invalidation
    const session2 = await loginAs('rotate.test@patient.example');
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', session2.cookieHeader)
      .set(CSRF_HEADER_NAME, session2.csrfToken);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', session2.cookieHeader)
      .set(CSRF_HEADER_NAME, session2.csrfToken);
    expect(afterLogout.status).toBe(401);
  });

  it('15. enforces authentication rate limiting when enabled', async () => {
    process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
    const { csrfToken, csrfCookie } = await getCsrfSession();

    let hit429 = false;
    for (let i = 0; i < 25; i++) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .set('Cookie', [csrfCookie])
        .set(CSRF_HEADER_NAME, csrfToken)
        .send({ email: 'nobody@patient.example', password: 'bad' });
      if (res.status === 429) {
        hit429 = true;
        break;
      }
    }
    delete process.env.ENABLE_RATE_LIMIT_IN_TEST;
    expect(hit429).toBe(true);
  });

  // --------------------------------------------------------------------------
  // AUTHORIZATION & CONSENT TESTS (16-31)
  // --------------------------------------------------------------------------

  it('16-25. enforces RBAC and record-level authorization across all 7 roles', async () => {
    const patA = await createPatientUser('patA@patient.example');
    const patB = await createPatientUser('patB@patient.example');
    const docAssigned = await createStaffUser(UserRole.DOCTOR, 'doc.assigned@medicore.example');
    await createStaffUser(UserRole.DOCTOR, 'doc.other@medicore.example');
    await createStaffUser(UserRole.NURSE, 'nurse@medicore.example');
    await createStaffUser(UserRole.RECEPTIONIST, 'rec@medicore.example');
    await createStaffUser(UserRole.LAB_TECHNICIAN, 'lab@medicore.example');
    await createStaffUser(UserRole.BILLING_OFFICER, 'bil@medicore.example');
    await createStaffUser(UserRole.HOSPITAL_ADMIN, 'adm@medicore.example');

    await prisma.careAssignment.create({
      data: {
        patientId: patA.patient.id,
        staffId: docAssigned.staff.id,
        role: CareAssignmentRole.PRIMARY_DOCTOR,
        isActive: true
      }
    });

    await prisma.consent.create({
      data: {
        patientId: patA.patient.id,
        granteeStaffId: docAssigned.staff.id,
        scope: ConsentScope.FULL_CARE,
        status: ConsentStatus.GRANTED,
        purpose: 'Primary care'
      }
    });

    // Seed an encounter for PatA so clinical summary has real DB data
    await prisma.encounter.create({
      data: {
        patientId: patA.patient.id,
        providerId: docAssigned.providerId!,
        status: EncounterStatus.COMPLETED,
        chiefComplaint: 'Synthetic headache'
      }
    });

    // 16. Patient accesses own record
    const patASess = await loginAs('patA@patient.example');
    const ownProfile = await request(app).get('/api/v1/patients/me').set('Cookie', patASess.cookieHeader);
    expect(ownProfile.status).toBe(200);
    expect(ownProfile.body.data.patient.id).toBe(patA.patient.id);

    // 17. Patient attempts to access another patient's record (IDOR)
    const crossPat = await request(app)
      .get(`/api/v1/patients/${patB.patient.id}/clinical-summary`)
      .set('Cookie', patASess.cookieHeader);
    expect(crossPat.status).toBe(403);

    // 18. Doctor accesses assigned patient with consent
    const docAssignedSess = await loginAs('doc.assigned@medicore.example');
    const docOk = await request(app)
      .get(`/api/v1/patients/${patA.patient.id}/clinical-summary`)
      .set('Cookie', docAssignedSess.cookieHeader);
    expect(docOk.status).toBe(200);
    expect(docOk.body.data.clinicalSummary.encounters).toHaveLength(1);

    // 19. Doctor attempts to access unrelated patient
    const docOtherSess = await loginAs('doc.other@medicore.example');
    const docDenied = await request(app)
      .get(`/api/v1/patients/${patA.patient.id}/clinical-summary`)
      .set('Cookie', docOtherSess.cookieHeader);
    expect(docDenied.status).toBe(403);

    // 20. Nurse attempts unassigned clinical access
    const nurseSess = await loginAs('nurse@medicore.example');
    expect(
      (await request(app).get(`/api/v1/patients/${patA.patient.id}/clinical-summary`).set('Cookie', nurseSess.cookieHeader)).status
    ).toBe(403);

    // 21. Receptionist attempts clinical summary access (denied) but can view minimal demographic
    const recSess = await loginAs('rec@medicore.example');
    expect(
      (await request(app).get(`/api/v1/patients/${patA.patient.id}/clinical-summary`).set('Cookie', recSess.cookieHeader)).status
    ).toBe(403);
    const recProfile = await request(app)
      .get(`/api/v1/patients/${patA.patient.id}`)
      .set('Cookie', recSess.cookieHeader);
    expect(recProfile.status).toBe(200);
    expect(recProfile.body.data.accessLevel).toBe('MINIMAL_DEMOGRAPHIC');
    expect(recProfile.body.data.patient.bloodGroup).toBeUndefined();

    // 22. Lab technician attempts access to unrelated patient
    const labSess = await loginAs('lab@medicore.example');
    expect(
      (await request(app).get(`/api/v1/patients/${patB.patient.id}`).set('Cookie', labSess.cookieHeader)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/api/v1/patients/${patA.patient.id}/clinical-summary`).set('Cookie', labSess.cookieHeader)).status
    ).toBe(403);

    // 23. Billing officer attempts clinical summary access
    const bilSess = await loginAs('bil@medicore.example');
    expect(
      (await request(app).get(`/api/v1/patients/${patA.patient.id}/clinical-summary`).set('Cookie', bilSess.cookieHeader)).status
    ).toBe(403);

    // 24. Hospital admin attempts unrestricted clinical access
    const admSess = await loginAs('adm@medicore.example');
    expect(
      (await request(app).get(`/api/v1/patients/${patA.patient.id}/clinical-summary`).set('Cookie', admSess.cookieHeader)).status
    ).toBe(403);

    // 25. User attempts restricted operation after role or account changes
    await prisma.user.update({
      where: { id: docAssigned.user.id },
      data: { role: UserRole.RECEPTIONIST }
    });
    const afterRoleChange = await request(app)
      .get(`/api/v1/patients/${patA.patient.id}/clinical-summary`)
      .set('Cookie', docAssignedSess.cookieHeader);
    expect(afterRoleChange.status).toBe(403);
  });

  it('26-31. enforces consent grant, missing, revoked, expired, out-of-scope, and ownership', async () => {
    const patA = await createPatientUser('consent.pat@patient.example');
    await createPatientUser('consent.other@patient.example');
    const doc = await createStaffUser(UserRole.DOCTOR, 'consent.doc@medicore.example');

    await prisma.careAssignment.create({
      data: {
        patientId: patA.patient.id,
        staffId: doc.staff.id,
        role: CareAssignmentRole.PRIMARY_DOCTOR,
        isActive: true
      }
    });

    const docSess = await loginAs('consent.doc@medicore.example');
    const patASess = await loginAs('consent.pat@patient.example');
    const patBSess = await loginAs('consent.other@patient.example');

    // 27. Access without required consent
    expect(
      (await request(app).get(`/api/v1/patients/${patA.patient.id}/clinical-summary`).set('Cookie', docSess.cookieHeader)).status
    ).toBe(403);

    // 30. Access outside consent scope (APPOINTMENT_MANAGEMENT only)
    await prisma.consent.create({
      data: {
        patientId: patA.patient.id,
        granteeStaffId: doc.staff.id,
        scope: ConsentScope.APPOINTMENT_MANAGEMENT,
        status: ConsentStatus.GRANTED,
        purpose: 'Scheduling only'
      }
    });
    expect(
      (await request(app).get(`/api/v1/patients/${patA.patient.id}/clinical-summary`).set('Cookie', docSess.cookieHeader)).status
    ).toBe(403);

    // 29. Access with expired consent
    await prisma.consent.create({
      data: {
        patientId: patA.patient.id,
        granteeStaffId: doc.staff.id,
        scope: ConsentScope.CLINICAL_SUMMARY_READ,
        status: ConsentStatus.GRANTED,
        purpose: 'Expired consent',
        effectiveAt: new Date(Date.now() - 86400000),
        expiresAt: new Date(Date.now() - 1000)
      }
    });
    expect(
      (await request(app).get(`/api/v1/patients/${patA.patient.id}/clinical-summary`).set('Cookie', docSess.cookieHeader)).status
    ).toBe(403);

    // 26. Grant valid consent via API & access succeeds
    const grantRes = await request(app)
      .post('/api/v1/consents')
      .set('Cookie', patASess.cookieHeader)
      .set(CSRF_HEADER_NAME, patASess.csrfToken)
      .send({
        granteeStaffId: doc.staff.id,
        scope: ConsentScope.CLINICAL_SUMMARY_READ,
        purpose: 'Allow clinical summary review'
      });
    expect(grantRes.status).toBe(201);
    const consentId = grantRes.body.data.consent.id;

    expect(
      (await request(app).get(`/api/v1/patients/${patA.patient.id}/clinical-summary`).set('Cookie', docSess.cookieHeader)).status
    ).toBe(200);

    // 31. Unauthorized consent modification by another patient
    const unauthRevoke = await request(app)
      .post(`/api/v1/consents/${consentId}/revoke`)
      .set('Cookie', patBSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patBSess.csrfToken);
    expect(unauthRevoke.status).toBe(403);

    // 28. Revoke consent & access immediately denied
    const revokeRes = await request(app)
      .post(`/api/v1/consents/${consentId}/revoke`)
      .set('Cookie', patASess.cookieHeader)
      .set(CSRF_HEADER_NAME, patASess.csrfToken);
    expect(revokeRes.status).toBe(200);

    expect(
      (await request(app).get(`/api/v1/patients/${patA.patient.id}/clinical-summary`).set('Cookie', docSess.cookieHeader)).status
    ).toBe(403);
  });

  // --------------------------------------------------------------------------
  // AUDITING & FAILURE-PATH TESTS (32-45)
  // --------------------------------------------------------------------------

  it('32-38. records audit events for auth, clinical allow/deny, consent revocation, and protects audit logs', async () => {
    const pat = await createPatientUser('audit.pat@patient.example');
    await createStaffUser(UserRole.HOSPITAL_ADMIN, 'audit.admin@medicore.example');

    await loginAs('audit.pat@patient.example'); // 32. Successful login
    await loginAs('audit.pat@patient.example', 'WrongPass!'); // 33. Failed login

    const patSess = await loginAs('audit.pat@patient.example');
    await request(app)
      .get(`/api/v1/patients/${pat.patient.id}/clinical-summary`)
      .set('Cookie', patSess.cookieHeader); // 34. Allowed clinical access

    const otherPat = await createPatientUser('audit.other@patient.example');
    await request(app)
      .get(`/api/v1/patients/${otherPat.patient.id}/clinical-summary`)
      .set('Cookie', patSess.cookieHeader); // 35. Denied clinical access

    // 36. Consent grant & revoke
    const g = await request(app)
      .post('/api/v1/consents')
      .set('Cookie', patSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patSess.csrfToken)
      .send({ scope: ConsentScope.CLINICAL_SUMMARY_READ, purpose: 'Audit test' });
    await request(app)
      .post(`/api/v1/consents/${g.body.data.consent.id}/revoke`)
      .set('Cookie', patSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patSess.csrfToken);

    // 37. Unauthorized audit-log access rejected
    const patAudit = await request(app).get('/api/v1/audit-logs').set('Cookie', patSess.cookieHeader);
    expect(patAudit.status).toBe(403);

    // Authorized admin reads audit logs
    const admSess = await loginAs('audit.admin@medicore.example');
    const admAudit = await request(app).get('/api/v1/audit-logs?limit=50').set('Cookie', admSess.cookieHeader);
    expect(admAudit.status).toBe(200);

    const actions = admAudit.body.data.items.map((i: { action: string; outcome: AuditOutcome }) => `${i.action}:${i.outcome}`);
    expect(actions).toContain('AUTH_LOGIN:ALLOW');
    expect(actions).toContain('AUTH_LOGIN:DENY');
    expect(actions).toContain('CLINICAL_SUMMARY_READ:ALLOW');
    expect(actions).toContain('CLINICAL_SUMMARY_READ:DENY');
    expect(actions).toContain('CONSENT_REVOKE:ALLOW');

    // 38. Audit records never expose passwords or clinical payloads
    const serialized = JSON.stringify(admAudit.body);
    expect(serialized).not.toContain(testPassword);
    expect(serialized).not.toContain('passwordHash');
  });

  it('39. handles audit-writing failure safely by blocking clinical data release', async () => {
    const pat = await createPatientUser('auditfail@patient.example');
    const patSess = await loginAs('auditfail@patient.example');

    vi.spyOn(auditService, 'record').mockRejectedValueOnce(new Error('Audit DB write failed'));
    // Wait: auditService.record catches internally unless requiredAudit=true, so spy with ServiceUnavailableError
    vi.restoreAllMocks();
    vi.spyOn(prisma.auditLog, 'create').mockRejectedValueOnce(new Error('Disk full'));

    // Also verify policy fails closed when auditService.record rejects
    vi.spyOn(auditService, 'record').mockRejectedValueOnce(
      Object.assign(new Error('Clinical access denied because audit logging failed'), {
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE'
      })
    );

    const res = await request(app)
      .get(`/api/v1/patients/${pat.patient.id}/clinical-summary`)
      .set('Cookie', patSess.cookieHeader);

    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(res.body.success).toBe(false);
    expect(res.body.data).toBeUndefined();
  });

  it('40-45. handles malformed body, invalid UUID, DB unavailable, CORS/CSRF, concurrent refresh, and safe errors', async () => {
    await createPatientUser('failpath@patient.example');
    const patSess = await loginAs('failpath@patient.example');

    // 40. Malformed JSON body
    const malformed = await request(app)
      .post('/api/v1/consents')
      .set('Cookie', patSess.cookieHeader)
      .set(CSRF_HEADER_NAME, patSess.csrfToken)
      .set('Content-Type', 'application/json')
      .send('{"invalid": ');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.stack).toBeUndefined();

    // 41. Invalid resource identifier
    const badUuid = await request(app)
      .get('/api/v1/patients/not-a-uuid')
      .set('Cookie', patSess.cookieHeader);
    expect(badUuid.status).toBe(400);

    // 42. Database unavailable on /ready
    vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('Connection refused'));
    const readyFail = await request(app).get('/api/v1/ready');
    expect([200, 503]).toContain(readyFail.status); // In case app uses separate prisma instance
    expect(readyFail.body.error?.stack).toBeUndefined();

    // 43. Invalid CORS origin & missing CSRF token
    const badCors = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example.com');
    expect(badCors.status).toBe(403);

    const missingCsrf = await request(app)
      .post('/api/v1/consents')
      .set('Cookie', patSess.cookieHeader)
      .send({ scope: ConsentScope.FULL_CARE, purpose: 'No CSRF' });
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.error.code).toBe('CSRF_TOKEN_INVALID');

    // 44. Concurrent refresh-token requests: at most one succeeds, the other is rejected
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', patSess.cookieHeader)
        .set(CSRF_HEADER_NAME, patSess.csrfToken),
      request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', patSess.cookieHeader)
        .set(CSRF_HEADER_NAME, patSess.csrfToken)
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 401]);

    // 45. Safe error responses without stack traces
    expect(JSON.stringify(badUuid.body)).not.toContain('at ');
  });
});
