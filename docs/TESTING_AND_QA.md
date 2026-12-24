# Testing and QA Report

## Backend

Run:

```powershell
cd D:\internship_veloop\VELOOP-Giveaway\backend
npm test
npm audit --omit=dev
```

The built-in Node test suite covers health, database readiness, API errors, CORS, Helmet, rate limiting, models, auth boundaries, wallet boundaries, idempotency, winner publication, claim encryption, and lifecycle derivation.

## Frontend

Run:

```powershell
cd D:\internship_veloop\VELOOP-Giveaway\frontend
npm run build
npm run test:e2e
npm audit --omit=dev
```

The Playwright suite verifies demo catalogue rendering, filters, detail and unknown routes, mobile navigation, and no horizontal overflow at 320 through 1920 pixels.

## Infrastructure limitation

A local MongoDB binary was not available during implementation, so transaction integration can be exercised only against a configured replica set or `mongos`; health-only behavior is tested locally.
