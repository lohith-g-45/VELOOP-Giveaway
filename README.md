# VELOOP Giveaway Platform

A full-stack giveaway platform built with React, Vite, Express, Mongoose and MongoDB.

**Live site:** https://veloop-giveaway-six.vercel.app
**API:** https://veloop-giveaway-bmgf.onrender.com/api

The backend may take a little while to respond to the first request.

## Evaluation notes

- No VELOOP wallet was provided, so live joining returns "wallet unavailable". No balance is deducted.
- A winner needs a confirmed entry, so the winner and claim flows cannot be completed end to end on the live site.
- VELOOP authentication was not provided, so the application uses its own accounts and sessions.
- Demo values shown when the API is unreachable are not real statistics.

## Admin panel

Sign in with an admin account and click **Admin** in the menu, or open `/admin`.

Admins can:

- Create, view and edit giveaways and their prizes
- Add and publish winners after a giveaway ends
- View prize claims and update their status

Giveaways cannot be deleted from the panel.

**Admin access for evaluation is available on request from the repository owner.** Credentials are not published here.

## Features

- Responsive giveaway listing and individual giveaway pages
- Upcoming, active, ended and archived states with countdowns
- Join confirmation step showing the entry fee
- Registration, login and participation history
- Winner history with masked IDs
- Winner-only claim forms for physical and gift card prizes
- Loading, empty, error and retry states

## Technology

| Area | Technology |
|---|---|
| Frontend | React 19, React Router 7, Vite 8, Bootstrap 5, CSS Modules |
| Backend | Node.js 20.19+, Express 5, Mongoose 9 |
| Database | MongoDB (replica set needed for transactions) |
| Testing | `node:test`, Playwright |

## Project structure

- `frontend/` React app, assets and browser tests
- `backend/` Express API, models and tests
- `docs/` Architecture, API, database, security and deployment notes

## Local setup

Backend:

```powershell
cd backend
npm install
Copy-Item .env.example .env
npm run dev
```

Frontend, in a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

The frontend runs on `http://localhost:5173` and the API on `http://localhost:3000`. Set `VITE_API_BASE_URL=http://localhost:3000/api` for the frontend if needed (see `frontend/.env.example`).

Backend variables are listed in `backend/.env.example`. Never commit `.env` files or real keys.

## Testing

```powershell
cd backend
npm test

cd ../frontend
npm run build
npm run test:e2e
```

The browser tests use mocked API responses. `playwright.config.js` expects Google Chrome at its default Windows location.

## Security

- Entry fees and prize settings come from the server
- One participation per user per giveaway, enforced by a unique index
- CSRF protection, rate limiting, Helmet and restricted CORS
- Claim details encrypted with AES-256-GCM
- Admin routes require the `ADMIN` role

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [API documentation](docs/API_DOCUMENTATION.md)
- [Database](docs/DATABASE_DOCUMENTATION.md)
- [Deployment](docs/DEPLOYMENT_GUIDE.md)

## Not yet implemented

- Wallet and balance checks
- Device tracking and fraud risk scoring
- Automatic winner selection and reveal animation
- Full terms, privacy and support content
- Screenshots
