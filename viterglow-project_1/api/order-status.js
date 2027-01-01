// Lets order-success.html ask whether an order has really been paid.
// Answers yes or no only, never customer details.
const { isLive, isConfigured, callDoku } = require('./_doku');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const id = String((req.query && req.query.order) || '');
  if (!/^VG\d{13,20}$/.test(id)) return res.status(400).json({ error: 'Invalid order' });
  if (!isConfigured()) return res.status(500).json({ error: 'PAYMENT_NOT_CONFIGURED' });
  try {
    const { data } = await callDoku('GET', '/orders/v1/status/' + id);
    // DOKU answers "not found" until the customer picks a payment method.
    return res.status(200).json({ paid: data?.transaction?.status === 'SUCCESS', test: !isLive() });
  } catch (err) {
    console.error('Order status check failed:', err.message);
    return res.status(502).json({ error: 'Status unavailable' });
  }
};
