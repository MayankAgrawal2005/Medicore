# Assessment Traceability Matrix

| Assessment | Title | Phase | Primary Artifacts / Modules | Status |
|---|---|---|---|---|
| 01 | Healthcare role-based frontend | 02 | `apps/frontend` (minimal shell only in Phase 01) | NOT STARTED |
| 02 | Hospital backend APIs | 02 | `apps/backend/src/modules/*` | NOT STARTED |
| 03 | Clinical relational database | 01 | `apps/backend/prisma/schema.prisma`, `migrations/`, `seed.ts`, `tests/db/` | IN PROGRESS |
| 04 | Clinical data security | 01 | `apps/backend/src/modules/{auth,authorization,patients,consents,audit}`, `middleware/`, `tests/security/` | IN PROGRESS |
| 05 | Python clinical data processing | 03 | `apps/analytics` | NOT STARTED |
| 06 | FastAPI clinical analytics | 03 | `apps/analytics` | NOT STARTED |
| 07 | Appointment and care workflow engine | 02 | `apps/backend` | NOT STARTED |
| 08 | Healthcare interoperability | 03 | `integrations/` | NOT STARTED |
| 09 | Docker healthcare environment | 03 | `docker-compose.yml` (test DB & Redis only in Phase 01) | FOUNDATION ONLY |
| 10 | Git and clinical change review | 04 | Branching strategy & commit discipline | FOUNDATION ONLY |
| 11 | Healthcare CI/CD | 04 | `.github/workflows/ci-quality.yml` (minimal Phase 01 CI) | FOUNDATION ONLY |
| 12 | Privacy and workflow testing | 04 | `apps/backend/tests/` (Phase 01 unit/integration) | FOUNDATION ONLY |
| 13 | Healthcare API documentation | 04 | `docs/api/` | NOT STARTED |
| 14 | Secure hospital deployment | 05 | `docs/deployment/` | NOT STARTED |
| 15 | Healthcare incident simulation | 05 | `docs/incidents/` | NOT STARTED |
