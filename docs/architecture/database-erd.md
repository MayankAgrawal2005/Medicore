# MediCore — Clinical Relational Database ERD (Assessment 03)

```mermaid
erDiagram
  User ||--o| Patient : "has profile"
  User ||--o| Staff : "has profile"
  User ||--o{ RefreshSession : "owns sessions"
  User ||--o{ AuditLog : "acts in"
  User ||--o{ Notification : "receives"

  Department ||--o{ Staff : "employs"
  Department ||--o{ Provider : "houses"
  Staff ||--o| Provider : "practices as"

  Patient ||--o{ CareAssignment : "assigned to"
  Staff ||--o{ CareAssignment : "cares for"
  Patient ||--o{ Consent : "grants"
  Staff ||--o{ Consent : "receives"

  Provider ||--o{ ProviderAvailability : "defines"
  Provider ||--o{ Appointment : "scheduled for"
  Patient ||--o{ Appointment : "books"
  Provider ||--o{ Waitlist : "queues for"
  Patient ||--o{ Waitlist : "joins"

  Appointment ||--o| Encounter : "initiates"
  Patient ||--o{ Encounter : "undergoes"
  Provider ||--o{ Encounter : "conducts"
  Encounter ||--o{ Diagnosis : "records"
  Encounter ||--o{ Vital : "captures"
  Encounter ||--o{ Prescription : "issues"
  Prescription ||--o{ PrescriptionItem : "contains"

  Encounter ||--o{ LabOrder : "requests"
  LabTest ||--o{ LabOrder : "specifies"
  LabOrder ||--o{ LabResult : "produces"

  Patient ||--o{ Invoice : "billed via"
  Invoice ||--o{ InvoiceItem : "itemizes"
  Invoice ||--o{ Payment : "settled by"
```
