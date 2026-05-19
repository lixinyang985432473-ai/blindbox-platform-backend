const mongoose = require('mongoose');

const ticketSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  blindBox: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'BlindBox',
    required: true,
    index: true
  },
  merchant: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Merchant',
    required: true
  },
  ticketNumber: {
    type: String,
    unique: true,
    required: true
  },
  price: { type: Number, required: true },
  originalPrice: { type: Number, required: true },
  inviteCount: { type: Number, default: 0 },
  discountApplied: { type: Number, default: 0 },
  invitees: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  status: {
    type: String,
    enum: ['active', 'won', 'lost', 'refunded'],
    default: 'active'
  },
  prizeWon: {
    name: { type: String },
    description: { type: String },
    image: { type: String },
    value: { type: Number },
    tier: { type: String }
  },
  isShipped: { type: Boolean, default: false },
  shippingAddress: {
    name: { type: String },
    phone: { type: String },
    address: { type: String },
    city: { type: String },
    province: { type: String },
    postalCode: { type: String }
  },
  trackingNumber: { type: String },
  drawId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Draw'
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

ticketSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  if (!this.ticketNumber) {
    const ts = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    this.ticketNumber = `BB-${ts}-${rand}`;
  }
  next();
});

module.exports = mongoose.model('Ticket', ticketSchema);
