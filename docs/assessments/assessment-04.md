# Assessment 04 — Clinical Data Security

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Official Objective
Implement least-privilege RBAC, record-level authorization, consent checks, secure sessions, audit logging, and protection against insecure direct object references (IDOR).

## Implemented Security Controls
- **Authentication & Sessions (`apps/backend/src/modules/auth/`):**
  - Argon2id password hashing (`argon2`).
  - Public `/api/v1/auth/register` restricted to `PATIENT` accounts only (privileged role attempts rejected with `403 Forbidden`).
  - JWT access tokens (15m, HS256, validated `iss`, `aud`, `exp`) + rotating 7-day refresh tokens stored as SHA-256 hashes in `RefreshSession`.
  - Refresh-token reuse detection revokes the entire `familyId` atomically inside a Prisma transaction and records an `AUTH_REFRESH_REUSE_DETECTED` audit event.
  - `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies; live `User.isActive` and `User.role` re-verified from PostgreSQL on every protected request.
- **RBAC, Record-Level Authorization & Consent (`apps/backend/src/modules/authorization/`):**
  - Deny-by-default 7-role RBAC.
  - `PATIENT`: self-access only; cross-patient requests rejected (`403`) and audited.
  - `DOCTOR` / `NURSE`: require active `CareAssignment` AND active, non-revoked, non-expired, in-scope `Consent` (`CLINICAL_SUMMARY_READ` or `FULL_CARE`) for clinical summaries.
  - `RECEPTIONIST` / `BILLING_OFFICER`: minimal demographic view only on `/patients/:id`; denied `/clinical-summary`.
  - `LAB_TECHNICIAN`: minimal demographic view only when an authorized `LabOrder` exists; denied `/clinical-summary`.
  - `HOSPITAL_ADMIN`: authorized for `/audit-logs`; explicitly denied unrestricted clinical summary access.
- **Append-Only Audit Logging (`apps/backend/src/modules/audit/`):**
  - Records allow/deny/error events without storing passwords, hashes, JWTs, or clinical payloads.
  - Clinical access fails closed (`503`) if mandatory audit persistence fails.
- **Middleware (`apps/backend/src/middleware/`):**
  - Helmet, strict origin-allowlist CORS, JSON size limit (`100kb`), auth/API rate limiters, double-submit CSRF protection, request IDs, and sanitized error responses (no stack traces).

## Verification & Evidence
- **Automated Tests (`npm run test:backend`):** 9/9 test blocks (covering all 45 security, auth, RBAC, consent, audit, IDOR, and failure-path scenarios) passed.
- **Evidence:** `evidence/phase-01/assessment-04-tests.txt`, `evidence/phase-01/coverage-summary.txt`, `evidence/phase-01/api-verification.txt`.
- **Architecture Diagrams:** `docs/architecture/authentication-flow.md`, `docs/architecture/authorization-matrix.md`.
