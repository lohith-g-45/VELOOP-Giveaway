# VELOOP Giveaway Frontend

React 19/Vite frontend for the VELOOP giveaway experience.

## Install and run

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Set `.env.local`:

```dotenv
VITE_API_BASE_URL=http://localhost:3000/api
```

## Scripts

```powershell
npm run dev
npm run build
npm run preview
npm audit --omit=dev
```

## Data boundary

`src/data/giveaways.js` contains explicitly labelled demo fixtures. It preserves the assignment's six prize names and fee/currency examples:

- iPhone 15 Pro - 250 VEs
- Apple Watch - 200 VEs
- AirPods - 500 SVEs
- Amazon ₹2,000 voucher - 500 VEs
- Amazon ₹500 voucher - 300 VEs
- Amazon ₹20 voucher - 2,000 Tokens

Demo fixtures are not live balances, participation counts, transactions, or winner records. The UI reads backend data only through `src/services/api.js` when `VITE_API_BASE_URL` is configured.

No `VITE_*` variable should contain a secret or credential.
