# CI/CD & Release Pipeline Architecture (Phase 04)

1. **Pull Request & Push Quality Pipeline (`.github/workflows/ci-quality.yml`):**
   - Spins up isolated `postgres:16-alpine` (5433) and `redis:7-alpine` (6379) services.
   - Runs `npm run security:scan` (working tree + staged + full git history).
   - Validates Prisma schema (`prisma validate`), generates Prisma Client, and applies migrations (`prisma migrate deploy`) to isolated CI PostgreSQL (never Supabase).
   - Executes `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:coverage`, `npm run test:frontend`, and Python `pytest`.
   - Executes `pip-audit` and `npm audit --omit=dev --audit-level=critical`.
   - `docker-builds` job builds all 5 custom images (`analytics`, `fhir-mock`, `sms-sandbox`, `backend`, `frontend`) and asserts non-root UID (`!= 0`) and 0 embedded `.env`/`.crt` files.
2. **Controlled Release Pipeline (`.github/workflows/release.yml`):**
   - `workflow_dispatch` only (never triggered automatically).
   - Enforces the mandatory UAT & deployment gate (`uat_approved_by_user == 'YES_APPROVED'` for `production-gated`).
   - Uses GitHub `staging` environment separation; zero production secrets or public hosting configured in Phase 04.
3. **Rollback Procedure:**
   - Application rollback: redeploy previous verified release tag/container image.
   - Database rollback: forward-only corrective migrations; never mutate historical applied migrations.
