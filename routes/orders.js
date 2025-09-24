import express from 'express';
import Order from '../models/Order.js';

const router = express.Router();

// GET /api/orders - List orders with search and pagination
router.get('/', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const status = req.query.status;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 20);
    const skip = (page - 1) * limit;

    let filter = {};
    if (q) {
      filter.$or = [
        { 'customer.fullName': { $regex: q, $options: 'i' } },
        { invId: { $regex: q, $options: 'i' } }
      ];
    }
    if (status) filter.status = status;

    const [items, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Order.countDocuments(filter)
    ]);
console.log(items)
    res.json({ ok: true, items, total, page, limit });
  } catch (err) {
    console.error('Error fetching orders:', err);
    res.status(500).json({ ok: false, error: 'server error' });
  }
});

// PUT /api/orders/:invId/status - Update order status
router.put('/:invId/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!['created', 'paid', 'failed', 'shipped'].includes(status)) {
      return res.status(400).json({ ok: false, error: 'invalid status' });
    }
    const updated = await Order.findOneAndUpdate(
      { invId: req.params.invId },
      { status, ...(status === 'paid' ? { paidAt: new Date() } : {}) },
      { new: true }
    ).lean();
    if (!updated) return res.status(404).json({ ok: false, error: 'not found' });
    res.json({ ok: true, order: updated });
  } catch (err) {
    console.error('Error updating order status:', err);
    res.status(500).json({ ok: false, error: 'server error' });
  }
});

export default router;