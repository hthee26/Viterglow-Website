// Shared by the functions in this folder. The leading underscore tells Vercel
// not to expose this file as an endpoint.
const crypto = require('crypto');

// Prices live on the server so nobody can change the total in the browser.
const PRICE_PER_BOX = 300000; // Rp
const SHIP = 25000;
const FREE_SHIP_FROM = 550000; // two discounted boxes (Rp570.000) still qualify

// MUST stay identical to the DISCOUNTS object in public/index.html.
const DISCOUNTS = { 1: 0, 2: 0.05, 3: 0.10, 4: 0.15, 5: 0.18, 6: 0.20 };
const MAX_TIER = 6;

function unitPrice(qty) {
  const off = DISCOUNTS[Math.min(Math.max(qty, 1), MAX_TIER)] || 0;
  return Math.round((PRICE_PER_BOX * (1 - off)) / 1000) * 1000;
}

function quote(boxes) {
  const unit = unitPrice(boxes);
  const subtotal = boxes * unit;
  const shipping = subtotal >= FREE_SHIP_FROM ? 0 : SHIP;
  return { unit, subtotal, shipping, amount: subtotal + shipping };
}

// Returns { error } or { boxes, customer, source }. Source is the ad or site
// that brought the customer, for the order Sheet.
function parseOrder(rawBody) {
  const { qty, customer, source } = (typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody) || {};
  const boxes = Number.parseInt(qty, 10);
  if (!Number.isInteger(boxes) || boxes < 1 || boxes > 50) return { error: 'Invalid quantity' };
  if (!customer || !customer.name || !customer.email || !customer.phone || !customer.address) {
    return { error: 'Missing customer details' };
  }
  const clean = {};
  for (const k of ['name', 'phone', 'email', 'address', 'city', 'province', 'zip', 'note']) {
    clean[k] = String(customer[k] || '').trim().slice(0, 500);
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean.email)) return { error: 'Invalid email' };
  return { boxes, customer: clean, source: String(source || '').slice(0, 200) };
}

// Letters and digits only, under 30 characters: DOKU's strictest channels need both.
const newOrderId = () => 'VG' + Date.now() + String(crypto.randomInt(1000)).padStart(3, '0');

// Stops a typed value such as "=IMPORTXML(...)" running as a formula in the
// Sheet, and keeps "+62..." phone numbers as text.
const sheetSafe = v => (typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v);

// Saves to the Google Sheet (see ORDER_STORAGE.md). Throws if it was not saved.
// Returns the Sheet's answer, which includes the customer's email.
async function saveOrder(order) {
  const url = process.env.ORDER_WEBHOOK_URL;
  if (!url) throw new Error('ORDER_WEBHOOK_URL is not set');
  const safe = Object.fromEntries(Object.entries(order).map(([k, v]) => [k, sheetSafe(v)]));
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(safe),
    signal: AbortSignal.timeout(20000)
  });
  // Apps Script answers 200 with an HTML page when it fails, so check the body.
  const out = await res.json().catch(() => null);
  if (!res.ok || !out || out.ok !== true) throw new Error('Order log did not confirm the save');
  return out;
}

// Tells Meta about a confirmed payment. The browser sends the same event with
// the same ID from order-success.html, and Meta counts the pair once. Many bank
// transfer customers never return to that page, so this is the reliable copy.
async function sendMetaPurchase({ orderId, amount, email }) {
  const { META_PIXEL_ID, META_CAPI_TOKEN, SITE_URL } = process.env;
  if (!META_PIXEL_ID || !META_CAPI_TOKEN) return;
  const em = crypto.createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex');
  const res = await fetch(`https://graph.facebook.com/v23.0/${META_PIXEL_ID}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${META_CAPI_TOKEN}` },
    body: JSON.stringify({
      data: [{
        event_name: 'Purchase',
        event_time: Math.floor(Date.now() / 1000),
        event_id: orderId,
        action_source: 'website',
        event_source_url: SITE_URL,
        user_data: email ? { em: [em] } : {},
        custom_data: { currency: 'IDR', value: amount }
      }]
    })
  });
  if (!res.ok) throw new Error('Meta rejected the event: ' + res.status);
}

module.exports = { quote, parseOrder, newOrderId, saveOrder, sendMetaPurchase };
