# Appointment & Waitlist Workflow (Assessment 07)

```mermaid
stateDiagram-v2
  [*] --> SCHEDULED : Book within ProviderAvailability (IST -> UTC)
  SCHEDULED --> CONFIRMED : Confirm
  SCHEDULED --> CHECKED_IN : Receptionist/Nurse Check-In
  CONFIRMED --> CHECKED_IN : Receptionist/Nurse Check-In
  SCHEDULED --> CANCELLED : Cancel (releases slot)
  CONFIRMED --> CANCELLED : Cancel (releases slot)
  SCHEDULED --> NO_SHOW : Mark No-Show
  CONFIRMED --> NO_SHOW : Mark No-Show
  CHECKED_IN --> IN_PROGRESS : Encounter Started
  IN_PROGRESS --> COMPLETED : Encounter Completed
```

- **Overlap Protection:** PostgreSQL `btree_gist` `EXCLUDE USING gist` rejects overlapping active bookings (`SCHEDULED`, `CONFIRMED`, `CHECKED_IN`, `IN_PROGRESS`) with HTTP `409 Conflict`.
- **Waitlist:** FIFO queue (`WAITING` -> `OFFERED` with `offerExpiresAt` -> `BOOKED` atomically under exclusion constraint, or `CANCELLED` / `EXPIRED`).
