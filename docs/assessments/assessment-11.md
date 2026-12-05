# Assessment 11 — Healthcare CI/CD

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## 1. Automated CI Workflows
- **Quality & Container Pipeline (`.github/workflows/ci-quality.yml`):**
  - Isolated PostgreSQL 16 + Redis 7 service containers.
  - Secret scan, Prisma schema validation, migration deployment to CI Postgres, ESLint, TypeScript typecheck, Next.js/Express production builds, Vitest coverage suite, React Testing Library, Python `pytest`, `pip-audit`, `npm audit --omit=dev`, and Docker image build + non-root/no-secrets verification.
- **Controlled Release Workflow (`.github/workflows/release.yml`):**
  - Manual `workflow_dispatch` only, gated by `uat_approved_by_user == 'YES_APPROVED'` and `staging` environment separation.

## 2. Staging Rehearsal vs Hosted Staging Status
- **Isolated Local Staging Rehearsal:** Verified via `docker-compose --profile full up -d --build` (9 healthy containers, non-root runtime UIDs, 0 baked secrets, live `/api/v1/health`, `/admin/analytics`, `/admin/integrations`, Mailpit, FHIR mock, SMS sandbox).
- **Hosted Staging Deployment:** `PENDING USER APPROVAL` — Public hosting/deployment is prohibited until manual UAT is completed and explicitly approved by the user (Phase 05).
