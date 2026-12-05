# MediCore — Authentication & Refresh Token Flow (Assessment 04)

```mermaid
sequenceDiagram
  autonumber
  participant C as Client (Browser/Test)
  participant A as Express Auth API
  participant DB as PostgreSQL (Prisma)

  C->>A: GET /api/v1/auth/csrf
  A-->>C: Set-Cookie medicore_csrf + csrfToken

  C->>A: POST /api/v1/auth/login (email, password, X-CSRF-Token)
  A->>DB: Find User by normalized email
  A->>A: Verify Argon2id password hash
  A->>DB: Transaction: Create RefreshSession (familyId, tokenHash) + AuditLog (ALLOW)
  A-->>C: Set-Cookie medicore_access (15m, HttpOnly) + medicore_refresh (7d, HttpOnly)

  C->>A: POST /api/v1/auth/refresh (medicore_refresh + X-CSRF-Token)
  A->>DB: Lookup RefreshSession by SHA-256(token)
  alt Token already revoked (Reuse Detected)
    A->>DB: Revoke entire familyId + AuditLog (DENY / TOKEN_REUSE_DETECTED)
    A-->>C: 401 Unauthorized
  else Valid active session
    A->>DB: Atomic revoke old session + create rotated session (same familyId & expiresAt) + AuditLog
    A-->>C: New medicore_access + rotated medicore_refresh cookies
  end
```
