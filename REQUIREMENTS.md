# REQUIREMENTS.md — MediCore Authoritative Requirements

> **Source:** `Medicore (1).docx` (Learner Project Scope & Assessment Handbook, Version 1.0)
> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Domain-Specific Capstone Challenge
- Prevent overlapping doctor appointments (database-level + workflow-level) and unauthorized record access.
- Use synthetic data only and demonstrate access auditing and consent-aware workflows.
- Support reproducing controlled failures/edge cases, inspecting logs/data, root-cause fixes, and regression tests.

## Cross-Cutting Non-Functional Requirements
1. **Security:** Server-side authorization, input validation, secret protection, HTTPS in deployed environments, least privilege, no sensitive records in logs.
2. **Reliability:** Timeouts, retries, duplicate-event handling, process restarts, dependency outages; never blindly retry non-idempotent actions.
3. **Performance:** Paginate large collections, index measured query patterns, avoid N+1 access.
4. **Accessibility & Usability:** Semantic controls, keyboard navigation, visible validation, loading/empty/error states, responsive layouts.
5. **Maintainability:** Clear modules, typed contracts, linting/formatting, meaningful names, migration discipline, documented configuration.
6. **Observability:** Structured logs, correlation/request IDs, health/readiness checks, actionable error reporting, basic metrics.
7. **Data Integrity:** Constraints, transactions, explicit state transitions, audit history, backup/restore validation.

## All 15 Mandatory Assessments

### Assessment 01 – Healthcare role-based frontend (Phase 02 | Status: NOT STARTED)
- **Objective:** Build separate patient, clinician, receptionist, lab, billing, and administrator experiences. Display sensitive information only where the logged-in role and record relationship permit it.
- **Acceptance Criteria:** Runnable from documented setup; business rules enforced by backend; automated tests pass; safe error handling; explainable/modifiable during review.
- **Required Evidence:** Git commits, assessment README, automated test results, screenshots/logs.

### Assessment 02 – Hospital backend APIs (Phase 02 | Status: NOT STARTED)
- **Objective:** Implement patient registration, provider schedules, appointments, encounters, prescriptions, lab orders, results, billing, and consent endpoints with validation and audit hooks.
- **Acceptance Criteria:** Runnable from documented setup; backend-enforced business behavior; automated tests pass; safe error handling.
- **Required Evidence:** Git commits, assessment docs, test results, API collection/logs.

### Assessment 03 – Clinical relational database (Phase 01 | Status: IN PROGRESS)
- **Objective:** Model patients, providers, departments, appointments, encounters, diagnoses, medication orders, lab orders/results, invoices, consents, and audit records with clear relationships.
- **Requirements:** UUID PKs, FKs, unique constraints, indexes, explicit deletion behavior, timestamps, status enums, integer minor currency units, UTC appointment times, `btree_gist` exclusion constraint for overlapping doctor appointments, composite/integrity constraints for lab results, transactions, idempotent synthetic seed.
- **Acceptance Criteria:** Runnable via migrations/seed; database-enforced integrity & overlap protection; automated tests pass; safe error handling.
- **Required Evidence:** Git commits, `docs/assessments/assessment-03.md`, ERD, `evidence/phase-01/assessment-03-tests.txt`.

### Assessment 04 – Clinical data security (Phase 01 | Status: IN PROGRESS)
- **Objective:** Implement least-privilege RBAC, record-level authorization, consent checks, secure sessions, audit logging, and protection against insecure direct object references (IDOR).
- **Requirements:** Argon2id hashing, JWT access tokens (15m), rotating refresh tokens (7d) with reuse detection & family revocation, HTTP-only cookies, CSRF, strict CORS, Helmet, rate limiting, 7-role deny-by-default RBAC, CareAssignment/LabOrder/Patient ownership checks, consent scope/expiry/revocation, append-only AuditLog (including denied attempts), safe errors.
- **Acceptance Criteria:** Backend-enforced security; automated tests pass for auth, RBAC, consent, audit, IDOR, and failure paths.
- **Required Evidence:** Git commits, `docs/assessments/assessment-04.md`, auth/authz diagrams, `evidence/phase-01/assessment-04-tests.txt`.

### Assessment 05 – Python clinical data processing (Phase 03 | Status: NOT STARTED)
- **Objective:** Process synthetic lab and appointment datasets, validate units and reference metadata, generate operational reports, and handle malformed or missing values safely.

### Assessment 06 – FastAPI clinical analytics (Phase 03 | Status: NOT STARTED)
- **Objective:** Build appointment utilization, wait-time, lab turnaround, and synthetic population reporting endpoints. Do not generate medical diagnoses or treatment recommendations.

### Assessment 07 – Appointment and care workflow engine (Phase 02 | Status: NOT STARTED)
- **Objective:** Handle provider availability, time zones, booking conflicts, cancellations, waiting lists, encounter lifecycle, and controlled prescription/lab workflow transitions.

### Assessment 08 – Healthcare interoperability (Phase 03 | Status: NOT STARTED)
- **Objective:** Integrate with a public/test FHIR endpoint or local FHIR mock for synthetic Patient, Appointment, Encounter, and Observation resources. Add email/SMS sandbox notifications.

### Assessment 09 – Docker healthcare environment (Phase 03 | Status: FOUNDATION ONLY)
- **Objective:** Containerize UI, API, analytics, database, and workers. Keep database private, use non-root containers, health checks, persistent volumes, and safe configuration.

### Assessment 10 – Git and clinical change review (Phase 04 | Status: FOUNDATION ONLY)
- **Objective:** Use protected branches, peer reviews, migration reviews, issue tracking, and explicit review for changes affecting access control or clinical data structures.

### Assessment 11 – Healthcare CI/CD (Phase 04 | Status: FOUNDATION ONLY)
- **Objective:** Automate tests, static analysis, dependency scanning, container builds, staging deployment, migration checks, and approval-controlled releases.

### Assessment 12 – Privacy and workflow testing (Phase 04 | Status: FOUNDATION ONLY)
- **Objective:** Test appointment collisions, role boundaries, consent changes, invalid prescriptions, missing lab data, audit generation, and cross-patient access attempts.

### Assessment 13 – Healthcare API documentation (Phase 04 | Status: NOT STARTED)
- **Objective:** Document patient, provider, appointment, encounter, lab, billing, consent, and FHIR exchange endpoints with examples and error definitions.

### Assessment 14 – Secure hospital deployment (Phase 05 | Status: NOT STARTED)
- **Objective:** Deploy with HTTPS, least-privilege infrastructure access, secret management, backups, restore validation, audit retention, monitoring, and documented incident contacts.

### Assessment 15 – Healthcare incident simulation (Phase 05 | Status: NOT STARTED)
- **Objective:** Investigate unauthorized record access, appointment conflict, delayed notifications, database outage, and incorrect lab result association. Provide an incident report and evidence.
