# Technology Justification

## 1. Prisma ORM (Selected PostgreSQL ORM / Query Layer)
The handbook (`Medicore (1).docx`, Section 4) states: *"PostgreSQL; ORM/query layer selected and justified by the learner."*

**Justification for Prisma ORM:**
1. **Type-safe contracts:** Generates strongly typed TypeScript models aligned with the Express backend and shared workspace types, reducing schema-drift bugs.
2. **Version-controlled migrations:** `prisma migrate` produces deterministic SQL migration files, allowing us to embed native PostgreSQL DDL such as `CREATE EXTENSION btree_gist` and `EXCLUDE USING gist` for appointment overlap prevention.
3. **Transaction & concurrency support:** Supports interactive `$transaction` blocks with `Serializable` or `ReadCommitted` isolation levels for refresh-token rotation and concurrent booking workflows.
4. **Parameterized queries by default:** Protects against SQL injection across all standard CRUD and relational queries.

## 2. Supabase PostgreSQL (Managed Cloud Database Provider)
The handbook allows selecting a managed hosting/database provider while keeping zero budget on free tiers.

**Justification for Supabase PostgreSQL:**
1. Provides genuine managed PostgreSQL 15/16+ with `btree_gist` extension support, TLS connections, and connection pooling (PgBouncer) on the free tier.
2. **Supabase Auth is explicitly NOT used:** Authentication, session rotation, RBAC, consent, and auditing are implemented directly in Express + PostgreSQL to satisfy Assessment 04 learning outcomes.
3. **Test Isolation:** Automated destructive tests run exclusively against an isolated local PostgreSQL instance (port 5433) rather than the cloud database.

## 3. Approval Status
- Prisma ORM & Supabase PostgreSQL justification documented here; formal evaluator sign-off is tracked as **PENDING** in `docs/APPROVALS.md`.
