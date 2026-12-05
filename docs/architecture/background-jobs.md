# Background Jobs & Outbox Architecture (Phase 03)

- **Queues (`apps/backend/src/workers/worker.ts`):**
  - `healthcare-notifications`: delivers synthetic email via `nodemailer` -> Mailpit (`SMTP_HOST:1025`) and synthetic SMS via `sms-sandbox` (`POST /sms/send`).
  - `fhir-exchange`: delivers queued FHIR R4 payloads to `fhir-mock`.
- **Transactional Outbox (`OutboxEvent`):**
  - Database writes and outbox insertion happen in the same PostgreSQL transaction.
  - `createQueues()` uses `enableOfflineQueue: false`, `connectTimeout: 1000`, and bounded `retryStrategy` so if Redis is down, `dispatchPendingOutbox()` fails fast and reverts `OutboxEvent.status` back to `PENDING` without losing events.
  - BullMQ jobs use `jobId: outboxEvent.idempotencyKey`, `attempts: 3`, and exponential backoff (`1000ms`).
- **Signed Webhooks:** `POST /api/v1/integrations/webhooks/delivery` verifies `X-Webhook-Signature` (HMAC-SHA256 using `WEBHOOK_SIGNING_SECRET`) and enforces replay protection via `IdempotencyRecord`.
