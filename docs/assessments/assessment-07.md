# Assessment 07 — Appointment and Care Workflow Engine

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Official Objective
Handle provider availability, time zones, booking conflicts, cancellations, waiting lists, encounter lifecycle, and controlled prescription/lab workflow transitions.

## Implemented Workflow & Concurrency Controls
- **Time Zones (`apps/backend/src/utils/timezone.ts`):** IANA validation via `luxon`, default `Asia/Kolkata`, UTC storage, local availability window matching.
- **Appointment Booking & Rescheduling:** Validates future times, active provider, availability window, and relies on PostgreSQL `appointments_no_provider_overlap` (`EXCLUDE USING gist`) inside `$transaction` to return safe `409 Conflict` under concurrent requests. Failed reschedules preserve the original booking.
- **Waiting List:** FIFO ordering, duplicate active entry prevention, `offer` with `offerExpiresAt`, atomic `accept` claiming `OFFERED -> BOOKED` and creating `Appointment` under exclusion constraint.
- **Encounter, Prescription & Lab Lifecycles:** Explicit state-machine guards (`409 INVALID_WORKFLOW_TRANSITION` on invalid transitions), linked appointment completion on encounter completion, draft-only prescription edits, verify-before-publish lab results, and DB-backed `IdempotencyRecord` for retries.

## Verification & Evidence
- **Integration Tests (`npm run test:workflow`):** 3/3 passed (`apps/backend/tests/workflow/assessment07.workflow.test.ts`).
- **Workflow Diagrams:** `docs/architecture/{appointment,encounter,prescription,laboratory,billing}-workflow.md`.
- **Evidence:** `evidence/phase-02/assessment-07-tests.txt`.
