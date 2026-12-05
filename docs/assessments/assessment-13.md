# Assessment 13 — Healthcare API Documentation

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## 1. OpenAPI Specification & Swagger UI
- **OpenAPI 3.0.3 Spec:** `docs/api/openapi.yaml`
- **Express Swagger UI:** `http://localhost:4000/api/docs` (served by `apps/backend/src/modules/docs/swagger.routes.ts`)
- **OpenAPI JSON Endpoint:** `http://localhost:4000/api/docs/openapi.json`
- **FastAPI Auto-Generated OpenAPI (internal):** `http://127.0.0.1:8000/docs` and `http://127.0.0.1:8000/openapi.json`

## 2. Postman Artifacts
- **Collection:** `docs/api/MediCore.postman_collection.json`
- **Local Environment:** `docs/api/MediCore.local.postman_environment.json` (contains zero real passwords or secrets; `demoPassword` is populated locally from `SEED_DEFAULT_PASSWORD`).

## 3. Documented Modules
Covers all 15 Express API tags: `Health`, `Auth`, `Patients`, `Organization`, `Appointments`, `Waitlist`, `Encounters`, `Prescriptions`, `Laboratory`, `Billing`, `Consents`, `Audit`, `Notifications`, `Analytics`, and `Integrations`, including cookie authentication, `X-CSRF-Token`, `Idempotency-Key`, pagination, and standard error schemas (`400`, `401`, `403`, `404`, `409`, `503`).
