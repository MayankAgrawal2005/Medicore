# Simulated Billing Workflow (Assessments 02 & 07)

```mermaid
stateDiagram-v2
  [*] --> DRAFT : Billing Officer creates (server-calculated INR totalCents)
  DRAFT --> ISSUED : Billing Officer issues invoice (Notifies Patient)
  ISSUED --> PARTIALLY_PAID : Partial simulated payment (balance > 0)
  PARTIALLY_PAID --> PAID : Final simulated payment (balance == 0)
  ISSUED --> PAID : Full simulated payment
  DRAFT --> VOID : Cancel (0 succeeded payments)
```

- **Integer Minor Currency Units:** All amounts use integer `totalCents`, `unitPriceCents`, `amountCents` (no floats).
- **Concurrency & Idempotency:** `SELECT ... FOR UPDATE` locks the invoice row; `Idempotency-Key` prevents duplicate payment charges; overpayment is rejected (`409 Conflict`).
