# RoutePay: foundation build

Static UPI QR payment collection platform. One React site with an Admin panel and a Merchant panel, and a Node API that turns bank alert emails (and forwarded SMS) into transactions.

Unzip so you end up with `RoutePay/fintech-backend` and `RoutePay/fintech-frontend` (merge into your existing folders).

## What you need

Node.js 20+, Docker Desktop (for PostgreSQL and Redis), Git.

## Run it

**Backend** (in `fintech-backend`)

1. `docker compose up -d` starts PostgreSQL and Redis.
2. Copy `.env.example` to `.env`. Replace `JWT_ACCESS_SECRET` and `NOTIF_ENCRYPTION_KEY` (the file shows the command to generate each).
3. `npm install`
4. `npx prisma migrate dev --name init` creates the tables.
5. `npm run seed` creates the admin (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env`) and a demo merchant.
6. `npm run dev` starts the API on port 4000.
7. In a second terminal: `npm run dev:worker` starts the background worker (mailbox reading and notification processing).

**Frontend** (in `fintech-frontend`)

1. `npm install`
2. `npm run dev`, then open http://localhost:5173

## First-time setup inside the app (as admin)

1. **Payment sources**: add the bank account (last 4 digits only), then the UPI ID on it.
2. **Merchants**: create a merchant, then on Payment sources link the UPI ID to that merchant.
3. **QR codes**: open the merchant, upload the QR image, set the name, duration and maximum transactions.
4. **Parsers**: edit the sample parser using a real alert from your bank (use "Test parser"), then set it to Active.
5. **Mailbox**: see below.

## How payments arrive (no URL registered with the bank)

- Use a dedicated mailbox (for example a new Gmail). Set it as the alert email on the bank account.
- In `.env` set `IMAP_HOST`, `IMAP_USER`, `IMAP_PASS`. For Gmail, turn on IMAP and use an app password.
- The worker checks the mailbox every `EMAIL_POLL_SECONDS`, stores each message encrypted, parses it, finds the receiving UPI ID, checks for duplicates, attributes it to a merchant and records the transaction.
- SMS: set up automatic SMS forwarding on the phone that receives the bank SMS so each one is sent to that same mailbox, then add a parser for the forwarded format. The phone must stay on with internet.

## How matching behaves

- A payment is recorded only when the receiving UPI ID is known and linked to exactly one merchant (or, on shared UPI IDs, exactly one merchant has an allocation covering that time).
- Anything else stays in Notifications as Unmatched, Needs review or Parse failed. Nothing is guessed and nothing is assigned by hand.
- Duplicate alerts (for example SMS and email for the same payment) are linked to the existing transaction through the UPI reference.
- A bank alert never says which QR was scanned. A transaction shows a QR name only when that UPI ID has exactly one active QR.
- Failed transactions are recorded only when a parser has a failure rule and the message matches it.

## Not built yet (on purpose)

- QR allocation workflow (who requests a QR, when it is released). The database table exists. There are no endpoints or screens yet.
- Reconciliation against bank statements.
- Merchant API keys are off by default. Set `FEATURE_API_KEYS=true` to turn on the keys screen and the read-only `/api/v1/public/transactions` API.

## Before going live

- Change the seeded admin password and delete the demo merchant.
- Serve over HTTPS and set `COOKIE_SECURE=true` and `CORS_ORIGIN` to your site address.
- Keep `uploads/` and `.env` out of Git and out of any public folder.
- Run the API and worker as separate processes, with PostgreSQL backups and Redis persistence on.

## Verification status

The backend passes a TypeScript check, and the frontend passes a TypeScript check and a production build. I could not run the database migration, the worker, or the screens end-to-end in my environment, and the parser has not been tried against real bank alerts. Expect a round of fixes when you first run it.
