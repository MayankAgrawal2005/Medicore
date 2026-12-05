# MediCore — Initial System Architecture (Phase 01)

> "MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use."

```mermaid
flowchart LR
  User["Browser Client (Next.js App Router)"] -->|"HTTPS / Cookies + CSRF"| API["Express.js REST API (/api/v1)"]
  API -->|"Prisma ORM (TLS)"| Supabase["Supabase PostgreSQL (Primary Cloud DB)"]
  TestRunner["Vitest + Supertest"] -->|"Prisma ORM (Localhost:5433)"| TestPG["Isolated PostgreSQL Test DB"]
  API -.->|"Phase 03 Planned"| Redis["Redis 7 (Localhost:6379)"]
  API -.->|"Phase 03 Planned"| FastAPI["FastAPI Clinical Analytics"]
  API -.->|"Phase 03 Planned"| FHIR["Local FHIR R4 & Mailpit Sandboxes"]
```

## Service Boundaries (Phase 01)
- **Next.js Frontend (`apps/frontend`):** Educational shell, disclaimer, and future role-based UI (Phase 02). Never connects directly to PostgreSQL or holds server secrets.
- **Express Backend (`apps/backend`):** Primary business & security API. Owns authentication, session rotation, RBAC, record-level authorization, consent checks, and audit logging.
- **Supabase PostgreSQL:** Primary cloud system of record, managed exclusively via Prisma migrations.
- **Local PostgreSQL Test DB:** Isolated database for automated Vitest/Supertest integration tests.
