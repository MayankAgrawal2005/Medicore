# Assessment 02 — Hospital Backend APIs

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Official Objective
Implement patient registration, provider schedules, appointments, encounters, prescriptions, lab orders, results, billing, and consent endpoints with validation and audit hooks.

## Implemented Modules (`apps/backend/src/modules/`)
- `patients/` — Role-scoped `GET /patients`, receptionist registration `POST /patients`, demographic `PATCH /patients/:id`, `/appointments`, `/encounters`, `/prescriptions`, `/lab-results`, `/invoices`.
- `organization/` — `departments`, `staff` (admin-only, last-admin protection, session revocation on role/status change), `providers` (public directory + availability + IST/UTC slot computation), `care-assignments`.
- `appointments/` — `appointments` + `waitlist` endpoints with server-side validation, audit hooks, and in-app notifications.
- `encounters/` — `POST /encounters`, `start`, `vitals` (nurse/doctor), `diagnoses` (doctor only), `notes`, `complete`.
- `prescriptions/` — `POST /prescriptions` (draft), `PATCH` (draft only), `issue`, `cancel` (drafts hidden from patients).
- `labs/` — `lab-tests`, `lab-orders`, `collect`, `start-processing`, `results`, `verify`, `publish`, `cancel` (unpublished results hidden from patients).
- `billing/` — `invoices`, `issue`, `payments` (integer minor currency units `INR`, `Idempotency-Key`, `FOR UPDATE` lock, overpayment rejection), `cancel`.
- `notifications/` — `GET /notifications`, `POST /:id/read`, `POST /read-all`.
- `audit/` — Extended `GET /audit-logs` with `actorUserId`, `requestId`, `from`, `to` filters.

## Verification & Evidence
- **Integration Tests (`npm run test:api`):** 3/3 passed (`apps/backend/tests/api/assessment02.api.test.ts`).
- **Evidence:** `evidence/phase-02/assessment-02-tests.txt`.
