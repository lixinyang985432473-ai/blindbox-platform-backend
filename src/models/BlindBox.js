const mongoose = require('mongoose');

const blindBoxSchema = new mongoose.Schema({
  merchant: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Merchant',
    required: true
  },
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  coverImage: { type: String, default: '' },
  images: [{ type: String }],
  category: {
    type: String,
    enum: ['electronics', 'fashion', 'food', 'gaming', 'beauty', 'lifestyle', 'other'],
    default: 'other'
  },
  price: { type: Number, required: true, min: 100 },
  maxParticipants: { type: Number, default: 1000 },
  currentParticipants: { type: Number, default: 0 },
  minInvite: { type: Number, default: 0 },
  maxInvite: { type: Number, default: 10 },
  prizes: [{
    name: { type: String, required: true },
    description: { type: String, default: '' },
    image: { type: String, default: '' },
    value: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
    remaining: { type: Number, required: true, min: 0 },
    probability: { type: Number, required: true, min: 0, max: 1 },
    tier: {
      type: String,
      enum: ['grand', 'first', 'second', 'third', 'consolation'],
      required: true
    }
  }],
  consolationPrize: {
    name: { type: String, default: 'Mystery Box' },
    description: { type: String, default: 'A beautiful mystery box for all participants' },
    image: { type: String, default: '' },
    value: { type: Number, default: 200 }
  },
  drawSchedule: {
    frequency: {
      type: String,
      enum: ['daily', 'weekly', 'custom'],
      default: 'daily'
    },
    times: [{
      type: String,
      match: /^([01]\d|2[0-3]):([0-5]\d)$/
    }],
    nextDrawAt: { type: Date }
  },
  status: {
    type: String,
    enum: ['draft', 'active', 'drawing', 'completed', 'cancelled'],
    default: 'draft'
  },
  drawCount: { type: Number, default: 0 },
  totalRevenue: { type: Number, default: 0 },
  isFeatured: { type: Boolean, default: false },
  startTime: { type: Date },
  endTime: { type: Date },
  tags: [{ type: String }],
  viewCount: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

blindBoxSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

blindBoxSchema.methods.getNextDrawTime = function() {
  if (!this.drawSchedule.times.length) return null;
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  for (const time of this.drawSchedule.times.sort()) {
    const drawTime = new Date(`${todayStr}T${time}:00+05:00`);
    if (drawTime > now) return drawTime;
  }
  // Next day first draw
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];
  return new Date(`${tomorrowStr}T${this.drawSchedule.times.sort()[0]}:00+05:00`);
};

module.exports = mongoose.model('BlindBox', blindBoxSchema);
