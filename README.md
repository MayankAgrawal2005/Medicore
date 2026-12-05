# MediCore — Hospital, Appointment & Patient Care Management Platform

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Overview
MediCore is a modular healthcare operations simulation platform built across 15 technical assessments. **Phases 01–03** deliver:
- **Phase 01 (A03, A04):** PostgreSQL + Prisma clinical schema (`btree_gist` overlap exclusion, composite FKs), Argon2id, JWT + rotating refresh sessions, RBAC, record-level authorization, consent checks, append-only audit logging, CSRF/CORS/Helmet/rate limiting.
- **Phase 02 (A01, A02, A07):** 7-role Next.js App Router frontend (55 compiled routes), complete hospital REST APIs, and appointment/care workflow engine (IST availability, waitlist, encounters, vitals, prescriptions, labs, simulated INR billing).
- **Phase 03 (A05, A06, A08, A09):** Python clinical data processing & benchmarking, FastAPI operational analytics microservice + Express `HOSPITAL_ADMIN` proxy, FHIR R4 mock server, Mailpit SMTP & SMS sandboxes, BullMQ/Redis outbox worker, HMAC webhooks, and multi-stage non-root Docker Compose stack (`full` profile).

## Repository Structure
- `apps/backend` — Express.js + TypeScript + Prisma REST API
- `apps/frontend` — Next.js App Router + TypeScript + Tailwind CSS (Phase 01 minimal foundation)
- `packages/shared` — Shared TypeScript types, enums, and response contracts
- `apps/analytics` — Python 3.11 + FastAPI clinical data processing & operational analytics service (Phase 03)
- `integrations` — Local FHIR R4 mock server & SMS sandbox (Phase 03)
- `docs/` — Requirements, architecture diagrams, security policies, and assessment reports
- `evidence/` — Sanitized test, migration, screenshot, Docker, and security scan evidence (`phase-01/`, `phase-02/`, `phase-03/`)

## Development Commands
```bash
npm run dev              # Start backend and frontend in dev mode
npm run dev:backend      # Start Express backend only
npm run dev:frontend     # Start Next.js frontend only
npm run dev:analytics    # Start FastAPI clinical analytics service
npm run dev:worker       # Start BullMQ background worker
npm run build            # Build shared, backend, and frontend workspaces
npm run lint             # Lint backend and frontend
npm run typecheck        # Type-check all workspaces
npm run test             # Run backend & database test suites
npm run test:db          # Run Assessment 03 database integration tests
npm run test:backend     # Run Assessment 04 security tests
npm run test:api         # Run Assessment 02 hospital API tests
npm run test:workflow    # Run Assessment 07 care workflow tests
npm run test:integrations# Run Assessment 06 & 08 integration tests
npm run test:analytics   # Run Assessment 05 & 06 Python pytest suite
npm run test:frontend    # Run Assessment 01 frontend component tests
npm run test:e2e         # Run Playwright E2E suite
npm run test:coverage    # Run backend tests with v8 coverage report
npm run db:generate      # Generate Prisma Client
npm run db:migrate:dev   # Create/apply local dev migration
npm run db:migrate:deploy# Apply migrations to target database
npm run db:seed          # Run idempotent synthetic seed
npm run security:scan    # Scan working tree, staged diff, and git history for secrets
```

## Setup (Phase 01)
1. Copy `apps/backend/.env.example` to `apps/backend/.env` and `apps/frontend/.env.example` to `apps/frontend/.env`.
2. Configure `TEST_DATABASE_URL` (local PostgreSQL test DB) and `DATABASE_URL` / `DIRECT_URL` (Supabase PostgreSQL) plus `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `SEED_DEFAULT_PASSWORD`.
3. Install dependencies: `npm ci`
4. Generate Prisma Client: `npm run db:generate`
5. Start local test infrastructure: `docker-compose up -d`
6. Run tests: `npm run test`
