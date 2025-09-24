import express from 'express';
import bodyParser from 'body-parser';
import cors from 'cors';
import crypto from 'crypto';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import productsRouter from './routes/products.js';
import Order from './models/Order.js'; // Import the Order model
import orderRouter from './routes/orders.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(express.json());
app.use('/api/products', productsRouter);
app.use('/api/orders', orderRouter);
const PORT = process.env.PORT || 8888;
const MERCHANT = process.env.MERCHANT_LOGIN;
const PASSWORD1 = process.env.PASSWORD1;
const PASSWORD2 = process.env.PASSWORD2;
const BACKEND_BASE = process.env.BACKEND_BASE;
const FRONT_BASE = process.env.BASE_URL;
const ROBOKASSA_URL = process.env.ROBOKASSA_URL || 'https://auth.robokassa.ru/Merchant/Index.aspx';
const IS_TEST = String(process.env.IS_TEST || '1');

console.log('Environment loaded:', {
  MERCHANT,
  PASSWORD1: PASSWORD1 ? '[hidden]' : undefined,
  PASSWORD2: PASSWORD2 ? '[hidden]' : undefined,
  IS_TEST,
  BACKEND_BASE,
  FRONT_BASE
});

if (!MERCHANT || !PASSWORD1 || !PASSWORD2) {
  console.error('ERROR: Не заданы MERCHANT_LOGIN / PASSWORD1 / PASSWORD2 в .env');
  process.exit(1);
}

function md5Upper(s) {
  return crypto.createHash('md5').update(s).digest('hex').toUpperCase();
}

function formatAmount(n) {
  return Number(n).toFixed(2);
}

app.post('/api/robokassa/create-order', async (req, res) => {
  try {
    console.log('Create order request received:', req.body);
    const {
      productId = 'sku_1',
      productName = 'Товары из корзины',
      cart = [],
      orderData = {}
    } = req.body || {};

    // Calculate total from cart
    let outSum = 0;
    if (Array.isArray(cart) && cart.length > 0) {
      outSum = cart.reduce((s, it) => {
        const price = Number(it.price || 0);
        const qty = Number(it.quantity || 0);
        return s + price * qty;
      }, 0);
    } else {
      outSum = Number(req.body.amount || 0) || 0;
    }

    const invId = String(Date.now()); // Consider using uuid for better uniqueness
    const outSumStr = formatAmount(outSum);

    // Generate signature
    const signStr = `${MERCHANT}:${outSumStr}:${invId}:${PASSWORD1}`;
    const signature = md5Upper(signStr);

    const successUrl = `${FRONT_BASE}/success?InvId=${invId}&productName=${encodeURIComponent(productName)}&amount=${outSumStr}`;
    const failUrl = `${FRONT_BASE}/fail?InvId=${invId}`;

    const params = new URLSearchParams({
      MerchantLogin: MERCHANT,
      OutSum: outSumStr,
      InvId: invId,
      Description: `Оплата заказа ${invId} — ${productName}`,
      SignatureValue: signature,
      IsTest: IS_TEST,
      Culture: 'ru',
      SuccessURL: successUrl,
      FailURL: failUrl
    });

    const paymentUrl = `${ROBOKASSA_URL}?${params.toString()}`;

    // Save order to MongoDB
    const newOrder = new Order({
      invId,
      customer: {
        fullName: orderData.fullName || '',
        phone: orderData.phone || '',
        address: orderData.address || '',
        deliveryService: orderData.deliveryService || 'sdek', // Default to 'sdek'
        comment: orderData.comment || ''
      },
      cart: cart.length > 0 ? cart : [{ productId, name: productName, price: outSum, quantity: 1 }],
      total: outSum,
      status: 'created'
    });
    await newOrder.save();

    return res.json({ ok: true, paymentUrl, invId });
  } catch (err) {
    console.error('Error in create-order:', err);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

app.post('/api/robokassa/result', async (req, res) => {
  try {
    const OutSum = String(req.body?.OutSum || '');
    const InvId = String(req.body?.InvId || '');
    const SignatureValue = String(req.body?.SignatureValue || '');

    if (!OutSum || !InvId || !SignatureValue) {
      console.warn('Bad result payload:', req.body);
      return res.status(400).send('bad request');
    }

    const localSign = md5Upper(`${OutSum}:${InvId}:${PASSWORD2}`);
    if (localSign !== SignatureValue.toUpperCase()) {
      console.warn('Signature mismatch on result', { localSign, SignatureValue });
      return res.status(400).send('bad sign');
    }

    // Update order status in MongoDB
    const order = await Order.findOne({ invId: InvId });
    if (!order) {
      console.warn(`Order not found: ${InvId}`);
      // Optionally create a placeholder (less common, but matches your original logic)
      await Order.create({
        invId: InvId,
        customer: { fullName: '', phone: '', address: '', deliveryService: 'sdek', comment: '' },
        cart: [],
        total: Number(OutSum),
        status: 'paid',
        paidAt: new Date()
      });
    } else if (order.status !== 'paid') {
      order.status = 'paid';
      order.paidAt = new Date();
      await order.save();
      console.log(`Order ${InvId} marked as paid, sum=${OutSum}`);
    } else {
      console.log(`Order ${InvId} already paid`);
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).send(`OK${InvId}`);
  } catch (err) {
    console.error('Error processing result:', err);
    return res.status(500).send('server error');
  }
});

app.get('/api/robokassa/order/:id', async (req, res) => {
  try {
    const id = String(req.params.id);
    const order = await Order.findOne({ invId: id }).lean();
    if (!order) return res.status(404).json({ ok: false, error: 'not found' });
    return res.json({ ok: true, order });
  } catch (err) {
    console.error('Error fetching order:', err);
    return res.status(500).json({ ok: false, error: 'server error' });
  }
});

const start = async () => {
  try {
    await mongoose.connect(
      'mongodb://svbshop_db_user:infolearn88@ac-s08lfk3-shard-00-00.nornjhk.mongodb.net:27017,ac-s08lfk3-shard-00-01.nornjhk.mongodb.net:27017,ac-s08lfk3-shard-00-02.nornjhk.mongodb.net:27017/?ssl=true&replicaSet=atlas-3kf09w-shard-0&authSource=admin&retryWrites=true&w=majority&appName=Cluster0',
      {}
    );
    console.log('Connected to MongoDB');
    app.listen(PORT, () => {
      console.log(`Robokassa express backend listening on ${PORT}`);
      console.log(`ResultURL (set in Robokassa): ${BACKEND_BASE || 'https://твoй-backend.cloudpub.ru'}/api/robokassa/result`);
    });
  } catch (e) {
    console.error('MongoDB connection error:', e.message);
    process.exit(1);
  }
};

start();