## Summary & Assessment Identifiers
- **Assessments Covered:** <!-- e.g., A10, A11, A12, A13 -->
- **Related Issues:** <!-- e.g., #3, #4 -->
- **Functional Changes:**
  - 

## Security & Clinical Data Impact
- **Authentication / Authorization / RBAC Impact:** <!-- None / Describe -->
- **Consent & Record-Level Access Impact:** <!-- None / Describe -->
- **Audit Logging Impact:** <!-- None / Describe -->
- **Database Migration / Clinical Constraint Impact:** <!-- None / Describe migration & rollback -->

## Verification & Test Evidence
- [ ] `npm run lint` & `npm run typecheck` pass
- [ ] `npm run test` & `npm run test:frontend` pass against isolated `TEST_DATABASE_URL`
- [ ] Python `pytest` (`npm run test:analytics`) passes
- [ ] `npm run security:scan` passes (0 secrets / tracked `.env` files)
- [ ] OpenAPI / API docs updated (if routes changed)

## Responsible Use & Secret Protection Confirmation
- [ ] All patient, clinical, lab, and billing data is 100% synthetic/simulated.
- [ ] No real PHI, PII, payment gateways, or AI medical diagnoses added.
- [ ] No `.env`, certificates, private keys, or credentials committed.

## Known Limitations
- 

## Reviewer Checklist (Clinical & Security Review)
- [ ] RBAC & record-level ownership/CareAssignment verified
- [ ] Consent enforcement & revocation behavior verified
- [ ] Append-only audit events recorded for allow/deny outcomes
- [ ] PostgreSQL constraints & transactions preserved (no Supabase destructive actions)
