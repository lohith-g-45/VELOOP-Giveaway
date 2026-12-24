# Local Setup Guide

## Requirements

- Node.js 20.19 or newer
- npm
- Optional MongoDB replica set or `mongos`
- Chromium installed through Playwright for browser tests

## Backend

```powershell
cd D:\internship_veloop\VELOOP-Giveaway\backend
npm install
Copy-Item .env.example .env
npm run dev
```

Leave `MONGODB_URI` empty for health-only mode. Never enable test authentication or the test wallet in production.

## Frontend

```powershell
cd D:\internship_veloop\VELOOP-Giveaway\frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

Set `VITE_API_BASE_URL=http://localhost:3000/api` for API-backed behavior. Browser variables must never contain secrets.

## Test commands

```powershell
cd D:\internship_veloop\VELOOP-Giveaway\backend
npm test

cd D:\internship_veloop\VELOOP-Giveaway\frontend
npm run build
npx playwright install chromium
npm run test:e2e
```
