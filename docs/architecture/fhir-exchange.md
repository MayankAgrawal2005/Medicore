# FHIR R4 Exchange Architecture (Phase 03)

1. Authorized clinical/admin actor triggers `POST /api/v1/integrations/fhir/export` (`Patient`, `Appointment`, `Encounter`, or `Observation`).
2. `IntegrationsService` checks `hasActiveExchangeConsent(patientId)`:
   - If missing or revoked, creates an `IntegrationEvent` with status `BLOCKED_NO_CONSENT`, records a `DENY` audit log, and rejects with `403`.
   - For `Observation`, blocks unpublished lab results with `409 UNPUBLISHED_LAB_RESULT`.
3. `fhir.mapper.ts` maps the synthetic MediCore record to an R4-shaped JSON resource (`urn:medicore:synthetic:*` coding systems).
4. Inside a Prisma transaction, MediCore writes `IntegrationEvent` (`PENDING`), `OutboxEvent` (`PENDING`), and an `ALLOW` `AuditLog`.
5. `dispatchPendingOutbox()` enqueues the `OutboxEvent` onto BullMQ `fhir-exchange`; the worker posts to `fhir-mock` (`X-Internal-Service-Token`) and marks `IntegrationEvent` `SENT` and `OutboxEvent` `PUBLISHED` (or `FAILED` for admin retry via `/admin/integrations`).
