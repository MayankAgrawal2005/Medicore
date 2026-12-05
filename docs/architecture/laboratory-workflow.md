# Laboratory Workflow (Assessment 07)

```mermaid
stateDiagram-v2
  [*] --> ORDERED : Doctor creates LabOrder (patientId from Encounter)
  ORDERED --> COLLECTED : Nurse / Lab Tech collects sample
  COLLECTED --> IN_PROGRESS : Lab Tech starts processing (assignedToStaffId set)
  IN_PROGRESS --> COMPLETED : Result entered -> Verified -> Published (Notifies Patient)
  ORDERED --> CANCELLED : Doctor / Lab Tech cancels
```

- **Unit Validation:** `LabResult.unit` must match `LabTest.unit`.
- **Verify Before Publish:** `POST /lab-orders/:id/publish` requires `verifiedAt !== null` on all results.
- **Immutability & Privacy:** Published results cannot be modified (`409 Conflict`). Patients only see results where `publishedAt !== null`.
