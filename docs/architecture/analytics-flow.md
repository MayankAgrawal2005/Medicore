# Analytics Flow Architecture (Phase 03)

1. `HOSPITAL_ADMIN` loads `/admin/analytics` in Next.js (`AdminAnalyticsView`).
2. Frontend requests `/api/v1/analytics/{appointment-utilization,wait-times,lab-turnaround,population-summary}` with HTTP-only JWT cookie.
3. Express `analytics.routes.ts` enforces `requireAuth` + `requireRole('HOSPITAL_ADMIN')`.
4. `analytics.service.ts` queries PostgreSQL via Prisma using **minimized projections** (IDs, timestamps, statuses, department names, patient birth year/gender — never patient names, emails, or clinical notes).
5. Express forwards the aggregated payload to FastAPI (`ANALYTICS_SERVICE_URL`) with `X-Internal-Service-Token`, 5s timeout, and 1 retry.
6. FastAPI validates the token (`hmac.compare_digest`), computes deterministic operational metrics (`services/processing.py`), and returns Pydantic-validated JSON.
7. Express validates the response with Zod and returns it to the frontend; if FastAPI is unreachable, Express returns `503 ANALYTICS_UNAVAILABLE` without affecting core hospital workflows.
