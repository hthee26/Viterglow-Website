// api/create-invoice.js
//
// Called by the checkout page when the customer clicks "Place order".
// It talks to Xendit's server-side API using your SECRET key, which is why
// this has to run on a server instead of in the browser — a secret key in
// front-end JS would be visible to anyone who opens dev tools.
//
// Deploy target: Vercel serverless function (Node.js runtime).

const XENDIT_SECRET_KEY = process.env.XENDIT_SECRET_KEY;
const SITE_URL = process.env.SITE_URL || 'http://localhost:3000';

const { quote, parseOrder, newOrderId, saveOrder } = require('./_lib');

module.exports = async (req, res) => {
  // Basic CORS + method guard
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  if (!XENDIT_SECRET_KEY) {
    console.error('CONFIG ERROR: XENDIT_SECRET_KEY is not set in environment variables.');
    return res.status(500).json({ error: 'PAYMENT_NOT_CONFIGURED' });
  }

  // Catch the .env.example placeholder being deployed by mistake - without this
  // the customer gets a confusing failure at the last step of checkout.
  if (XENDIT_SECRET_KEY.includes('xxxxx') || XENDIT_SECRET_KEY.includes('paste')) {
    console.error('CONFIG ERROR: XENDIT_SECRET_KEY is still the placeholder from .env.example. ' +
                  'Set your real key in Vercel -> Settings -> Environment Variables.');
    return res.status(500).json({ error: 'PAYMENT_NOT_CONFIGURED' });
  }

  try {
    // validated and priced on the server; never trust numbers from the client
    const parsed = parseOrder(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const { boxes, customer } = parsed;
    const { unit, shipping, amount } = quote(boxes);
    const externalId = newOrderId();

    const invoiceRes = await fetch('https://api.xendit.co/v2/invoices', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Xendit auth: HTTP Basic, secret key as username, blank password
        Authorization: 'Basic ' + Buffer.from(XENDIT_SECRET_KEY + ':').toString('base64')
      },
      body: JSON.stringify({
        external_id: externalId,
        amount,
        currency: 'IDR',
        payer_email: customer.email,
        description: `Viterglow — ${boxes} box${boxes > 1 ? 'es' : ''} (${boxes * 30} capsules)`,
        customer: {
          given_names: customer.name,
          email: customer.email,
          mobile_number: customer.phone,
          addresses: [{ city: customer.city, country: 'Indonesia', postal_code: customer.zip, street_line1: customer.address }]
        },
        success_redirect_url: `${SITE_URL}/order-success.html?order=${externalId}`,
        failure_redirect_url: `${SITE_URL}/order-failed.html?order=${externalId}`,
        items: [{ name: 'Viterglow (30 capsules)', quantity: boxes, price: unit, category: 'Health supplement' }],
        // itemise shipping, so the invoice lines add up to the total charged
        ...(shipping ? { fees: [{ type: 'Shipping', value: shipping }] } : {})
      })
    });

    const invoice = await invoiceRes.json();

    if (!invoiceRes.ok) {
      console.error('Xendit error:', invoice);
      return res.status(502).json({ error: 'Payment provider error', detail: invoice });
    }

    // Keep the delivery address: Xendit's "paid" notification does not include it.
    // A failure here must not block payment - Xendit's dashboard also has the details.
    try {
      await saveOrder({ externalId, status: 'PENDING', method: 'XENDIT', boxes, amount, ...customer,
                        createdAt: new Date().toISOString() });
    } catch (err) {
      console.error('PENDING ORDER NOT SAVED:', externalId, err.message);
    }

    return res.status(200).json({ invoice_url: invoice.invoice_url, external_id: externalId, amount });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Unexpected server error' });
  }
};
