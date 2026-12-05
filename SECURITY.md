# SECURITY.md — MediCore Security Architecture & Policy

> "MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use."

## 1. Secret Handling Policy
- Real credentials, connection strings, private keys, and `.env` files are excluded via `.gitignore` and `.dockerignore`.
- Only `.env.example` templates with empty/placeholder values are committed.
- `npm run security:scan` (`scripts/secret-scan.mjs`) scans the working tree, staged diff, and Git commit history before commits.
- Server-side secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `DATABASE_URL`) are never exposed via `NEXT_PUBLIC_` variables or API responses.

## 2. Synthetic Data Restrictions
- All patients, staff, encounters, diagnoses, prescriptions, lab orders/results, invoices, and payments are 100% synthetic.
- Reserved example email domains (`@medicore.example`, `@patient.example`) are used for seeded accounts.
- Real identity documents (Aadhaar, PAN, SSN, passport) are prohibited.

## 3. Authentication Architecture
- **Password Hashing:** Argon2id (`argon2` package) with memory-hard parameters.
- **Access Tokens:** Short-lived JWT (15m) signed with `JWT_ACCESS_SECRET` (HS256, validated `iss`, `aud`, `exp`, `alg`).
- **Refresh Tokens:** 7-day rotating tokens signed with `JWT_REFRESH_SECRET`. Only a SHA-256 hash of the refresh token is persisted in `RefreshSession`.
- **Token Reuse Detection:** Presenting a previously rotated/revoked refresh token revokes the entire session family (`familyId`) inside a database transaction and logs an audit event.
- **Cookies:** `HttpOnly`, `SameSite=Lax`, `Secure` in production (`NODE_ENV=production`), restricted paths.
- **Session Verification:** Protected requests verify both JWT signature/claims and active server-side `User.isActive` + current `User.role` in PostgreSQL.

## 4. Role-Based Access Control (RBAC)
Controlled `UserRole` enum:
- `PATIENT`
- `RECEPTIONIST`
- `DOCTOR`
- `NURSE`
- `LAB_TECHNICIAN`
- `BILLING_OFFICER`
- `HOSPITAL_ADMIN`

Deny-by-default authorization: role membership alone never grants unrestricted clinical record access.

## 5. Record-Level Authorization & IDOR Prevention
Every clinical/patient endpoint enforces:
1. Valid authenticated session & active user account.
2. Required role permission.
3. Resource ownership (`Patient.userId === actor.userId`) or active `CareAssignment` (for `DOCTOR`/`NURSE`) or authorized `LabOrder` relationship (for `LAB_TECHNICIAN`).
4. `HOSPITAL_ADMIN` is explicitly denied unrestricted clinical summary access and cannot bypass consent checks.
5. Client-supplied `patientId` or `role` in request bodies/headers is never trusted over server-side session and database relationships.

## 6. Consent Enforcement
- Clinical summary access for non-patient care staff (`DOCTOR`, `NURSE`) requires an active, non-revoked, non-expired `Consent` record whose `scope` covers the requested clinical operation (e.g., `CLINICAL_SUMMARY_READ`, `FULL_CARE`).
- Revoking a consent takes effect immediately on all subsequent requests.
- No break-glass/emergency bypass exists in Phase 01.

## 7. Audit Logging
- Persistent append-only `AuditLog` table in PostgreSQL.
- Records: `id`, `createdAt`, `actorUserId`, `actorRole`, `action`, `resourceType`, `resourceId`, `outcome` (`ALLOW`/`DENY`/`ERROR`), `requestId`, `reasonCode`.
- Never stores passwords, hashes, JWTs, refresh tokens, database credentials, or clinical payloads.
- Denied access attempts are logged outside any rolled-back business transaction so they are never lost.
- Clinical data is not released if required access auditing fails.

## 8. Database Security
- Prisma parameterized queries prevent SQL injection.
- TLS with certificate verification is required for Supabase connections; `NODE_TLS_REJECT_UNAUTHORIZED=0` is strictly prohibited.
- Appointment overlaps are prevented at the PostgreSQL level via a `btree_gist` `EXCLUDE USING gist` constraint.
- Automated tests enforce a strict `TEST_DATABASE_URL` guard refusing to run destructive operations against non-test or Supabase hosts.

## 9. Phase 03 Interservice & Container Security
- **Internal Service Tokens:** FastAPI (`analytics`), `fhir-mock`, and `sms-sandbox` require `X-Internal-Service-Token` validated with constant-time `hmac.compare_digest` / `crypto.timingSafeEqual`.
- **Payload Minimization:** Express analytics proxy sends only aggregated IDs, timestamps, statuses, department labels, birth year, and gender to FastAPI — never patient names, emails, or clinical notes.
- **Webhook Verification:** `/api/v1/integrations/webhooks/delivery` verifies `X-Webhook-Signature` (HMAC-SHA256) and rejects replayed event IDs via `IdempotencyRecord`.
- **Non-Root Containers:** All custom Docker images (`backend`, `worker`, `frontend`, `analytics`, `fhir-mock`, `sms-sandbox`) run as unprivileged non-root users on a private bridge network with `127.0.0.1`-bound host ports and runtime-mounted CA certificates.

## 9. Incident Reporting & Known Limitations
- Phase 01 implements core auth, RBAC, consent, and audit foundations. Full workflow endpoints (appointments, encounters, prescriptions, labs, billing) are scheduled for Phase 02.
- Audit log immutability at the DB-role level (revoking `UPDATE`/`DELETE` on `audit_logs` for the app runtime role) should be enforced in managed PostgreSQL role configuration during Phase 05 deployment hardening.
