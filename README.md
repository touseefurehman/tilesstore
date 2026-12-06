# TileTrack — sample tile-store system (Next.js + Vercel + Neon)

A working sample of a custom POS / inventory / expense app for a tile store:

- **New Sale (POS)** – tap items sold → total is "sent to Clover" (simulated) → on approval: sale recorded, stock deducted, invoice generated.
- **Inventory & Forecast** – stock, min levels, cost / price / profit per unit, 1 / 3 / 6-month run-out forecast (recent trend + same-season last year), suggested reorder quantities.
- **Reports** – monthly / quarterly / yearly, best sellers, slow movers, highest profit, month-by-month comparison across years.
- **Expenses** – inventory purchases vs operating costs; receipt upload auto-fills the form (simulated; production = AI vision). Inventory purchases add to stock.
- **Invoices** – printable / save-as-PDF.
- **Manage Products** – add / edit / re-price products, adjust stock (add, remove, stock-take) with a logged reason, archive or delete. Expenses can be edited or deleted (deleting an inventory purchase takes its quantity back out of stock).
- **Login** – every page requires sign-in, with brute-force protection (see below).
- **/proposal** – client-facing "why this stack" page.

## Run locally

```bash
npm install
npm run dev
```

Without configuration the app runs in **demo mode**: three years of realistic, deterministic sales history held in memory (resets on restart / serverless cold start).

## Login

Every page (and every server action) requires a signed-in session. Set three environment variables
(in `.env.local` locally, and in *Vercel → Project → Settings → Environment Variables*):

```bash
npm run hash-password      # prompts for the password, prints ADMIN_PASSWORD_HASH and an AUTH_SECRET
```

| Variable | Value |
|---|---|
| `ADMIN_USERNAME` | the user ID to sign in with |
| `ADMIN_PASSWORD_HASH` | output of `npm run hash-password` (the plain password is never stored) |
| `AUTH_SECRET` | random string, 32+ characters. Changing it signs everyone out. |

If any of them is missing, nobody can sign in (the app fails closed).

**How guessing is stopped**

- Every attempt is counted *before* the password is checked, atomically, so parallel requests can't sneak extra guesses in.
- **Per IP:** 5 tries per 15 minutes, then locked 15 min → 30 min → 1 h → … up to 24 h.
- **Per account (from any IP):** 10 tries per 15 minutes, then locked 15 min → 30 min → 1 h (capped at 1 h, so an attacker can't lock the owner out for days).
- Password is hashed with scrypt (~0.3 s and 128 MB per guess), so a stolen hash is slow to crack too. Wrong user IDs take the same time as wrong passwords.
- With `DATABASE_URL` set, counters live in Neon (`login_attempts` table) and are shared by all Vercel instances. Without it they are in memory, which is fine locally but **not** on Vercel. Use Neon in production.
- Sessions are HMAC-signed, `HttpOnly`, `Secure`, `SameSite=Lax` cookies that expire after 12 hours.

## Use Neon (persistent)

1. Create a project at <https://neon.tech> and copy the connection string.
2. Set `DATABASE_URL` (locally in `.env.local`, on Vercel under *Project → Settings → Environment Variables*).
3. Start the app. Tables are created and seeded automatically on first request.

## Deploy to Vercel

Import the repo at <https://vercel.com/new> (framework is auto-detected), add `DATABASE_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` and `AUTH_SECRET`, deploy.

## What is simulated in this sample

- **Clover** – the terminal prompt on the POS is a timed animation. Production uses Clover's REST / Pay Display API and only deducts stock after Clover reports `approved`.
- **Receipt reading** – `scanReceipt` in `app/actions.ts` returns canned values. Production sends the file to a vision model with a JSON schema.
- **Auth** – a single owner account. Multiple staff accounts with roles would be the next step.
