// Called by the checkout page for online payments. Creates a DOKU Checkout page
// and returns its address. Runs on the server because it needs the secret key.
const { quote, parseOrder, newOrderId, saveOrder } = require('./_lib');
const { isConfigured, notificationPath, callDoku } = require('./_doku');

const PAY_WITHIN_MINUTES = 24 * 60;

// DOKU wants 62812..., people type 0812..., 812... or +62 812...
function dokuPhone(raw) {
  const digits = raw.replace(/\D/g, '');
  return ('62' + digits.replace(/^(62|0)/, '')).slice(0, 16);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const SITE_URL = (process.env.SITE_URL || '').replace(/\/+$/, '');
  if (!isConfigured() || !SITE_URL) {
    console.error('CONFIG ERROR: set DOKU_CLIENT_ID, DOKU_SECRET_KEY and SITE_URL in Vercel.');
    return res.status(500).json({ error: 'PAYMENT_NOT_CONFIGURED' });
  }

  let parsed;
  try { parsed = parseOrder(req.body); } catch { parsed = { error: 'Invalid request' }; }
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  try {
    const { boxes, customer, source } = parsed;
    const { unit, shipping, amount } = quote(boxes);
    const externalId = newOrderId();
    const back = `${SITE_URL}/order-success.html?order=${externalId}`;

    const items = [{ id: 'viterglow30', name: 'Viterglow 30 kapsul', quantity: boxes, price: unit }];
    if (shipping) items.push({ id: 'ongkir', name: 'Ongkos kirim', quantity: 1, price: shipping });

    const { ok, status, data } = await callDoku('POST', '/checkout/v1/payment', {
      order: {
        amount,
        invoice_number: externalId,
        currency: 'IDR',
        language: 'ID',
        // DOKU also sends people here when they have NOT paid, so that page
        // checks the payment before saying anything.
        callback_url: back,
        callback_url_result: back,
        auto_redirect: true,
        line_items: items
      },
      payment: { payment_due_date: PAY_WITHIN_MINUTES },
      customer: {
        name: customer.name.replace(/[^\p{L} ]/gu, ' ').replace(/ +/g, ' ').trim().slice(0, 255) || 'Pelanggan',
        phone: dokuPhone(customer.phone),
        email: customer.email.slice(0, 128),
        address: customer.address.slice(0, 400),
        postcode: customer.zip,
        state: customer.province,
        city: customer.city,
        country: 'ID'
      },
      additional_info: { override_notification_url: SITE_URL + notificationPath() }
    });

    const url = data?.response?.payment?.url;
    if (!ok || !url) {
      console.error('DOKU refused the payment request:', status, JSON.stringify(data));
      return res.status(502).json({ error: 'Payment provider error' });
    }

    // Keep the delivery address: DOKU's "paid" notification does not include it.
    // A failure here must not block payment - the DOKU dashboard has the details too.
    try {
      await saveOrder({ externalId, status: 'PENDING', method: 'DOKU', boxes, amount, ...customer, source,
                        createdAt: new Date().toISOString() });
    } catch (err) {
      console.error('PENDING ORDER NOT SAVED:', externalId, err.message);
    }

    return res.status(200).json({ invoice_url: url, external_id: externalId, amount });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Unexpected server error' });
  }
};
