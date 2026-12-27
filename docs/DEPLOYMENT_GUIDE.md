# Deployment Guide

## Prerequisites

VELOOP must approve the hosting environment, domain, MongoDB topology, authentication, wallet, claims fulfillment, monitoring, and secrets.

## Configuration

- Set `NODE_ENV=production`.
- Set `FRONTEND_URL` to the exact frontend HTTPS origin.
- Set `MONGODB_URI` for an approved replica set or `mongos`.
- Set a secrets-manager-provided 32-byte Base64 claim encryption key.
- Never set `TEST_AUTH_TOKEN` or `TEST_WALLET_MODE`.

## Build and run

```powershell
cd D:\internship_veloop\VELOOP-Giveaway\backend
npm ci
npm start

cd D:\internship_veloop\VELOOP-Giveaway\frontend
npm ci
npm run build
npm run preview
```

Deploy the frontend build to approved static hosting and the backend to approved Node hosting. Use HTTPS, monitoring, centralized logs, secret rotation, database backups, health/readiness checks, and staged rollback.

The frontend is a Vite SPA. Static hosting must rewrite non-file routes such as `/dashboard`, `/admin`, `/login`, `/giveaways/:slug`, and `/giveaways/:slug/claim` to `index.html` while preserving static asset paths. Do not use `npm run preview` as a production server.
