# Assessment Traceability Matrix

| Assessment | Title | Phase | Primary Artifacts / Modules | Status |
|---|---|---|---|---|
| 01 | Healthcare role-based frontend | 02 | `apps/frontend/src/app/**`, `components/`, `tests/components.test.tsx` | COMPLETE |
| 02 | Hospital backend APIs | 02 | `apps/backend/src/modules/*`, `tests/api/assessment02.api.test.ts` | COMPLETE |
| 03 | Clinical relational database | 01 | `apps/backend/prisma/schema.prisma`, `migrations/`, `seed.ts`, `tests/db/` | COMPLETE (Regression PASS) |
| 04 | Clinical data security | 01 | `apps/backend/src/modules/{auth,authorization,patients,consents,audit}`, `tests/security/` | COMPLETE (Regression PASS) |
| 05 | Python clinical data processing | 03 | `apps/analytics` | NOT STARTED |
| 06 | FastAPI clinical analytics | 03 | `apps/analytics` | NOT STARTED |
| 07 | Appointment and care workflow engine | 02 | `apps/backend/src/modules/{appointments,encounters,prescriptions,labs,billing}`, `utils/timezone.ts`, `services/idempotency.service.ts` | COMPLETE |
| 08 | Healthcare interoperability | 03 | `integrations/` | NOT STARTED |
| 09 | Docker healthcare environment | 03 | `docker-compose.yml` (test DB & Redis only) | FOUNDATION ONLY |
| 10 | Git and clinical change review | 04 | Branching strategy & commit discipline | FOUNDATION ONLY |
| 11 | Healthcare CI/CD | 04 | `.github/workflows/ci-quality.yml` | FOUNDATION ONLY |
| 12 | Privacy and workflow testing | 04 | `apps/backend/tests/`, `tests/e2e/` | FOUNDATION ONLY |
| 13 | Healthcare API documentation | 04 | Endpoint tables in `docs/assessments/` | FOUNDATION ONLY |
| 14 | Secure hospital deployment | 05 | `docs/deployment/` | NOT STARTED |
| 15 | Healthcare incident simulation | 05 | `docs/incidents/` | NOT STARTED |
