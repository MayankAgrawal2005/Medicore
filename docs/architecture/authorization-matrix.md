# MediCore — RBAC, Record-Level Authorization & Consent Matrix

## Authorization Decision Flow

```mermaid
flowchart TD
  Req["Incoming Protected Request"] --> Auth{"Valid JWT + Active User in DB?"}
  Auth -- No --> Deny401["401 Unauthorized"]
  Auth -- Yes --> RBAC{"Role Permitted for Endpoint?"}
  RBAC -- No --> AuditDeny["AuditLog (DENY)"] --> Deny403["403 Forbidden"]
  RBAC -- Yes --> RecordCheck{"Ownership / CareAssignment / LabOrder?"}
  RecordCheck -- No --> AuditDeny
  RecordCheck -- Yes --> ConsentReq{"Clinical Summary Access by Staff?"}
  ConsentReq -- No --> Allow["Return Role-Scoped Data"]
  ConsentReq -- Yes --> ConsentValid{"Active, Non-Revoked, Non-Expired, In-Scope Consent?"}
  ConsentValid -- No --> AuditDeny
  ConsentValid -- Yes --> AuditAllow["AuditLog (ALLOW, Fail-Closed)"] --> Allow
```

## 7-Role Permission Matrix (Phase 01)

| Role | `/patients/me` | `/patients/:id` | `/patients/:id/clinical-summary` | `/consents` | `/audit-logs` |
|---|---|---|---|---|---|
| `PATIENT` | Own profile only | Own profile only | Own summary only (audited) | List/Grant/Revoke own | DENIED (403) |
| `RECEPTIONIST` | DENIED (403) | Minimal demographic only | DENIED (403) | DENIED (403) | DENIED (403) |
| `DOCTOR` | DENIED (403) | Assigned patients only | Assigned + valid Consent only | List granted to self | DENIED (403) |
| `NURSE` | DENIED (403) | Assigned patients only | Assigned + valid Consent only | List granted to self | DENIED (403) |
| `LAB_TECHNICIAN` | DENIED (403) | Patients with LabOrder only (minimal) | DENIED (403) | DENIED (403) | DENIED (403) |
| `BILLING_OFFICER` | DENIED (403) | Minimal demographic only | DENIED (403) | DENIED (403) | DENIED (403) |
| `HOSPITAL_ADMIN` | DENIED (403) | DENIED (403) | DENIED (403) | DENIED (403) | ALLOWED (paginated) |
