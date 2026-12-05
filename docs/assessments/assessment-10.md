# Assessment 10 — Git and Clinical Change Review

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## 1. GitHub Governance Configuration
- **Repository:** `https://github.com/MayankAgrawal2005/Medicore.git` (Public)
- **Default Branch:** `main` (updated from `feat/core-platform` in Phase 04)
- **Branch Strategy:** 3 feature branches (`feat/core-platform`, `feat/analytics-integrations`, `feat/release-readiness`), regular merge commits (no squash-merge, no force-push).
- **Merged Pull Requests:**
  - PR #1 (`feat/core-platform` -> `main`): Merge commit `1550b050b624d465f0e4fb1250471c2eb69f9b6a` (`2026-12-05T09:36:14Z`)
  - PR #2 (`feat/analytics-integrations` -> `main`): Merge commit `99fc7d604ffa55ffa4023adf462dcbcc96126c1d` (`2026-12-05T10:44:12Z`)
- **Enforced Branch Protection on `main`:**
  - Require pull request before merging (`required_approving_review_count: 1`, `dismiss_stale_reviews: true`)
  - Require status checks to pass (`strict: true`, context: `quality-and-tests`)
  - Block force pushes (`allow_force_pushes: false`) and branch deletions (`allow_deletions: false`)
- **PR Template:** `.github/pull_request_template.md`
- **Issue Tracking:** Issues `#3` (dependency advisories), `#4` (Manual UAT gate), and `#5` (Phase 05 deployment/incidents).

## 2. Clinical & Security Change Review Checklists
All PRs touching sensitive healthcare modules must be reviewed against these mandatory criteria:
1. **Authentication Changes:** Argon2id hashing preserved; JWT `15m` / refresh `7d` SHA-256 hash rotation & family revocation intact; `HttpOnly` + `SameSite=Lax` cookies; rate limiting active.
2. **Authorization Changes:** Deny-by-default 7-role RBAC; `CareAssignment` / `Patient.userId` / `LabOrder` ownership checks; `HOSPITAL_ADMIN` blocked from clinical summaries.
3. **Consent Changes:** Active `Consent` (`GRANTED`, `revokedAt: null`, within `effectiveAt`..`expiresAt`, matching `scope`) required for non-patient clinical reads and FHIR exports.
4. **Database Migrations:** Additive/non-destructive migrations only; never edit historical migrations; never run destructive commands against Supabase; verify with `prisma migrate status` and isolated `TEST_DATABASE_URL`.
5. **Clinical Relationship Constraints:** Composite foreign keys (`Encounter`->`Appointment`, `LabResult`->`LabOrder`/`Patient`) and `CHECK` constraints preserved.
6. **Audit Logging Changes:** Append-only `AuditLog` writes for allow/deny/consent/admin actions; zero secrets/PHI payloads; denied access logged outside rolled-back transactions.
7. **Appointment Concurrency:** `appointments_no_provider_overlap` `btree_gist` exclusion constraint preserved; `23P01` and GiST `40P01` conflicts mapped to `409 Conflict` with audit logging.
8. **Prescription & Laboratory Lifecycles:** `DRAFT` -> `ISSUED` immutability on prescriptions; `ORDERED` -> `COLLECTED` -> `PROCESSING` -> `VERIFIED` -> `PUBLISHED` immutability on lab results.

## 3. Peer Review Status
- **Status:** `PENDING INDEPENDENT REVIEW` — Implemented by a single developer/AI workflow; no independent human peer review has been recorded yet on PRs #1–#2 or the upcoming PR #3. Independent review is required before production release.
