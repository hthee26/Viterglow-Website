// DOKU Checkout: request signing and API calls.
// https://developers.doku.com/accept-payments/doku-checkout
const crypto = require('crypto');

// Test mode unless DOKU_ENV is exactly "production".
const isLive = () => process.env.DOKU_ENV === 'production';
const baseUrl = () => (isLive() ? 'https://api.doku.com' : 'https://api-sandbox.doku.com');

const isConfigured = () => {
  const { DOKU_CLIENT_ID, DOKU_SECRET_KEY } = process.env;
  return Boolean(DOKU_CLIENT_ID && DOKU_SECRET_KEY) &&
    !/paste|xxxx/i.test(DOKU_CLIENT_ID + DOKU_SECRET_KEY); // .env.example placeholders
};

// The path DOKU posts payment notifications to. It is part of the signature.
const notificationPath = () => process.env.DOKU_NOTIFICATION_PATH || '/api/doku-notification';

// `body` is the exact text sent or received; leave it out for GET requests.
function sign({ clientId, requestId, timestamp, target, body }) {
  let text = `Client-Id:${clientId}\nRequest-Id:${requestId}\nRequest-Timestamp:${timestamp}\nRequest-Target:${target}`;
  if (body) text += '\nDigest:' + crypto.createHash('sha256').update(body, 'utf8').digest('base64');
  return 'HMACSHA256=' + crypto.createHmac('sha256', process.env.DOKU_SECRET_KEY).update(text).digest('base64');
}

async function callDoku(method, target, payload) {
  const clientId = process.env.DOKU_CLIENT_ID;
  const requestId = crypto.randomUUID();
  const timestamp = new Date().toISOString().slice(0, 19) + 'Z';
  const body = payload && JSON.stringify(payload);
  const res = await fetch(baseUrl() + target, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'Client-Id': clientId,
      'Request-Id': requestId,
      'Request-Timestamp': timestamp,
      Signature: sign({ clientId, requestId, timestamp, target, body })
    },
    body,
    signal: AbortSignal.timeout(20000)
  });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
}

// True only if DOKU sent this exact body to our account.
function isFromDoku(getHeader, rawBody) {
  const clientId = getHeader('client-id');
  const given = Buffer.from(getHeader('signature') || '');
  if (!isConfigured() || clientId !== process.env.DOKU_CLIENT_ID) return false;
  const expected = Buffer.from(sign({
    clientId,
    requestId: getHeader('request-id'),
    timestamp: getHeader('request-timestamp'),
    target: notificationPath(),
    body: rawBody
  }));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

module.exports = { isLive, isConfigured, notificationPath, callDoku, isFromDoku, sign };
