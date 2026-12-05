# MediCore — Manual User Acceptance Testing (UAT) Guide

> **Disclaimer:** MediCore – Educational Healthcare Simulation Platform. All patient records, clinical information and transactions are synthetic or simulated. Not intended for real-world clinical use.

## 1. Starting & Managing the Local UAT Environment (Windows PowerShell)
Run all commands from the repository root (`3. Medicore`):

### Load Local Tokens & Start Full Stack (First Run / After Code Changes)
```powershell
$envFile = Get-Content 'apps/backend/.env' | Where-Object { $_ -and -not $_.StartsWith('#') }
foreach ($line in $envFile) {
  $parts = $line -split '=', 2
  if ($parts.Length -eq 2) { [Environment]::SetEnvironmentVariable($parts[0].Trim(), $parts[1].Trim(), 'Process') }
}
docker-compose --profile full up -d --build
```

### Start Without Rebuilding (Subsequent Runs)
```powershell
# Load env vars as above, then:
docker-compose --profile full up -d
```

### Check Container Health & View Logs
```powershell
docker-compose --profile full ps
docker-compose --profile full logs -f backend worker analytics
```

### Stop the Stack Safely
```powershell
docker-compose --profile full down
```

> **Database Note:** The `backend` and `worker` containers connect to your configured synthetic Supabase PostgreSQL database (`apps/backend/.env`). Do **not** reset Supabase during UAT; test actions persist there safely with synthetic records only.

## 2. Local UAT URLs
- **Main Application:** http://localhost:3000
- **Backend REST API:** http://localhost:4000/api/v1
- **Swagger UI (API Docs):** http://localhost:4000/api/docs
- **FastAPI Analytics Docs:** http://127.0.0.1:8000/docs
- **Mailpit Email Sandbox UI:** http://127.0.0.1:8025
- **Admin Analytics Dashboard:** http://localhost:3000/admin/analytics
- **Admin Integrations & Outbox Monitor:** http://localhost:3000/admin/integrations

## 3. Synthetic Demo Accounts (All 7 Roles)
Retrieve the local demo password securely from your git-ignored `apps/backend/.env`:
```powershell
Select-String -Path 'apps/backend/.env' -Pattern 'SEED_DEFAULT_PASSWORD'
```

| Role | Email | Portal Path |
|---|---|---|
| Patient | `patient.001@patient.example` | `/patient` |
| Receptionist | `reception.diaz@medicore.example` | `/receptionist` |
| Doctor | `dr.patel@medicore.example` | `/doctor` |
| Nurse | `nurse.kim@medicore.example` | `/nurse` |
| Lab Technician | `lab.fischer@medicore.example` | `/lab` |
| Billing Officer | `billing.morgan@medicore.example` | `/billing` |
| Hospital Admin | `admin.reed@medicore.example` | `/admin` |

---

## 4. UAT Test Cases (End-to-End & Negative Scenarios)

### UAT-01: Patient Registration, Login & Appointment Booking
- **Role:** `PATIENT`
- **Preconditions:** Stack is healthy; open http://localhost:3000/login.
- **Login Account:** `patient.001@patient.example`
- **Steps:** Sign in -> Navigate to **Book Appointment** (`/patient/appointments/book`) -> Select Dr. Aarav Patel -> Pick a future date -> Click an available IST slot.
- **Expected Result:** Appointment is created (`SCHEDULED`), confirmation banner appears, and appointment shows in `/patient/appointments`.
- **Actual Result:** _[Fill during UAT]_
- **Pass/Fail:** _[PASS / FAIL]_
- **Notes:** _[Optional]_

### UAT-02: Negative — Overlapping Appointment Collision
- **Role:** `PATIENT`
- **Preconditions:** Slot booked in UAT-01.
- **Login Account:** `patient.002@patient.example` (or `patient.001@patient.example`)
- **Steps:** Attempt to book the exact same doctor + date + time slot (or trigger concurrent booking via Postman/API).
- **Expected Result:** Slot is no longer available or API returns `409 Conflict` (`APPOINTMENT_CONFLICT`); no double booking created.
- **Actual Result:** _[Fill during UAT]_
- **Pass/Fail:** _[PASS / FAIL]_
- **Notes:** _[Optional]_

### UAT-03: Receptionist Check-In & Care Flow
- **Role:** `RECEPTIONIST`
- **Preconditions:** UAT-01 appointment exists.
- **Login Account:** `reception.diaz@medicore.example`
- **Steps:** Open `/receptionist/appointments` -> Locate the scheduled appointment -> Click **Check In**.
- **Expected Result:** Status transitions to `CHECKED_IN`.
- **Actual Result:** _[Fill during UAT]_
- **Pass/Fail:** _[PASS / FAIL]_
- **Notes:** _[Optional]_

### UAT-04: Nurse Vitals Recording
- **Role:** `NURSE`
- **Preconditions:** Encounter opened or checked-in appointment.
- **Login Account:** `nurse.kim@medicore.example`
- **Steps:** Open `/nurse/vitals` -> Select encounter -> Enter synthetic BP/HR/Temp/SpO2 -> Submit.
- **Expected Result:** Vitals saved and visible in encounter record.
- **Actual Result:** _[Fill during UAT]_
- **Pass/Fail:** _[PASS / FAIL]_
- **Notes:** _[Optional]_

### UAT-05: Doctor Consultation, Prescription Issuance & Lab Order
- **Role:** `DOCTOR`
- **Preconditions:** Checked-in appointment from UAT-03.
- **Login Account:** `dr.patel@medicore.example`
- **Steps:** `/doctor/appointments` -> **Open Encounter** -> `/doctor/encounters` -> **Start** -> Add diagnosis & clinical note -> **Complete**. Create & **Issue** a prescription (`/doctor/prescriptions`) and create a lab order (`/doctor/lab-orders`).
- **Expected Result:** Encounter completes; issued prescription cannot be edited afterwards; lab order enters `ORDERED` state.
- **Actual Result:** _[Fill during UAT]_
- **Pass/Fail:** _[PASS / FAIL]_
- **Notes:** _[Optional]_

### UAT-06: Negative — Invalid Prescription Input & Unauthorized Role
- **Role:** `DOCTOR` / `NURSE`
- **Preconditions:** Logged in.
- **Steps:** As Doctor, submit prescription with empty medication/0 duration; as Nurse, try navigating to `/doctor` or calling `POST /api/v1/prescriptions`.
- **Expected Result:** Form validation blocks empty/invalid fields; Nurse receives Access Denied / `403`.
- **Actual Result:** _[Fill during UAT]_
- **Pass/Fail:** _[PASS / FAIL]_
- **Notes:** _[Optional]_

### UAT-07: Laboratory Lifecycle & Unpublished Result Protection
- **Role:** `LAB_TECHNICIAN` & `PATIENT`
- **Preconditions:** Lab order from UAT-05.
- **Login Account:** `lab.fischer@medicore.example`, then `patient.001@patient.example`
- **Steps:** As Lab Tech -> `/lab/orders` -> **Collect** -> **Start Processing** -> Enter Result. Before clicking Verify/Publish, check `/patient/lab-results` as Patient. Then Verify & Publish as Lab Tech and re-check as Patient.
- **Expected Result:** Unpublished result is hidden from Patient; after Verify + Publish, result appears for Patient and becomes immutable.
- **Actual Result:** _[Fill during UAT]_
- **Pass/Fail:** _[PASS / FAIL]_
- **Notes:** _[Optional]_

### UAT-08: Billing & Duplicate Simulated Payment Protection
- **Role:** `BILLING_OFFICER`
- **Preconditions:** Active patient.
- **Login Account:** `billing.morgan@medicore.example`
- **Steps:** `/billing/invoices` -> Create & Issue simulated INR invoice -> Record partial or full simulated payment -> Attempt overpayment or duplicate submission.
- **Expected Result:** Simulated payment updates invoice status (`PARTIALLY_PAID` / `PAID`); overpayment is rejected with safe error.
- **Actual Result:** _[Fill during UAT]_
- **Pass/Fail:** _[PASS / FAIL]_
- **Notes:** _[Optional]_

### UAT-09: Consent Revocation & Cross-Patient Isolation
- **Role:** `PATIENT` & `DOCTOR`
- **Preconditions:** Active consent for `patient.001@patient.example` with Dr. Patel.
- **Steps:** Sign in as `patient.001@patient.example` -> `/patient/consents` -> Click **Revoke**. Sign in as `dr.patel@medicore.example` -> `/doctor/patients` -> Click `Synthetic001`. Also try accessing `/admin/analytics` as Patient.
- **Expected Result:** Doctor sees **Access Denied** (`403`) immediately after revocation; Patient sees **Access Denied** on `/admin/analytics`.
- **Actual Result:** _[Fill during UAT]_
- **Pass/Fail:** _[PASS / FAIL]_
- **Notes:** _[Optional]_

### UAT-10: Admin Audit Logs, Operational Analytics, FHIR & Sandboxes
- **Role:** `HOSPITAL_ADMIN`
- **Login Account:** `admin.reed@medicore.example`
- **Steps:**
  1. Check `/admin/audit-logs` for `ALLOW` & `DENY` events (from UAT-09).
  2. Open `/admin/analytics` and filter by department.
  3. Open `/admin/integrations`, inspect Outbox Pending/Published/Failed counts, and trigger Retry if any failed event exists.
  4. Open http://127.0.0.1:8025 (Mailpit) to inspect any synthetic emails.
  5. Open http://localhost:4000/api/docs (Swagger UI).
  6. Test desktop (`1280x800`) and mobile (`390x844`) layouts in browser DevTools.
- **Expected Result:** Audit logs, FastAPI charts, Outbox monitor, Mailpit, and Swagger UI all render cleanly without console errors.
- **Actual Result:** _[Fill during UAT]_
- **Pass/Fail:** _[PASS / FAIL]_
- **Notes:** _[Optional]_
