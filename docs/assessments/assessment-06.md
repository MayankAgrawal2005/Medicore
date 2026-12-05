# Assessment 06 — FastAPI Clinical Analytics Microservice

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Scope & Implementation
- **FastAPI Service (`apps/analytics/app/`):**
  - `GET /health` and `GET /ready` (unauthenticated health probes).
  - Internal-only analytics endpoints protected by `X-Internal-Service-Token` (`hmac.compare_digest` via `apps/analytics/app/middleware/auth.py`):
    - `POST /analytics/appointment-utilization`
    - `POST /analytics/wait-times`
    - `POST /analytics/lab-turnaround`
    - `POST /analytics/population-summary`
- **Express Proxy (`apps/backend/src/modules/analytics/`):**
  - Routes `/api/v1/analytics/*` restricted strictly to `HOSPITAL_ADMIN`.
  - Minimized Prisma projections (no patient names, emails, or clinical notes sent to Python).
  - 5-second timeout, 1 retry on transient failure, Zod response validation, and graceful `503 Service Unavailable` (`ANALYTICS_UNAVAILABLE`) when FastAPI is down.
- **Frontend:** `/admin/analytics` (`AdminAnalyticsView` in `apps/frontend/src/components/workspaces/AdminViews.tsx`) with department filter, KPI cards, and Recharts bar chart.
- **Verification:** `pytest` (5/5), `assessment06_08.integrations.test.ts` (Express -> FastAPI admin allow, patient 403, outage 503), and Playwright E2E (`/admin/analytics` + screenshot `10-admin-analytics.png`).
