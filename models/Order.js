const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  invId: { type: String, unique: true}, // ID от Robokassa
  customer: {
    fullName: { type: String},
    phone: { type: String},
    address: { type: String},
    comment: String,
    deliveryService: { type: String, enum: ['sdek', 'post']}
  },
  cart: [{
    productId: String,
    name: String,
    price: Number,
    quantity: Number
  }],
  total: { type: Number},
  status: { type: String, enum: ['created', 'paid', 'failed', 'shipped'], default: 'created' },
  createdAt: { type: Date, default: Date.now },
  paidAt: Date
});

module.exports = mongoose.model('Order', orderSchema);