# Integration Limitations & Phase Boundaries

## Phase 03 Scope Boundaries
- **Implemented through Phase 03 (Assessments 01–09):**
  - Clinical relational database, `btree_gist` overlap exclusion, composite FKs, synthetic seeding (A03)
  - Cookie/JWT auth, rotating refresh sessions, Argon2id, RBAC, record-level & consent-aware access, audit logging, CSRF/CORS/Helmet (A04)
  - 7-role Next.js frontend (55 compiled routes including `/admin/analytics` and `/admin/integrations`) & full hospital REST/workflow APIs (A01, A02, A07)
  - Python clinical data processing & benchmarking (`apps/analytics/`) (A05)
  - FastAPI operational analytics microservice & Express `HOSPITAL_ADMIN`-only proxy with 503 outage isolation (A06)
  - Local FHIR R4 mock server, Mailpit SMTP sandbox, local SMS sandbox, BullMQ/Redis workers, transactional `OutboxEvent`, HMAC-SHA256 webhooks (A08)
  - Multi-stage non-root Dockerfiles and `docker-compose.yml` (`full` profile) with runtime-mounted Supabase CA certificate (A09)
- **Known Limitations & Deferred to Phases 04–05 (Assessments 10–15):**
  - All FHIR R4 exchanges, emails (Mailpit), and SMS messages target local synthetic sandboxes; zero external EHRs or real patient messaging.
  - OpenAPI/Swagger specification & Postman collection (Assessment 13 — Phase 04).
  - Full GitHub Actions multi-service CI/CD & privacy/workflow expansion (Assessments 10–12 — Phase 04).
  - Caddy HTTPS reverse proxy & healthcare incident simulations (Assessments 14–15 — Phase 05).
