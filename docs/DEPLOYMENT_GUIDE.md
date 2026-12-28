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

## Vercel frontend and Render API

The Vercel project must use `frontend` as its Root Directory, with the Vite build output in `dist`. [`frontend/vercel.json`](../frontend/vercel.json) proxies `/api/:path*` to `https://veloop-giveaway-bmgf.onrender.com/api/:path*` before routing other paths to `/index.html`. Vercel serves generated static files normally; keep the API rewrite ahead of the SPA fallback.

Production frontend builds use the same-origin `/api` base path, even if an old absolute `VITE_API_BASE_URL` remains configured in Vercel. Local development continues to use `VITE_API_BASE_URL=http://localhost:3000/api`. Do not configure a browser API URL pointing directly at Render for production.

Keep the Render `FRONTEND_URL` set to the exact browser origin, `https://veloop-giveaway-six.vercel.app`. The rewrite must forward the browser's `Origin` and `Cookie` request headers and return upstream `Set-Cookie` headers unchanged; these are needed by the existing Origin and CSRF checks and host-only cookies.

After deploying this configuration, verify in the browser that authentication requests use the Vercel `/api/...` URL and that the `POST /api/v1/auth/csrf` bootstrap response sets a host-only cookie with `HttpOnly`, `Secure`, `SameSite=Strict`, and the existing auth path; the subsequent login request must include that cookie. Confirm the request reaches Render with the original Vercel `Origin`. Automated local tests validate the rewrite configuration and API URL construction, but cannot prove header/cookie forwarding by the deployed Vercel proxy.
