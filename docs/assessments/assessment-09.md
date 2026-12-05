# Assessment 09 — Docker Healthcare Environment

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Scope & Implementation
- **Multi-stage Non-Root Dockerfiles:**
  - `apps/backend/Dockerfile` (`medicore` UID 100) — shared by `backend` and `worker` services.
  - `apps/frontend/Dockerfile` (`nextjs` UID 100).
  - `apps/analytics/Dockerfile` (`analytics` UID 999).
  - `integrations/fhir-mock/Dockerfile` (`node` UID 1000).
  - `integrations/sms-sandbox/Dockerfile` (`node` UID 1000).
- **Orchestration (`docker-compose.yml`):**
  - Core local test/infra services: `postgres-test` (5433), `redis-local` (6379), `mailpit` (1025/8025).
  - `profiles: ["full"]` services: `analytics`, `fhir-mock`, `sms-sandbox`, `backend`, `worker`, `frontend` on private `medicore_private` bridge network.
  - Runtime-mounted Supabase CA certificate (`./certs/prod-ca-2021.crt:/etc/ssl/certs/supabase-ca.crt:ro`) and `env_file` injection; zero `.env` or `.crt` files baked into images.
- **Verification (`evidence/phase-03/docker-verification.txt`):** All 9 containers healthy, non-root UIDs verified, 0 baked `.env`/`.crt` files across all 5 built images, all 6 HTTP endpoints returning 200.
