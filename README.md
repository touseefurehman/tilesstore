# TileTrack — sample tile-store system (Next.js + Vercel + Neon)

A working sample of a custom POS / inventory / expense app for a tile store:

- **New Sale (POS)** – tap items sold → total is "sent to Clover" (simulated) → on approval: sale recorded, stock deducted, invoice generated.
- **Inventory & Forecast** – stock, min levels, cost / price / profit per unit, 1 / 3 / 6-month run-out forecast (recent trend + same-season last year), suggested reorder quantities.
- **Reports** – monthly / quarterly / yearly, best sellers, slow movers, highest profit, month-by-month comparison across years.
- **Expenses** – inventory purchases vs operating costs; receipt upload auto-fills the form (simulated; production = AI vision). Inventory purchases add to stock.
- **Invoices** – printable / save-as-PDF.
- **/proposal** – client-facing "why this stack" page.

## Run locally

```bash
npm install
npm run dev
```

Without configuration the app runs in **demo mode**: three years of realistic, deterministic sales history held in memory (resets on restart / serverless cold start).

## Use Neon (persistent)

1. Create a project at <https://neon.tech> and copy the connection string.
2. Set `DATABASE_URL` (locally in `.env.local`, on Vercel under *Project → Settings → Environment Variables*).
3. Start the app. Tables are created and seeded automatically on first request.

## Deploy to Vercel

Import the repo at <https://vercel.com/new> (framework is auto-detected), add `DATABASE_URL`, deploy.

## What is simulated in this sample

- **Clover** – the terminal prompt on the POS is a timed animation. Production uses Clover's REST / Pay Display API and only deducts stock after Clover reports `approved`.
- **Receipt reading** – `scanReceipt` in `app/actions.ts` returns canned values. Production sends the file to a vision model with a JSON schema.
- **Auth** – none. Production adds staff login (e.g. Auth.js) and roles.
