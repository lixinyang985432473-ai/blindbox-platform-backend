const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  type: {
    type: String,
    enum: ['deposit', 'withdrawal', 'purchase', 'winning', 'commission', 'refund', 'invite_bonus'],
    required: true
  },
  amount: { type: Number, required: true },
  currency: { type: String, default: 'PKR' },
  status: {
    type: String,
    enum: ['pending', 'completed', 'failed', 'cancelled'],
    default: 'pending'
  },
  paymentMethod: {
    type: String,
    enum: ['jazzcash', 'easypaisa', 'bank_transfer', 'wallet'],
    default: 'wallet'
  },
  paymentDetails: { type: mongoose.Schema.Types.Mixed },
  reference: { type: String, unique: true },
  blindBox: { type: mongoose.Schema.Types.ObjectId, ref: 'BlindBox' },
  ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket' },
  merchant: { type: mongoose.Schema.Types.ObjectId, ref: 'Merchant' },
  description: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

transactionSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  if (!this.reference) {
    const ts = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    this.reference = `TXN-${this.type.substring(0, 3).toUpperCase()}-${ts}-${rand}`;
  }
  next();
});

module.exports = mongoose.model('Transaction', transactionSchema);
