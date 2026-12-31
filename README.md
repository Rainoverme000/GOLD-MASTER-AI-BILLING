# GOLD MASTER AI — Billing Portal

Multilingual subscription checkout for the GOLD MASTER AI MT5 Expert Advisor.

## Included
- Responsive subscription page with 12 UI languages.
- Plans: $15 / 30 days, $39 / 90 days, $69 / 180 days, $119 / 365 days.
- Payment choices: USDT BEP20, USDT TRC20, native BNB on BNB Smart Chain, and GRAM on TON.
- Customer invoice, QR code, exact amount, automatic status polling.
- Server-side blockchain monitoring adapters and license record generation after a matching transfer.
- Admin endpoints protected by `ADMIN_API_KEY`.
- Supabase SQL schema.

## Important before taking real payments
This is a deployment-ready starter, not a certified payment processor. Do not advertise live automatic payment acceptance until each chain adapter has been tested with real small-value transactions and the required configuration is complete.

1. **Verify every receiving address and token contract independently.** In particular, `TON_GRAM_JETTON_MASTER` must be the exact official GRAM Jetton master address for the token you intend to accept. The project intentionally leaves it blank rather than guessing.
2. Configure a reliable BSC RPC, TRON API key, TON Center API key, and market price source for GRAM. `GRAM_USD_PRICE` is a manual price setting in this starter; refresh it from a trusted source before enabling GRAM sales.
3. BSC/Tron/TON public APIs may rate-limit or change. Test confirmations, decimals, address formats, and token contract identities on mainnet before launch.
4. The scanner currently matches exact payment amounts sent to the receiving address. Because a shared address is used, exact-amount matching can be ambiguous if two invoices have the same amount and method. The invoice adds a small unique amount increment; still, test concurrent invoices and consider unique deposit addresses or a professional payment processor for production scale.
5. A `/api/license/verify` endpoint is included and binds a license to the first MT5 login submitted. However, the existing MT5 EA has not yet been modified to call this endpoint. Do not sell a claim of automatic MT5 access activation until that integration is completed and tested.
6. The site does not promise returns. Trading can lose money.

## Setup

### 1. Supabase
- Create a Supabase project.
- Open SQL Editor and run `supabase/schema.sql`.
- Copy Project URL and `service_role` key into `server/.env` only. Never expose the service role key to the browser.

### 2. Environment
- Copy `server/.env.example` to `server/.env`.
- Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and a long random `ADMIN_API_KEY`.
- Verify receiver addresses and token contracts, and add RPC/API keys.
- Keep `TON_GRAM_JETTON_MASTER` blank until verified.

### 3. Local run
```bash
npm install
npm run install:all
npm run dev
```
Web: `http://localhost:5173` (Vite proxies are configured in `web/vite.config.js`).

### 4. Render
- Create one Node web service from this repository.
- Build command: `npm install && npm run install:all && npm run build`
- Start command: `npm start`
- Add the variables from `server/.env.example` in Render Environment.
- Health check path: `/api/health`.

## Admin API
Send `x-admin-key: YOUR_ADMIN_API_KEY`:
- `GET /api/admin/summary`
- `GET /api/admin/invoices`
- `POST /api/admin/scan`

## Payment lifecycle
Invoice is pending until the server scanner finds a matching confirmed on-chain transfer. Only then is a license code created. The scanner runs every 30 seconds. Expired pending invoices are not accepted by the scanner.
