const mongoose = require('mongoose');

const merchantSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  businessName: { type: String, required: true },
  businessType: {
    type: String,
    enum: ['electronics', 'fashion', 'food', 'gaming', 'realestate', 'other'],
    default: 'other'
  },
  description: { type: String, default: '' },
  logo: { type: String, default: '' },
  deposit: { type: Number, default: 0 },
  commissionRate: { type: Number, default: 0.10 },
  rating: { type: Number, default: 0, min: 0, max: 5 },
  totalSales: { type: Number, default: 0 },
  isVerified: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  bankAccount: {
    bankName: { type: String, default: '' },
    accountNumber: { type: String, default: '' },
    accountHolder: { type: String, default: '' }
  },
  contactPerson: { type: String, default: '' },
  contactPhone: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

merchantSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

module.exports = mongoose.model('Merchant', merchantSchema);
