# Assessment 03 — Clinical Relational Database

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Official Objective
Model patients, providers, departments, appointments, encounters, diagnoses, medication orders, lab orders/results, invoices, consents, and audit records with clear relationships.

## Implemented Requirements
- **26 PostgreSQL Tables (Prisma Models)** across 9 domains:
  - Auth & Sessions: `User`, `RefreshSession`
  - Hospital Organization: `Department`, `Staff`, `Provider`
  - Patient Management: `Patient`, `CareAssignment`, `Consent`
  - Appointments: `ProviderAvailability`, `Appointment`, `Waitlist`
  - Clinical Management: `Encounter`, `Diagnosis`, `Vital`
  - Medications: `Prescription`, `PrescriptionItem`
  - Laboratory: `LabTest`, `LabOrder`, `LabResult`
  - Billing (Synthetic Minor Currency Units): `Invoice`, `InvoiceItem`, `Payment`
  - System & Interoperability: `AuditLog`, `Notification`, `IntegrationEvent`, `OutboxEvent`
- **Controlled `UserRole` Enum:** `PATIENT`, `RECEPTIONIST`, `DOCTOR`, `NURSE`, `LAB_TECHNICIAN`, `BILLING_OFFICER`, `HOSPITAL_ADMIN`.
- **Database Integrity & Constraints:**
  - UUID primary keys and `onDelete: Restrict` on clinical, billing, and audit foreign keys.
  - Composite foreign keys (`Encounter -> Appointment([id, patientId])`, `LabOrder -> Encounter([id, patientId])`, `LabResult -> LabOrder([id, patientId])`) preventing cross-patient lab-result or encounter association mismatches.
  - `appointments_valid_time_range` CHECK constraint (`end_at > start_at`).
  - `btree_gist` extension + `appointments_no_provider_overlap` `EXCLUDE USING gist` constraint on `(provider_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&)` for active statuses `('SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS')`.
  - `20261205000001_restrict_supabase_data_api` revoking all `anon` and `authenticated` privileges on `public` schema tables.
- **Idempotent Synthetic Seed (`apps/backend/prisma/seed.ts`):** Seeds 4 departments, 4 doctors, 2 nurses, 1 receptionist, 1 lab technician, 1 billing officer, 1 hospital admin, 12 synthetic patients, availability, appointments, encounter, diagnosis, vital, prescription, lab order/result, simulated invoice/payment, consents, and audit log.

## Important Files
- `apps/backend/prisma/schema.prisma`
- `apps/backend/prisma/migrations/20261205000000_init_clinical_schema/migration.sql`
- `apps/backend/prisma/migrations/20261205000001_restrict_supabase_data_api/migration.sql`
- `apps/backend/prisma/seed.ts`
- `apps/backend/src/config/testDbGuard.ts`
- `apps/backend/tests/db/assessment03.db.test.ts`
- `docs/architecture/database-erd.md`

## Verification & Evidence
- **Automated Tests (`npm run test:db`):** 14/14 passed against isolated local PostgreSQL (`127.0.0.1:5433/medicore_test`).
- **Evidence:** `evidence/phase-01/assessment-03-tests.txt`, `evidence/phase-01/database-constraints.txt`, `evidence/phase-01/migration-verification.txt`.
- **Pending Cross-Phase Verification:** Full booking/cancellation API endpoints and waitlist transitions will be verified through Assessment 02 & 07 APIs in Phase 02.
