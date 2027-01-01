// Records a cash-on-delivery order. The customer only sees "order received"
// after the order has been saved somewhere you can read it.
const { quote, parseOrder, newOrderId, saveOrder } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  let parsed;
  try { parsed = parseOrder(req.body); } catch { parsed = { error: 'Invalid request' }; }
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  const { boxes, customer, source } = parsed;
  const { amount } = quote(boxes);
  const externalId = newOrderId();
  try {
    await saveOrder({ externalId, status: 'COD - NEW', method: 'COD', boxes, amount, ...customer, source,
                      createdAt: new Date().toISOString() });
  } catch (err) {
    console.error('COD ORDER NOT SAVED:', externalId, err.message);
    return res.status(503).json({ error: 'ORDER_NOT_SAVED' });
  }
  return res.status(200).json({ external_id: externalId, amount });
};
