// DOKU calls this when a payment goes through. Written as a web-standard handler
// because the signature covers the exact text DOKU sent, before JSON parsing.
import lib from './_lib.js';
import doku from './_doku.js';

const reply = (status, body) => Response.json(body, { status });

export async function POST(request) {
  const raw = await request.text();
  if (!doku.isFromDoku(h => request.headers.get(h), raw)) return reply(401, { error: 'Invalid signature' });

  try {
    const event = JSON.parse(raw);
    const orderId = String(event.order?.invoice_number || '');
    const status = event.transaction?.status;

    // Other shops on the same DOKU account are not ours to record. Anything but
    // SUCCESS is skipped too: DOKU lets customers retry after a failed attempt.
    if (!/^VG\d+$/.test(orderId) || status !== 'SUCCESS') {
      console.log('DOKU notification skipped:', orderId, status);
      return reply(200, { received: true });
    }

    const live = doku.isLive();
    const amount = Number(event.order.amount);
    console.log(live ? 'PAID:' : 'TEST PAID:', orderId, amount);

    let saved = {};
    if (process.env.ORDER_WEBHOOK_URL) {
      // If this throws we answer 500 and DOKU sends the notification again.
      saved = await lib.saveOrder({
        externalId: orderId,
        status: live ? 'PAID' : 'TEST - DO NOT SHIP',
        method: event.channel?.id || 'DOKU',
        amount,
        paidAt: event.transaction.date || new Date().toISOString()
      });
    } else {
      console.error('ORDER_WEBHOOK_URL is not set - this paid order is only in these logs.');
    }

    if (live) {
      try {
        await lib.sendMetaPurchase({ orderId, amount, email: saved.email });
      } catch (err) {
        console.error('Meta Purchase event failed:', err.message); // never fail a real payment over ads
      }
    }
    return reply(200, { received: true });
  } catch (err) {
    console.error(err);
    return reply(500, { error: 'Notification handling failed' });
  }
}
