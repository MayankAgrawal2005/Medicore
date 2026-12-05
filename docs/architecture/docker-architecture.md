# Docker Healthcare Environment Architecture (Phase 03)

- **Network:** Private bridge network `medicore_private`; all host port bindings are restricted to `127.0.0.1`.
- **Profiles:**
  - Default profile: `postgres-test` (5433), `redis-local` (6379), `mailpit` (1025/8025) for fast local test execution.
  - `full` profile: adds `analytics` (8000), `fhir-mock` (8081), `sms-sandbox` (8082), `backend` (4000), `worker`, and `frontend` (3000) with `depends_on: condition: service_healthy`.
- **Security Hardening:**
  - Multi-stage builds with non-root runtime users (`medicore`, `nextjs`, `analytics`, `node`).
  - `.dockerignore` files exclude `.env`, `node_modules`, `.venv`, and `certs/` from build contexts.
  - Supabase CA certificate (`./certs/prod-ca-2021.crt`) is mounted read-only at runtime (`/etc/ssl/certs/supabase-ca.crt`) with `NODE_EXTRA_CA_CERTS` set.
  - Memory limits (`256m`–`512m`) applied to application containers.
