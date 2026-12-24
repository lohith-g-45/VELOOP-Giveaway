# VELOOP Giveaway Platform

A full-stack giveaway platform prototype built with React, Vite, Express, Mongoose, and MongoDB. It demonstrates safe giveaway discovery, server-controlled participation boundaries, winner publication, winner-only claims, and claim PII protection.

> The assignment's six prize mappings are demo fixture data. Live authentication, wallet transactions, winner selection, and fulfillment are not enabled or represented as successful.

## Problem and scope

VELOOP giveaway users need a responsive catalogue and a clear way to understand prize rules and participation states. The platform also needs protected server-side fee, identity, lifecycle, winner, and claim enforcement. This repository provides that implementation boundary locally and documents the external VELOOP dependencies required for production.

## Features

- Responsive React/Vite giveaway catalogue and detail pages
- Upcoming, active, ended, and archived status presentation
- Loading, empty, unavailable, retry, and explicit demo states
- Public giveaway and winner APIs
- Authenticated participation and winner-only claim routes
- MongoDB transaction workflows for participation, publication, and claim changes
- Test-only authentication and wallet adapters with production fail-closed behavior
- AES-256-GCM encryption for stored claim PII
- Helmet, restricted CORS, rate limiting, request IDs, and centralized safe errors

## Technology stack

| Area | Technology |
|---|---|
| Frontend | React 19, React Router 7, Vite 8, Bootstrap 5, CSS Modules |
| Backend | Node.js 20.19+, Express 5, Mongoose 9 |
| Database | MongoDB; replica set or `mongos` required for transaction workflows |
| Testing | Node.js `node:test`, Playwright |

## Architecture

```text
Browser
  -> React/Vite frontend
  -> Express API
     -> Authentication/authorization middleware
     -> Giveaway, participation, winner, claim routes
     -> Mongoose models and MongoDB transactions
     -> VELOOP auth/wallet adapter boundaries
```

See [architecture](docs/ARCHITECTURE.md), [API documentation](docs/API_DOCUMENTATION.md), and [database documentation](docs/DATABASE_DOCUMENTATION.md).

## Repository structure

- `frontend/` - React UI, API client, assets, and Playwright tests
- `backend/` - Express API, Mongoose models, security, and integration boundaries
- `docs/` - Architecture, setup, security, testing, deployment, compliance, and handover
- `PROJECT_CONTEXT.md` - Consolidated maintenance context

## Important API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | API and database readiness |
| `GET` | `/api/v1/giveaways` | Public giveaway list |
| `GET` | `/api/v1/giveaways/:giveawayId` | Public giveaway detail |
| `GET` | `/api/v1/giveaways/:giveawayId/winners` | Published public winners |
| `POST` | `/api/v1/giveaways/:giveawayId/participate` | Authenticated participation |
| `GET` | `/api/v1/giveaways/:giveawayId/my-claim` | Authenticated winner-only claim status |
| `POST` | `/api/v1/giveaways/:giveawayId/claim` | Authenticated winner-only claim submission |
| `POST` | `/api/v1/admin/giveaways` | Protected giveaway creation |

The formal machine-readable contract is [openapi.json](docs/openapi.json).

## Database design

Core models are `Giveaway`, `GiveawayParticipation`, `GiveawayEntryTransaction`, `GiveawayWinner`, `PrizeClaim`, `FraudEvent`, and `AuditLog`. Prizes are event-scoped subdocuments. Duplicate participation and winner relationships use database uniqueness, while transactions protect local participation, publication, and claim updates.

## Security

- Server-owned fee and currency configuration
- Verified-identity boundaries; client identities are never trusted
- Test-only auth/wallet modes cannot run in production
- AES-256-GCM claim data encryption
- Public winner redaction and private claim-field projection
- Centralized safe errors and request correlation

## Local setup

Prerequisites: Node.js 20.19+, npm, and optional MongoDB.

### Backend

```powershell
Set-Location backend
npm install
Copy-Item .env.example .env
npm run dev
```

### Frontend

```powershell
Set-Location frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

Default origins are `http://localhost:5173` and `http://localhost:3000`.

## Environment variables

Only server-side variables may contain secrets.

```text
PORT=3000
NODE_ENV=development
MONGODB_URI=
FRONTEND_URL=http://localhost:5173
CLAIM_DATA_ENCRYPTION_KEY=
TEST_AUTH_TOKEN=
TEST_WALLET_MODE=
VITE_API_BASE_URL=http://localhost:3000/api
```

Use placeholder values in `.env.example`; never commit real credentials.

## Demo mode

The frontend demo collection is clearly labelled and is not a live API fallback. To seed fixtures locally:

```powershell
Set-Location backend
npm run seed:demo
```

The seed refuses production and refuses an unconfigured database.

## Testing

```powershell
Set-Location backend
npm test
npm audit --omit=dev

Set-Location frontend
npm run build
npx playwright install chromium
npm run test:e2e
npm audit --omit=dev
```

See [testing and QA](docs/TESTING_AND_QA.md).

## Deployment and VELOOP limitations

MongoDB, authentication, wallet, staging, winner selection, fulfillment, legal/support copy, hosting, and launch approval require VELOOP-provided contracts or infrastructure. Production authentication and wallet operations remain fail closed until officially implemented and verified.

See [deployment](docs/DEPLOYMENT_GUIDE.md), [VELOOP integration checklist](docs/VELOOP_INTEGRATION_CHECKLIST.md), and [final handover](docs/FINAL_PROJECT_HANDOVER.md).

## Screenshots

No verified project screenshots are currently included.

## Future improvements

- Official VELOOP authentication and role integration
- Verified staging wallet and MongoDB transactions
- Authenticated join and claim UI
- Approved winner-selection workflow
- Physical/digital fulfillment integrations
- Approved Terms, Privacy, and Support destinations
- Shared rate-limit storage and production monitoring

## License

No license has been confirmed. License information should not be added until the repository owner makes a licensing decision.
