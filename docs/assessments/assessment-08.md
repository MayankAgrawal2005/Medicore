# Assessment 08 — Healthcare Interoperability & Asynchronous Workers

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Scope & Implementation
- **FHIR R4 Mock Server (`integrations/fhir-mock/`):** Local Node HTTP server accepting `Patient`, `Appointment`, `Encounter`, and `Observation` resources with `X-Internal-Service-Token` authentication and `/health`.
- **FHIR Mapper & Exchange (`apps/backend/src/modules/integrations/fhir.mapper.ts`, `integrations.service.ts`):**
  - Consent-gated exchange (`hasActiveExchangeConsent`) blocking export when `CLINICAL_SUMMARY` consent is missing/revoked (`BLOCKED_NO_CONSENT`).
  - Unpublished lab results blocked (`409 UNPUBLISHED_LAB_RESULT`).
  - Transactional `IntegrationEvent` + `OutboxEvent` creation and audit logging.
- **Sandboxes & BullMQ Worker (`apps/backend/src/workers/worker.ts`):**
  - `integrations/sms-sandbox/` HTTP mock + `axllent/mailpit:v1.21` SMTP sandbox (`nodemailer`).
  - BullMQ queues (`healthcare-notifications`, `fhir-exchange`) backed by Redis (`ioredis`) with bounded connection retries (`OutboxEvent` reverts to `PENDING` when Redis is unreachable).
- **Webhooks & Admin Monitor:**
  - HMAC-SHA256 signed webhook receiver (`/api/v1/integrations/webhooks/delivery`) with replay protection (`IdempotencyRecord`), CSRF exemption for signed machine-to-machine webhooks.
  - Admin console at `/admin/integrations` (`AdminIntegrationsView`) with outbox counters, event status table, and retry button.
