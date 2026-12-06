# MediCore — Free-Tier Cloud Deployment Guide (Render + Vercel + Supabase)

> **Educational Simulation Notice:** MediCore is an educational healthcare simulation platform. All patient records, clinical information, and transactions are synthetic or simulated. Public deployment is prohibited until manual UAT is completed and approved in `docs/UAT_APPROVAL.md`.

---

## 1. GitHub Branch & PR Status
- **Development Branch:** `feat/release-readiness`
- **Target Release Branch:** `main`
- **Requirement:** Merge the final pull request into `main` only after required CI checks pass and peer/user approval is granted.

---

## 2. Hosting Architecture & Zero-Cost Arrangement
| Component | Platform | Free-Tier Plan | Notes |
|---|---|---|---|
| **Frontend (Next.js 15)** | Vercel | Hobby (Free) | Proxies `/api/v1/*` to Render backend so `HttpOnly` auth cookies remain same-origin |
| **Express Backend + Embedded Worker** | Render | Free Web Service | `ENABLE_EMBEDDED_WORKER=true` runs BullMQ alongside Express; **jobs pause when free instance sleeps** |
| **FastAPI Analytics** | Render | Free Web Service | Python 3.11 + Uvicorn |
| **FHIR R4 Mock & SMS Sandbox** | Render | Free Web Services | Isolated simulation mocks protected by bearer tokens |
| **PostgreSQL Database** | Supabase | Free Tier | Existing cloud DB (`DATABASE_URL` pooled + `DIRECT_URL` direct for migrations) |
| **Redis** | Upstash Redis (or Render Key Value Free) | Free Tier | TLS `rediss://` URL for BullMQ queues |
| **External Email (Cloud)** | Resend (HTTPS API) | Free Tier | Required on Render Free because outbound SMTP ports 25/465/587 are blocked; local Docker keeps Mailpit/Gmail SMTP |

> **Important Free-Tier Limitation:** Render Free web services spin down after 15 minutes of inactivity (~30–60s cold start) and do not support dedicated always-on Background Workers. Embedded worker execution (`ENABLE_EMBEDDED_WORKER=true`) processes queued jobs only while the Express web service is awake; durable PostgreSQL `outbox_events` ensure missed jobs recover on wake/restart without duplicates. Do not use artificial keep-alive traffic to bypass hosting limits.

---

## 3. Exact Service Settings

### A. Redis (Upstash Free Tier — Recommended)
1. Create a free Redis database in Upstash (Singapore/Mumbai region).
2. Copy the TLS connection string (`rediss://default:<token>@<host>:<port>`) as `REDIS_URL`.

### B. Render — FastAPI Analytics (`medicore-analytics`)
- **Repository:** `MayankAgrawal2005/Medicore` | **Branch:** `main`
- **Root Directory:** `services/analytics`
- **Runtime:** `Python 3`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/health`

### C. Render — FHIR Mock (`medicore-fhir-mock`) & SMS Sandbox (`medicore-sms-sandbox`)
- **FHIR Root Directory:** `services/fhir-mock` | **Build:** `npm install --omit=dev` | **Start:** `node server.js` | **Health:** `/health`
- **SMS Root Directory:** `services/sms-sandbox` | **Build:** `npm install --omit=dev` | **Start:** `node server.js` | **Health:** `/health`

### D. Render — Express Backend + Embedded Worker (`medicore-backend`)
- **Root Directory:** `.` (repository root)
- **Runtime:** `Node`
- **Build Command:** `npm ci && npm --workspace=@medicore/shared run build && npm --workspace=@medicore/backend exec -- prisma generate && npm --workspace=@medicore/backend run build`
- **Start Command:** `node apps/backend/dist/server.js`
- **Health Check Path:** `/api/v1/health`
- **CA Certificate:** `certs/prod-ca-2021.crt` is committed in the repo; set `DATABASE_SSL_CA_PATH=./certs/prod-ca-2021.crt`.

### E. Vercel — Next.js Frontend (`medicore-frontend`)
- **Framework Preset:** `Next.js`
- **Root Directory:** `apps/frontend`
- **Install Command:** `npm ci --prefix ../..` (or Vercel automatic monorepo root detection)
- **Build Command:** `npm run build`
- **Output Directory:** `.next`

---

## 4. Complete Environment Variable Checklist (Placeholders Only)

### Vercel Frontend
| Variable | Value / Placeholder | Notes |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | `/api/v1` | Same-origin path rewritten by `next.config.ts` so `HttpOnly` cookies work cleanly |
| `BACKEND_INTERNAL_URL` | `https://medicore-backend.onrender.com` | Server-side rewrite target (no trailing slash) |

### Render Express Backend (`medicore-backend`)
| Variable | Placeholder | Scope |
|---|---|---|
| `NODE_ENV` | `production` | Hosting |
| `DATABASE_URL` | `postgresql://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require` | Supabase Pooled |
| `DIRECT_URL` | `postgresql://postgres.<ref>:<pw>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require` | Supabase Direct |
| `DATABASE_SSL_CA_PATH` | `./certs/prod-ca-2021.crt` | Strict TLS |
| `JWT_ACCESS_SECRET` | `<64-char-random-hex>` | Secret |
| `JWT_REFRESH_SECRET` | `<64-char-random-hex>` | Secret |
| `JWT_ACCESS_TTL` | `15m` | Config |
| `JWT_REFRESH_TTL` | `7d` | Config |
| `FRONTEND_URL` | `https://<your-app>.vercel.app` | CORS/CSRF & Activation links |
| `REDIS_URL` | `rediss://default:<token>@<host>:<port>` | Upstash TLS |
| `ENABLE_EMBEDDED_WORKER` | `true` | Runs BullMQ worker in-process on free tier |
| `ANALYTICS_SERVICE_URL` | `https://medicore-analytics.onrender.com` | Internal service |
| `FHIR_BASE_URL` | `https://medicore-fhir-mock.onrender.com/fhir` | Internal service |
| `SMS_SANDBOX_URL` | `https://medicore-sms-sandbox.onrender.com` | Internal service |
| `INTERNAL_SERVICE_TOKEN` | `<random-32-char-token>` | Matches FastAPI |
| `FHIR_SERVICE_TOKEN` | `<random-32-char-token>` | Matches FHIR mock |
| `SMS_SANDBOX_TOKEN` | `<random-32-char-token>` | Matches SMS sandbox |
| `WEBHOOK_SIGNING_SECRET` | `<random-32-char-token>` | Outbox HMAC |
| `EMAIL_EXTERNAL_ENABLED` | `false` (set `true` only with approval) | Safety default |
| `EMAIL_PROVIDER` | `gmail_api` / `resend` / `smtp` | Use `gmail_api` or `resend` over HTTPS on Render Free (`smtp` for local Docker) |
| `GMAIL_USER` | `<your-gmail-address>` | Required when `EMAIL_PROVIDER=gmail_api` |
| `GMAIL_CLIENT_ID` | `<google-oauth-client-id>` | Required when `EMAIL_PROVIDER=gmail_api` |
| `GMAIL_CLIENT_SECRET` | `<google-oauth-client-secret>` | Required when `EMAIL_PROVIDER=gmail_api` |
| `GMAIL_REFRESH_TOKEN` | `<google-oauth-refresh-token>` | Required when `EMAIL_PROVIDER=gmail_api` (Testing mode expires every 7 days) |
| `RESEND_API_KEY` | `<resend-api-key>` | Required only when `EMAIL_PROVIDER=resend` |
| `SMTP_FROM` | `onboarding@resend.dev` (or verified domain) | Sender (used by `smtp` / `resend`) |
| `SMTP_FROM_NAME` | `MediCore Healthcare Simulation` | Sender Name |
| `INVITATION_TOKEN_TTL_HOURS` | `24` | Activation TTL |

> **Google OAuth Testing Mode Limitation:** When the Google Cloud OAuth consent screen is in **Testing** mode, `GMAIL_REFRESH_TOKEN` expires every **7 days**. If staff invitation delivery fails with `GMAIL_OAUTH_EXPIRED`, re-authorize the `gmail.send` scope in Google OAuth Playground / Cloud Console and update `GMAIL_REFRESH_TOKEN` in Render.

### Local Docker Only (Do NOT set in Render)
`DEFAULT_SMTP_HOST=mailpit`, `SMTP_HOST=mailpit|smtp.gmail.com`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `TEST_DATABASE_URL`.

### Render Analytics / FHIR / SMS
- **Analytics:** `INTERNAL_SERVICE_TOKEN=<same-token>`
- **FHIR Mock:** `FHIR_SERVICE_TOKEN=<same-token>`
- **SMS Sandbox:** `SMS_SANDBOX_TOKEN=<same-token>`

---

## 5. Safe Migration, Backup & Restore Procedures
1. **Backup before migration (never reset/truncate Supabase):**
   ```bash
   pg_dump "$DIRECT_URL" -F c -f backup_pre_release.dump
   ```
2. **Apply pending Prisma migrations:**
   ```bash
   npx prisma migrate deploy --schema=apps/backend/prisma/schema.prisma
   ```
3. **Isolated Restore Verification:** Restore `.dump` into an isolated local PostgreSQL database (`pg_restore`) and verify table counts before touching production.

---

## 6. Health, Smoke Test & Rollback
1. Verify `GET https://medicore-backend.onrender.com/api/v1/health` and `GET https://medicore-backend.onrender.com/api/v1/ready`.
2. Verify Vercel `https://<your-app>.vercel.app/login`, `/api/v1/auth/csrf`, login cookie issuance, and all 7 role dashboards.
3. **Rollback:** In Render Dashboard -> `Events` -> click **Rollback** on the previous healthy deploy; in Vercel -> `Deployments` -> **Promote to Production** on the previous stable build.

---

## 7. Incident Contacts & Audit Retention
- **Audit Retention Policy:** Append-only `audit_logs` retained for the full academic evaluation lifecycle (minimum 90 days in simulated environment; no automated purge).
- **Primary Maintainer / Incident Contact:** Repository Owner (`MayankAgrawal2005`, GitHub Issues #3–#5).
