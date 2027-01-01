// api/xendit-webhook.js
//
// Xendit calls THIS endpoint (not your browser) the moment a customer
// actually pays. You'll paste this function's URL into your Xendit
// dashboard under Settings -> Webhooks -> Invoice Paid.
//
// Confirmed payments are marked PAID in your order Sheet (ORDER_STORAGE.md)
// and reported to Meta as a Purchase when the META_* variables are set.

const { saveOrder, sendMetaPurchase } = require('./_lib');

const XENDIT_CALLBACK_TOKEN = process.env.XENDIT_CALLBACK_TOKEN;

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();

  // Xendit signs callbacks with a token you set in their dashboard.
  // Reject anything that doesn't match it — otherwise anyone could POST
  // a fake "paid" event at this URL.
  const incomingToken = req.headers['x-callback-token'];
  if (!XENDIT_CALLBACK_TOKEN || incomingToken !== XENDIT_CALLBACK_TOKEN) {
    return res.status(401).json({ error: 'Invalid callback token' });
  }

  try {
    const event = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;

    if (event.status === 'PAID' || event.status === 'SETTLED') {
      const order = {
        externalId: event.external_id,
        amount: event.amount,
        payerEmail: event.payer_email,
        paidAt: event.paid_at || new Date().toISOString(),
        method: event.payment_method || event.payment_channel || 'unknown'
      };

      console.log('PAID:', order);

      if (process.env.ORDER_WEBHOOK_URL) {
        // If this throws we answer 500 and Xendit retries, so the payment isn't lost.
        await saveOrder({ ...order, status: 'PAID' });
      } else {
        console.error('ORDER_WEBHOOK_URL is not set - this paid order is only in these logs.');
      }

      try {
        await sendMetaPurchase({ orderId: order.externalId, amount: order.amount, email: order.payerEmail });
      } catch (err) {
        console.error('Meta Purchase event failed:', err.message); // never fail a real payment over ads
      }
    } else {
      console.log('Webhook received, status:', event.status, event.external_id);
    }

    // Xendit just needs a 200 to know you received it
    return res.status(200).json({ received: true });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Webhook handling failed' });
  }
};
