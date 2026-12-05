# Assessment Traceability Matrix

| Assessment | Title | Phase | Primary Artifacts / Modules | Status |
|---|---|---|---|---|
| 01 | Healthcare role-based frontend | 02 | `apps/frontend/src/app/**`, `components/`, `tests/components.test.tsx` | COMPLETE (Regression PASS) |
| 02 | Hospital backend APIs | 02 | `apps/backend/src/modules/*`, `tests/api/assessment02.api.test.ts` | COMPLETE (Regression PASS) |
| 03 | Clinical relational database | 01 | `apps/backend/prisma/schema.prisma`, `migrations/`, `seed.ts`, `tests/db/` | COMPLETE (Regression PASS) |
| 04 | Clinical data security | 01 | `apps/backend/src/modules/{auth,authorization,patients,consents,audit}`, `tests/security/` | COMPLETE (Regression PASS) |
| 05 | Python clinical data processing | 03 | `apps/analytics/app/services/processing.py`, `datasets/`, `scripts/`, `tests/` | COMPLETE |
| 06 | FastAPI clinical analytics | 03 | `apps/analytics/app/routers/analytics.py`, `apps/backend/src/modules/analytics/`, `/admin/analytics` | COMPLETE |
| 07 | Appointment and care workflow engine | 02 | `apps/backend/src/modules/{appointments,encounters,prescriptions,labs,billing}`, `utils/timezone.ts`, `services/idempotency.service.ts` | COMPLETE (Regression PASS) |
| 08 | Healthcare interoperability | 03 | `integrations/{fhir-mock,sms-sandbox}`, `apps/backend/src/modules/integrations/`, `workers/worker.ts`, `/admin/integrations` | COMPLETE |
| 09 | Docker healthcare environment | 03 | `docker-compose.yml` (`full` profile), multi-stage non-root Dockerfiles | COMPLETE |
| 10 | Git and clinical change review | 04 | `.github/pull_request_template.md`, `main` branch protection, Issues `#3-#5`, `docs/assessments/assessment-10.md` | PARTIAL (Peer review pending) |
| 11 | Healthcare CI/CD | 04 | `.github/workflows/{ci-quality.yml,release.yml}`, `docs/architecture/ci-cd-pipeline.md`, Docker rehearsal | PARTIAL (Hosted staging pending) |
| 12 | Privacy and workflow testing | 04 | `tests/workflow/assessment12.privacy_workflow.test.ts` + full regression suite | COMPLETE |
| 13 | Healthcare API documentation | 04 | `docs/api/openapi.yaml`, `swagger.routes.ts` (`/api/docs`), Postman collection & env | COMPLETE |
| 14 | Secure hospital deployment | 05 | `docs/deployment/` | NOT STARTED |
| 15 | Healthcare incident simulation | 05 | `docs/incidents/` | NOT STARTED |
