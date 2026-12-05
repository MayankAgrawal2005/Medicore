# Encounter Lifecycle Workflow (Assessment 07)

```mermaid
stateDiagram-v2
  [*] --> OPEN : Doctor creates from eligible Appointment
  OPEN --> IN_PROGRESS : Doctor starts encounter (Appointment -> IN_PROGRESS)
  IN_PROGRESS --> COMPLETED : Doctor completes encounter (Appointment -> COMPLETED)
  OPEN --> CANCELLED : Cancel
```

- **Role Boundaries:** Only assigned `NURSE`/`DOCTOR` with valid `Consent` may record vitals. Only owning `DOCTOR` may add diagnoses, update clinical notes, or complete the encounter. Completed encounters cannot be edited.
- **Asynchronous Labs:** Outstanding `LabOrder`s may continue processing after `Encounter` completion.
