# Assessment 01 — Healthcare Role-Based Frontend

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Official Objective
Build separate patient, clinician, receptionist, lab, billing, and administrator experiences. Display sensitive information only where the logged-in role and record relationship permit it.

## Implemented Requirements
- **Public Pages:** `/` (landing + disclaimer), `/login`, `/register` (patient-only synthetic registration), `/status` (live API + DB readiness).
- **7 Separate Role Workspaces (48 role routes + 4 public = 52 App Router pages):**
  - `PATIENT` (`/patient/**` — 12 pages)
  - `RECEPTIONIST` (`/receptionist/**` — 7 pages)
  - `DOCTOR` (`/doctor/**` — 7 pages)
  - `NURSE` (`/nurse/**` — 5 pages)
  - `LAB_TECHNICIAN` (`/lab/**` — 4 pages)
  - `BILLING_OFFICER` (`/billing/**` — 6 pages)
  - `HOSPITAL_ADMIN` (`/admin/**` — 7 pages, includes Recharts operational audit chart)
- **Authentication & Cache Hygiene (`apps/frontend/src/lib/api.ts`, `auth.tsx`):**
  - Cookie-based auth (`credentials: 'include'`), double-submit CSRF (`X-CSRF-Token`), single-flight refresh token rotation (max 1 retry on GET 401), no JWTs in `localStorage`/`sessionStorage`, full TanStack Query cache clear on logout/login.

## Verification & Evidence
- **Component Tests (`npm run test:frontend`):** 3/3 passed (`apps/frontend/tests/components.test.tsx`).
- **Playwright E2E Tests (`npm run test:e2e`):** 2/2 passed (`tests/e2e/medicore.e2e.spec.ts`), verifying all 7 role dashboards, patient appointment booking, admin clinical denial, and consent revocation blocking doctor access.
- **Screenshots:** `evidence/phase-02/screenshots/00-landing.png` through `09-consent-denied.png`.
