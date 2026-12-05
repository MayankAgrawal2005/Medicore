# Prescription Lifecycle Workflow (Assessment 07)

```mermaid
stateDiagram-v2
  [*] --> DRAFT : Doctor creates draft with >=1 item
  DRAFT --> ACTIVE : Doctor issues prescription (Notifies Patient)
  DRAFT --> CANCELLED : Doctor cancels
  ACTIVE --> CANCELLED : Doctor discontinues
```

- **Visibility:** Patients can only view released (`status !== DRAFT`) prescriptions.
- **Immutability:** Once `ACTIVE`, draft-edit (`PATCH /prescriptions/:id`) is rejected with `409 Conflict`.
