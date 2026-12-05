# Integration Limitations & Phase Boundaries

## Phase 01 Scope Boundaries
- **Implemented in Phase 01:**
  - Monorepo foundation (`apps/backend`, `apps/frontend`, `packages/shared`)
  - Complete Assessment 03 PostgreSQL clinical schema, migrations, `btree_gist` overlap constraint, and synthetic seed
  - Assessment 04 Express security foundation: Auth (register/login/refresh/logout/me), Argon2id, rotating refresh tokens with reuse detection, RBAC, record-level authorization, consent enforcement, append-only audit logging, CSRF/CORS/Helmet/rate limiting
  - Minimal Next.js frontend shell with educational disclaimer
- **Deferred to Future Phases (Not Implemented Yet):**
  - Full role-based UI dashboards (Assessment 01 — Phase 02)
  - Full hospital REST APIs for appointments, encounters, prescriptions, labs, billing (Assessments 02 & 07 — Phase 02)
  - Python clinical processing & FastAPI analytics (Assessments 05 & 06 — Phase 03)
  - Local FHIR R4 mock server, Mailpit email sandbox, SMS sandbox, Redis/BullMQ workers (Assessment 08 — Phase 03)
  - Full Dockerfiles & production Caddy reverse proxy (Assessments 09 & 14 — Phases 03 & 05)
  - OpenAPI/Postman docs & full CI/CD release pipeline (Assessments 11 & 13 — Phase 04)
