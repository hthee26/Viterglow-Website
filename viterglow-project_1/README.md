# Viterglow — storefront + DOKU checkout

## What's in here

```
public/
  index.html          the storefront (what customers see)
  order-success.html  where DOKU sends customers back; checks the payment first
  kebijakan.html      shipping, payment and privacy information
  order-failed.html   spare page, not linked from checkout
  img/                product photos
api/
  create-invoice.js   creates a DOKU payment page when a customer checks out
  create-cod-order.js saves a cash-on-delivery order to your Sheet
  doku-notification.mjs  receives DOKU's "payment confirmed" notification
  order-status.js     tells order-success.html whether an order is paid
  _doku.js            DOKU signing and API calls
  _lib.js             shared prices, validation, order saving, Meta events
.env.example           template for the secret keys (see below)
```

No build step, no framework, no dependencies to install. This deploys to Vercel as-is.

## Why a backend at all?

The DOKU **secret key** creates payment pages and proves that payment messages
are real. It can never sit in `index.html`, where anyone could read it, so the
files in `/api` use it on a server instead.

## Setup, in order

### 1. Get the DOKU sandbox keys
Copy the **Client ID** and **Secret Key** from the DOKU sandbox dashboard. Sandbox
payments move no real money. Production has its own Client ID and Secret Key.

**Viterglow should have its own DOKU account or brand, separate from VYRX.**
Otherwise customers may see the wrong shop name when paying, and sales are mixed
in one report. If it must share one, DOKU only redirects notifications to another
site when the **path** is identical. Set `DOKU_NOTIFICATION_PATH` to the path of
VYRX's Notification URL, and add a rewrite from that path to
`/api/doku-notification` in `vercel.json`.

### 2. Deploy to Vercel
1. Create a free account at vercel.com (sign in with GitHub is easiest)
2. Push this folder to a new GitHub repository
3. In Vercel: **Add New → Project → Import** your repository
4. Vercel will detect the `/api` folder automatically — no configuration needed
5. Before your first deploy, add the environment variables (next step)

### 3. Add environment variables in Vercel
Project → Settings → Environment Variables. Add each one from `.env.example`:

| Key | Value |
|---|---|
| `DOKU_CLIENT_ID` | from step 1 |
| `DOKU_SECRET_KEY` | from step 1 |
| `DOKU_ENV` | `sandbox` for testing, `production` when live |
| `SITE_URL` | your Vercel URL for now, e.g. `https://viterglow.vercel.app` |
| `ORDER_WEBHOOK_URL` | required for cash on delivery — see ORDER_STORAGE.md |
| `META_PIXEL_ID` | optional — Viterglow's own pixel ID (also set it in `index.html` and `order-success.html`) |
| `META_CAPI_TOKEN` | optional — Conversions API token from Events Manager |

Redeploy after adding these (Vercel will prompt you, or push any small change).

### 4. Tell DOKU where to send payment confirmations
In the DOKU dashboard, open **Settings → Payment Settings** and set the
Notification URL of **every** payment channel you use (each bank, QRIS, each
e-wallet, cards) to `https://your-site/api/doku-notification`.

This message is the proof of payment. If your site cannot be reached, DOKU tries
three more times over 12 hours; you can also resend it from the dashboard under
**Integration → HTTP Notification**.

### 5. Test it end to end
1. Order on your deployed site and choose "Bayar online"
2. Pay with DOKU's simulator: https://sandbox.doku.com/integration/simulator/
3. The site should change from "Mengecek pembayaran" to "Pembayaran diterima"
4. The row in your Sheet should change to `TEST - DO NOT SHIP`
5. Start another order, leave without paying, and check that it does **not** say paid

### 6. Go live
1. Set the production `DOKU_CLIENT_ID` and `DOKU_SECRET_KEY`, and `DOKU_ENV=production`
2. Set the Notification URLs again in the production dashboard
3. Set `SITE_URL` to your real domain, then redeploy
4. Place one small real order and confirm the Sheet row says `PAID`

## Connecting your domain
Also update `SITE_URL` in Vercel and the three `viterglow-website.vercel.app`
addresses near the top of `public/index.html`.

Once you've bought a domain: Vercel project → **Settings → Domains** →
add your domain → Vercel shows you exactly which DNS record to add at your
registrar (usually one A record or CNAME). Takes a few minutes to a few
hours to propagate.

## Before you go live

1. **Set CONTACT in public/index.html** — the `CONTACT` object at the top of the script
   block. Fill in `whatsapp` (country code, digits only, e.g. `6281234567890`).
   Until you do, all contact links stay hidden rather than showing dead links.
2. **Set the real DOKU keys in Vercel.** With the placeholders, checkout says online
   payment is not active yet.
3. **Reviews:** the fabricated testimonials have been removed and replaced with a
   verifiable-credentials section. Add real reviews only once you have real customers.

## Order records
Set up `ORDER_STORAGE.md` before launch. Until `ORDER_WEBHOOK_URL` is set, cash on
delivery is refused with a clear message, and paid orders appear only in Vercel's logs.
