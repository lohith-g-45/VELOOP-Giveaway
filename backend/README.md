# VELOOP Giveaway API

This package contains the Express/Mongoose API, giveaway and prize models, public read APIs, protected administrative APIs, participation and claim routes, and isolated VELOOP authentication/wallet adapters. VELOOP production integrations are not configured or fabricated.

## Requirements

- Node.js 20.19 or newer
- npm
- MongoDB is optional for local health-only mode. Participation record creation/finalization, administrative giveaway changes, winner publication, and claim submission/status updates use MongoDB transactions, so those operations require a replica set or `mongos`.

## Install and configure

From `backend/`:

```powershell
npm install
Copy-Item .env.example .env
```

Set `MONGODB_URI` to a real, authorized MongoDB URI in `.env` when available. Transaction-dependent operations require a replica set or `mongos`. Do not commit `.env`; the backend `.gitignore` excludes it. `FRONTEND_URL` must be the exact allowed browser origin. No real credentials or database URI are included.

Set `CSRF_HMAC_SECRET` to a dedicated base64-encoded 32-byte key in the local `.env` or approved secret manager. Generate a key locally with `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"` and store its output securely. Never reuse `CLAIM_DATA_ENCRYPTION_KEY`, put the generated value in source control, or share it. The application fails startup when this key is missing or invalid. Configure the same key on every backend instance. Rotating the key invalidates existing CSRF tokens; authenticated clients can obtain the replacement by requesting `/api/v1/auth/me`.

## Run and test

```powershell
npm run dev
npm test
```

`npm run dev` uses Node.js built-in watch mode. Use `npm start` for a non-watch process. With no `MONGODB_URI`, the API starts in health-only mode and logs that database-dependent functionality is unavailable. `GET /api/health` responds with HTTP 503 and reports the API process as running and MongoDB as disconnected. If a URI is configured but MongoDB cannot be reached, startup logs the connection error and exits without listening.

## Health endpoint

`GET /api/health` returns the shared `data` and `meta.requestId` envelope. It reports application/API status, an ISO timestamp, and Mongoose connection status (`connected`, `disconnected`, `connecting`, `disconnecting`, or `unknown`). HTTP 200 means MongoDB is connected; otherwise the endpoint returns HTTP 503. It does not claim the API process is the same as database readiness.

## Infrastructure and security

- Production startup requires MongoDB and a dedicated 32-byte CSRF HMAC key. It also requires a valid 32-byte claim encryption key, HTTPS frontend origin, and a non-loopback frontend origin.
- Session mutations require both a valid HttpOnly session cookie and the configured CSRF origin/token. Forgot-password requests use pre-authentication CSRF and never claim email delivery.
- Administrative mutations have a dedicated limiter. Rate-limit state is process-local and requires a shared limiter or proxy coordination for multi-instance deployments.

- `src/app.js` configures Helmet, single-origin credentialed CORS, request IDs, general and sensitive-action rate limits, bounded JSON/URL-encoded parsers, health/giveaway/participation/claim/admin routes, not-found handling, and centralized errors.
- `src/config/env.js` validates environment settings without logging secrets.
- `src/config/database.js` connects through Mongoose, logs connection success/failure, and exposes the actual connection state.
- `src/server.js` awaits database startup before listening when a URI is supplied. When it is absent, it starts health-only mode and database-dependent routes return `503`.
- Error responses use a consistent envelope and do not expose stack traces or internal details. Helmet adds browser security headers, and disallowed CORS origins receive no allow-origin header.
- CSRF tokens are deterministically HMAC-derived from the session ID and its unpredictable token hash. `GET /api/v1/auth/me` returns the session's stable token without writing session state; session expiry or revocation still blocks requests through authentication.
- Login and registration first call `POST /api/v1/auth/csrf`. Its short-lived HttpOnly pre-auth cookie is bound to a one-time CSRF token; the backend stores only a hash of the cookie state and atomically consumes it before processing credentials or registration data.

## Environment variables

| Variable | Purpose | Default/behavior |
|---|---|---|
| `PORT` | HTTP listen port. | `3000`; must be an integer from 1 to 65535. |
| `NODE_ENV` | Runtime environment. | `development`; accepts `development`, `test`, or `production`. |
| `MONGODB_URI` | MongoDB connection string. | Optional for health-only mode; must use `mongodb://` or `mongodb+srv://` when set. |
| `FRONTEND_URL` | Exact CORS origin. | `http://localhost:5173` outside production; required in production. |
| `TEST_AUTH_TOKEN` | Test-only bearer secret. | Optional; ignored outside `NODE_ENV=test`; no default is enabled. |
| `TEST_WALLET_MODE` | Test-only wallet result (`success`, `failure`, or `unavailable`). | Test environment only; default is unavailable. |
| `CLAIM_DATA_ENCRYPTION_KEY` | Base64-encoded 32-byte AES key for sensitive claim fields. | Required for claim submission; provide through an approved secret manager, never commit it. |
| `CSRF_HMAC_SECRET` | Base64-encoded 32-byte HMAC key dedicated to CSRF token derivation. | Required at startup; must be distinct from all encryption/session keys and shared across API instances. |
| `SESSION_MAX_AGE_MS` | Application session lifetime in milliseconds. | Defaults to 28800000 (8 hours); must be 5 minutes to 30 days. |
| `APP_BOOTSTRAP_ADMIN_NAME` | One-time administrator bootstrap name. | Required only when running the bootstrap CLI. |
| `APP_BOOTSTRAP_ADMIN_EMAIL` | One-time administrator bootstrap email. | Required only when running the bootstrap CLI. |
| `APP_BOOTSTRAP_ADMIN_PASSWORD` | One-time administrator bootstrap password. | Required only when running the bootstrap CLI; remove after use. |
| `APP_BOOTSTRAP_DATABASE_NAME` | Exact database name confirmation for one-time administrator bootstrap. | Required only when running the bootstrap CLI; must match the connected MongoDB database name. |

## One-time administrator bootstrap

The bootstrap compares `APP_BOOTSTRAP_DATABASE_NAME` to the actual database name reported by the connected MongoDB server. For the current development Atlas database, set it to `velop_giveaway` only after confirming that `MONGODB_URI` targets that database. The URI and administrator credentials must be supplied locally and must never be pasted into chat or committed.

From the repository root, use a dedicated local PowerShell window. Supply the connection URI and administrator name, email, and password through a local secret manager or secure local environment injector; do not type secret literals into commands that may be saved in shell history.

```text
MONGODB_URI
APP_BOOTSTRAP_ADMIN_NAME
APP_BOOTSTRAP_ADMIN_EMAIL
APP_BOOTSTRAP_ADMIN_PASSWORD
APP_BOOTSTRAP_DATABASE_NAME
```

Then set the explicit confirmation and run from `backend/`:

```powershell
Set-Location backend
$env:APP_BOOTSTRAP_DATABASE_NAME = 'velop_giveaway'
npm run bootstrap:admin
Remove-Item Env:APP_BOOTSTRAP_ADMIN_PASSWORD -ErrorAction SilentlyContinue
```

The command requires MongoDB transaction support, refuses if an administrator or conflicting account exists, and creates the admin plus its audit event in one transaction. A unique guard document ensures only one concurrent bootstrap can commit. A failed transaction leaves no guard behind. Remove `APP_BOOTSTRAP_ADMIN_PASSWORD` from the environment immediately after completion; close the dedicated shell when finished. The bootstrap does not create a login session. Log in normally afterward.

## API routes

All business routes require a connected database. The user/admin routes additionally require the authentication adapter to verify credentials; only synthetic test authentication is available when `NODE_ENV=test`.

| Method | Path | Access / behavior |
|---|---|---|
| `GET` | `/api/v1/giveaways` | Public list of non-draft giveaway records, including confirmed participant counts. |
| `GET` | `/api/v1/giveaways/:id` or `/api/v1/giveaways/slug/:slug` | Public giveaway details and confirmed participant count. |
| `GET` | `/api/v1/giveaways/:id/winners` or `/api/v1/giveaways/slug/:slug/winners` | Public winner records only after publication; private user/claim fields are excluded. |
| `POST` | `/api/v1/giveaways/:id/participate` | Authenticated, session-CSRF-protected participation request for a stored `ACTIVE` giveaway within its dates; idempotency key and unique indexes prevent duplicate records. |
| `GET` | `/api/v1/giveaways/:id/my-status` | Authenticated caller's own participation state and illustrative entry configuration. |
| `GET` | `/api/v1/giveaways/participations/me?page=1&limit=20` | Authenticated caller's paginated history with giveaway, prize, lifecycle, and published winner information. Maximum page size is 50. |
| `GET`, `POST` | `/api/v1/giveaways/:id/my-claim`, `/api/v1/giveaways/:id/claim` | Winner-only claim status/submission. Claim PII is excluded from responses and logs. |
| `GET` | `/api/v1/admin/giveaways` | Admin-only paginated giveaway listing, search, status filtering, and lifecycle statistics. |
| `GET` | `/api/v1/admin/giveaways/:id` | Admin-only giveaway detail used to prepopulate editing. |
| `POST`, `PATCH` | `/api/v1/admin/giveaways`, `/api/v1/admin/giveaways/:id` | Admin-only giveaway create/update with field allow-lists and lifecycle validation. |
| `POST` | `/api/v1/admin/giveaways/:id/prizes` | Admin-only prize configuration. |
| `GET` | `/api/v1/admin/giveaways/:id/winners` | Admin-only draft/published winner review. |
| `POST` | `/api/v1/admin/giveaways/:id/winners/draft` | Admin-only private manual winner record creation; no random draw is performed. |
| `PATCH` | `/api/v1/admin/giveaways/:id/winners/publish` | Admin-only publication of existing selected records. Re-publication is rejected rather than replacing winners. |
| `POST` | `/api/v1/admin/giveaways/:id/winners` | Legacy combined publication route for a validated manual winner set. Identical replays are idempotent; different winners cannot replace publication. |
| `GET` | `/api/v1/admin/claims` | Admin-only paginated claim review list. |
| `GET` | `/api/v1/admin/claims/:id` | Admin-only claim detail with authorized decrypted PII review. |
| `PATCH` | `/api/v1/admin/claims/:id` | Admin-only claim status transition with an audit record. |

`frontend/.env.example` sets `VITE_API_BASE_URL` for the frontend service boundary. The canonical base URL and any deployment origin still need to be supplied for a real deployment.

## Unavailable production integrations and limitations

- VELOOP token verification, canonical user IDs, and admin roles are unknown. Production auth therefore fails closed with `AUTH_NOT_CONFIGURED`.
- The authoritative wallet, supported currency rules, debit/idempotency/reversal contract, and credentials were not supplied. Production participation fails with `WALLET_UNAVAILABLE` before creating pending records. Wallet outcomes that are not explicitly confirmed remain pending rather than being presented as success or failure. Test-only success/failure modes are isolated mocks and are not live transactions.
- Entry amounts and currency labels are illustrative configuration only in this standalone project. No real or fictional VEs, SVEs, or Tokens are deducted, no wallet balance is simulated, and a production success response cannot occur until an approved wallet adapter is implemented and verified.
- Participation uses transaction-bound pending/finalization writes, a unique user/giveaway constraint, unique participation/entry-transaction links, and idempotency replay keys. Production still requires an approved external-wallet status, reversal, and reconciliation workflow before participation can be enabled.
- Participation history is queried only by the authenticated user ID, paginated with a maximum page size of 50, and excludes internal user/transaction identifiers. Entry counts are omitted because the schema has no supported per-participation entry count.
- No giveaway records are seeded; assignment fixture values in the frontend remain demo-only.
- Winner-selection algorithm, approved selection process, claim deadline, fulfillment/email, and fraud policy were not supplied. The admin endpoint accepts a protected validated publication result; it does not select winners.
- Claim fields are encrypted with AES-256-GCM before persistence and are excluded from normal reads/responses/logs. Key rotation and an authorized fulfillment/decryption workflow still require VELOOP's secret-management and privacy procedures.
- No live MongoDB URI was available. Connected database behavior and transaction execution require deployment against an authorized transaction-capable MongoDB environment.
