# Emir — store manager

Point of sale, inventory, customers, expenses and reports for a tile store. Next.js on Vercel, data in Neon Postgres.

## Run locally

```bash
npm install
npm run dev
```

Without `DATABASE_URL`, local development uses sample data held in memory. In production the app refuses to start without a database, so sales can't be lost.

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

## Staff & access (admins and cashiers)

The login above is the **owner**: the master admin account, set in the server settings. It can't be turned off or
deleted from the app, so the store can never be locked out. Everyone else gets their own account under
**Staff & access**, as an **Admin** (sees everything) or a **Cashier** (sales only).

- A cashier sees only: their own home page (today's sales), **New sale**, **My sales** (only sales they rang up) and those invoices.
- Every other page, download and action is admin only. This is checked on the server (`proxy.ts`, `lib/access.ts`, and again in each page, action and route), so typing an admin address just sends a cashier home.
- Every request from a staff account is checked against the database: turning it off, changing its role or password, or **Sign out everywhere** ends its sessions at once.
- Nobody can turn off, demote or delete their own account. Creating or deleting an admin, giving or removing admin rights, and changing an admin's password all need the acting person's own password.
- Admin passwords need 10+ characters with letters and numbers; cashier passwords 8+. Passwords can't contain the user ID. Deleting an account needs its user ID typed to confirm.
- Each sale records who made it; the invoice shows "Served by". Every sign-in and staff change is in the activity log.

## Settings and activity log

**Settings** is split into sections: business profile, taxes & region, invoices & receipts (plus **Invoice colours**),
checkout rules (cash rounding to 5¢; cashier discount limit and free items, enforced on the server),
categories (rename or merge), inventory & supplier defaults (low-stock alert, supplier currency and exchange rate),
staff & security (auto sign-out time), the activity log, and CSV downloads.

The **activity log** (Settings → Activity log) records every sale, product, stock, supplier-invoice, expense, customer,
document, staff and settings change, and every sign-in (including failed ones), with who, when and the IP address.
It cannot be edited from the app. Download it as CSV from the same page.

## Use Neon (persistent)

1. Create a project at <https://neon.tech> and copy the connection string.
2. Set `DATABASE_URL` (locally in `.env.local`, on Vercel under *Project → Settings → Environment Variables*).
3. Start the app. Tables are created automatically on first request.

## Deploy to Vercel

Import the repo at <https://vercel.com/new> (framework is auto-detected), add `DATABASE_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` and `AUTH_SECRET`, deploy.

## Going live

1. Open **Settings**: enter the business details, province (sets tax and time zone) and GST/HST number.
2. If the database was set up with sample data, clear it there (this locks itself afterwards).
3. Add products, then make a test sale.

## Clover card machine

Uses Clover's REST Pay Display API through the cloud (Clover Flex or Mini, in Canada). Until it is set up, card payments are taken by hand and recorded as Card.

1. Make a developer account and a **private** app (REST, Web) at Clover. Site URL: `https://YOUR-SITE`; alternate launch path: `/api/clover/connect`. Permissions: read merchant, read and write payments. Start in the sandbox; the production app needs Clover's approval.
2. Add `CLOVER_ENV`, `CLOVER_APP_ID`, `CLOVER_APP_SECRET` and `CLOVER_MERCHANT_ID` (see `.env.example`) in Vercel, for Production only, and redeploy.
3. Install the app on the merchant account, and install and open **Cloud Pay Display** on the machine.
4. In TileTrack: Settings → Connect Clover, then enter the machine's serial number.

Payments whose outcome is unclear (lost connection, timeout) show at the top of New sale until they are checked. Refunds are made on the machine.
