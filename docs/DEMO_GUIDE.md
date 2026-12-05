# MediCore — Demonstration Guide (Phase 03)

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## Demo Accounts (All 7 Roles)
The shared local demo password is stored in `SEED_DEFAULT_PASSWORD` inside your local git-ignored `apps/backend/.env` file (never commit or print it).

| Role | Synthetic Email | Portal Route |
|---|---|---|
| `PATIENT` | `patient.001@patient.example` | `/patient` |
| `RECEPTIONIST` | `reception.diaz@medicore.example` | `/receptionist` |
| `DOCTOR` | `dr.patel@medicore.example` | `/doctor` |
| `NURSE` | `nurse.kim@medicore.example` | `/nurse` |
| `LAB_TECHNICIAN` | `lab.fischer@medicore.example` | `/lab` |
| `BILLING_OFFICER` | `billing.morgan@medicore.example` | `/billing` |
| `HOSPITAL_ADMIN` | `admin.reed@medicore.example` | `/admin` |

## Complete Hospital Walkthrough
1. Sign in as **Patient** (`patient.001@patient.example`) → `/patient/appointments/book` → select Dr. Aarav Patel and book an IST slot.
2. Sign in as **Receptionist** (`reception.diaz@medicore.example`) → `/receptionist/appointments` → click **Check In**.
3. Sign in as **Doctor** (`dr.patel@medicore.example`) → `/doctor/appointments` → **Open Encounter** → `/doctor/encounters` → **Start**.
4. Sign in as **Nurse** (`nurse.kim@medicore.example`) → `/nurse/vitals` → record synthetic vitals.
5. Return as **Doctor** → `/doctor/encounters` → add diagnosis + notes + **Complete**; issue a prescription and create a lab order.
6. Sign in as **Lab Technician** (`lab.fischer@medicore.example`) → `/lab/orders` → Collect → Start Processing → Enter Result → Verify → Publish.
7. Sign in as **Billing Officer** (`billing.morgan@medicore.example`) → `/billing/invoices` → issue invoice and record a simulated INR payment.
8. Sign in as **Hospital Admin** (`admin.reed@medicore.example`) → `/admin/audit-logs` → inspect the generated `ALLOW`/`DENY` audit trail.
9. As **Hospital Admin**, open `/admin/analytics` to view FastAPI operational utilization, wait times, lab turnaround, and synthetic population charts, and `/admin/integrations` to monitor the FHIR R4/sandbox `OutboxEvent` queue and retry failed exports.
10. Optionally run the full containerized stack with `docker-compose --profile full up -d --build` (Mailpit web UI at `http://127.0.0.1:8025`).
