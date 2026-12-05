# MediCore — Hospital, Appointment & Patient Care Management Platform

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Overview
MediCore is a modular healthcare operations simulation platform built across 15 technical assessments. **Phase 01** delivers:
- Monorepo project foundation (`apps/backend`, `apps/frontend`, `packages/shared`)
- **Assessment 03:** Clinical Relational Database (PostgreSQL + Prisma ORM + `btree_gist` appointment overlap exclusion constraint + synthetic seed)
- **Assessment 04:** Clinical Data Security (Argon2id, JWT + rotating refresh tokens with reuse detection, RBAC, record-level authorization, consent checks, append-only audit logging, CSRF/CORS/Helmet/rate limiting)

## Repository Structure
- `apps/backend` — Express.js + TypeScript + Prisma REST API
- `apps/frontend` — Next.js App Router + TypeScript + Tailwind CSS (Phase 01 minimal foundation)
- `packages/shared` — Shared TypeScript types, enums, and response contracts
- `apps/analytics` — Placeholder for Phase 03 Python/FastAPI service
- `integrations` — Placeholder for Phase 03 FHIR R4 & notification sandboxes
- `docs/` — Requirements, architecture diagrams, security policies, and assessment reports
- `evidence/phase-01/` — Sanitized test, migration, and security scan evidence

## Development Commands
```bash
npm run dev              # Start backend and frontend in dev mode
npm run dev:backend      # Start Express backend only
npm run dev:frontend     # Start Next.js frontend only
npm run build            # Build shared, backend, and frontend workspaces
npm run lint             # Lint backend and frontend
npm run typecheck        # Type-check all workspaces
npm run test             # Run backend & database test suites
npm run test:db          # Run Assessment 03 database integration tests
npm run test:backend     # Run Assessment 04 security & API tests
npm run test:coverage    # Run tests with coverage report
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
