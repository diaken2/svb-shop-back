// models/Product.js
import mongoose from 'mongoose';

const productSchema = new mongoose.Schema({
  id: { type: String, unique: true, index: true },
  name: { type: String, required: true },
  price: { type: Number, required: true },
  oldPrice: { type: Number }, // Добавляем опциональное поле для старой цены
  image: { type: String, default: "" },
  additionalImages: { type: [String], default: [] },
  specs: { type: [String], default: [] },
  type: { type: String, default: 'regular' },
  description: { type: String, default: '' },
  shortDesc: { type: String, default: '' },
  meta: {
    title: { type: String, default: '' },
    description: { type: String, default: '' },
    keywords: { type: [String], default: [] },
    ogImage: { type: String, default: '' }
  }
}, { timestamps: true });

const Product = mongoose.models.Product || mongoose.model('Product', productSchema);
export default Product;