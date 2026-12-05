# AGENTS.md — Permanent Instructions for AI Coding Agents

## 1. Project Identity
- **Project:** MediCore — Hospital, Appointment & Patient Care Management Platform
- **Disclaimer:** "MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use."
- **Authoritative Requirements:** `Medicore (1).docx` (local handbook, ignored from Git) and `REQUIREMENTS.md`.

## 2. Mandatory Pre-Work Rules
1. **Always read `PROGRESS.md` first** before starting any future phase or task.
2. **Preserve working implementations.** Do not rewrite working code, weaken security, or delete valid migrations/tests.
3. **Stop after the requested phase.** Do not start future phases or unrelated features unless explicitly instructed.
4. **No unauthorized technology substitutions.** Any change to the approved stack requires explicit evaluator approval documented in `docs/APPROVALS.md`.
5. **Mandatory UAT & Deployment Gate.** Public deployment is prohibited until the user has completed manual user acceptance testing, all blocking defects have been resolved, and the user has explicitly approved deployment.

## 3. Approved Technology Stack
- **Frontend:** React, Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Lucide React, TanStack Query, React Hook Form, Zod, Recharts (Phase 02+).
- **Backend:** Node.js, Express.js, TypeScript, REST API, Modular service architecture, Prisma ORM, Zod validation.
- **Database:** Supabase PostgreSQL (primary cloud DB), Prisma ORM, isolated local PostgreSQL (automated tests). No MongoDB, Firebase, SQLite, or Supabase Auth.
- **Auth & Security:** JWT access tokens (15m), rotating refresh tokens (7d) with server-side session tracking & reuse detection, HTTP-only cookies, Argon2id password hashing, RBAC, record-level authorization, consent-aware authorization, CSRF protection, strict CORS, rate limiting, Helmet.
- **Future Services (Phase 03+):** Python 3, FastAPI, Pydantic, Redis, BullMQ, local FHIR R4 mock server, Mailpit, local SMS sandbox.
- **Testing:** Vitest, Supertest, React Testing Library, pytest, HTTPX, Playwright.
- **DevOps:** Git, GitHub, Docker, Docker Compose, GitHub Actions, Caddy reverse proxy (Phase 05).

## 4. Five-Phase Development Roadmap
- **Phase 01:** Project initialization, Assessment 03 (Clinical Relational Database), Assessment 04 (Clinical Data Security)
- **Phase 02:** Assessments 01, 02, 07 (Role-based frontend, Hospital REST APIs, Appointment & care workflow engine)
- **Phase 03:** Assessments 05, 06, 08, 09 (Python clinical processing, FastAPI analytics, FHIR & sandbox notifications, Full Docker environment)
- **Phase 04:** Assessments 10, 11, 12, 13 (Git/clinical change review, CI/CD, Privacy & workflow testing, API documentation)
- **Phase 05:** Assessments 14, 15 (Secure deployment, Healthcare incident simulations, Final verification)

## 5. GitHub Branch Strategy
- Only three major feature branches:
  1. `feat/core-platform` (Assessments 03, 04, 01, 02, 07)
  2. `feat/analytics-integrations` (Assessments 05, 06, 08, 09)
  3. `feat/release-readiness` (Assessments 10, 11, 12, 13, 14, 15)
- **Never** squash-merge; preserve assessment-specific commit history.
- **Never** force-push, commit `.env` files, or commit secrets.

## 6. Synthetic Data & Free-Tier Policy
- Exclusively synthetic patients, staff, clinical records, and simulated billing.
- Zero real PHI, PII, Aadhaar/PAN, real payment gateways, payroll, insurance claims, or AI medical diagnoses.
- Target project budget is zero; no paid APIs or auto-billing trials.

## 7. Testing & Verification Policy
- Never skip tests or weaken validation to make tests pass.
- Automated tests must run against the isolated local PostgreSQL test database (`TEST_DATABASE_URL`), never against Supabase.
- Never fabricate test results, coverage, or evaluator approvals.
