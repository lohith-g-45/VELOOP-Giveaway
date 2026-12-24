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

## Run and test

```powershell
npm run dev
npm test
```

`npm run dev` uses Node.js built-in watch mode. Use `npm start` for a non-watch process. With no `MONGODB_URI`, the API starts in health-only mode and logs that database-dependent functionality is unavailable. `GET /api/health` responds with HTTP 503 and reports the API process as running and MongoDB as disconnected. If a URI is configured but MongoDB cannot be reached, startup logs the connection error and exits without listening.

## Health endpoint

`GET /api/health` returns the shared `data` and `meta.requestId` envelope. It reports application/API status, an ISO timestamp, and Mongoose connection status (`connected`, `disconnected`, `connecting`, `disconnecting`, or `unknown`). HTTP 200 means MongoDB is connected; otherwise the endpoint returns HTTP 503. It does not claim the API process is the same as database readiness.

## Infrastructure and security

- `src/app.js` configures Helmet, single-origin credentialed CORS, request IDs, general and sensitive-action rate limits, bounded JSON/URL-encoded parsers, health/giveaway/participation/claim/admin routes, not-found handling, and centralized errors.
- `src/config/env.js` validates environment settings without logging secrets.
- `src/config/database.js` connects through Mongoose, logs connection success/failure, and exposes the actual connection state.
- `src/server.js` awaits database startup before listening when a URI is supplied. When it is absent, it starts health-only mode and database-dependent routes return `503`.
- Error responses use a consistent envelope and do not expose stack traces or internal details. Helmet adds browser security headers, and disallowed CORS origins receive no allow-origin header.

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

## API routes

All business routes require a connected database. The user/admin routes additionally require the authentication adapter to verify credentials; only synthetic test authentication is available when `NODE_ENV=test`.

| Method | Path | Access / behavior |
|---|---|---|
| `GET` | `/api/v1/giveaways` | Public list of non-draft giveaway records, including confirmed participant counts. |
| `GET` | `/api/v1/giveaways/:id` or `/api/v1/giveaways/slug/:slug` | Public giveaway details and confirmed participant count. |
| `GET` | `/api/v1/giveaways/:id/winners` or `/api/v1/giveaways/slug/:slug/winners` | Public winner records only after publication; private user/claim fields are excluded. |
| `POST` | `/api/v1/giveaways/:id/participate` | Authenticated participation using configured server-side prize fee; wallet adapter is unavailable outside explicit test mode. |
| `GET` | `/api/v1/giveaways/:id/my-status` | Authenticated caller's own participation state. |
| `GET` | `/api/v1/giveaways/participations/me` | Authenticated caller's participation history. |
| `GET`, `POST` | `/api/v1/giveaways/:id/my-claim`, `/api/v1/giveaways/:id/claim` | Winner-only claim status/submission. Claim PII is excluded from responses and logs. |
| `POST`, `PATCH` | `/api/v1/admin/giveaways`, `/api/v1/admin/giveaways/:id` | Admin-only giveaway create/update with field allow-lists and lifecycle validation. |
| `POST` | `/api/v1/admin/giveaways/:id/prizes` | Admin-only prize configuration. |
| `POST` | `/api/v1/admin/giveaways/:id/winners` | Admin-only publication of an externally selected, validated winner set; no winner-selection algorithm is implemented. Publication and audit record are transactional. |
| `PATCH` | `/api/v1/admin/claims/:id` | Admin-only claim status transition with an audit record. |

`frontend/.env.example` sets `VITE_API_BASE_URL` for the frontend service boundary. The canonical base URL and any deployment origin still need to be supplied for a real deployment.

## Unavailable production integrations and limitations

- VELOOP token verification, canonical user IDs, and admin roles are unknown. Production auth therefore fails closed with `AUTH_NOT_CONFIGURED`.
- The authoritative wallet, supported currency rules, debit/idempotency/reversal contract, and credentials were not supplied. Production participation fails with `WALLET_UNAVAILABLE` before creating pending records. Wallet outcomes that are not explicitly confirmed remain pending for reconciliation rather than being presented as success or failure. Test-only success/failure modes are not live transactions.
- Participation uses pending records plus a unique user/giveaway constraint and replay keys, but a production external wallet still requires an approved status/reversal/reconciliation workflow before this endpoint can be enabled.
- No giveaway records are seeded; assignment fixture values in the frontend remain demo-only.
- Winner-selection algorithm, approved selection process, claim deadline, fulfillment/email, and fraud policy were not supplied. The admin endpoint accepts a protected validated publication result; it does not select winners.
- Claim fields are encrypted with AES-256-GCM before persistence and are excluded from normal reads/responses/logs. Key rotation and an authorized fulfillment/decryption workflow still require VELOOP's secret-management and privacy procedures.
- No live MongoDB URI was available. Connected database behavior and transaction execution require deployment against an authorized transaction-capable MongoDB environment.
