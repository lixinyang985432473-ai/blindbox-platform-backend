const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  phone: {
    type: String,
    required: true,
    unique: true,
    index: true,
    match: /^(\+92|0)?3\d{2}-?\d{7}$/
  },
  name: { type: String, default: '' },
  avatar: { type: String, default: '' },
  role: {
    type: String,
    enum: ['user', 'merchant', 'admin'],
    default: 'user'
  },
  balance: { type: Number, default: 0 },
  points: { type: Number, default: 0 },
  inviteCode: {
    type: String,
    unique: true,
    uppercase: true
  },
  invitedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  invitees: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  isActive: { type: Boolean, default: true },
  isVerified: { type: Boolean, default: false },
  dailySpent: { type: Number, default: 0 },
  dailySpentDate: { type: Date },
  lastLogin: { type: Date },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

userSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  if (!this.inviteCode) {
    this.inviteCode = 'INV' + Math.random().toString(36).substring(2, 8).toUpperCase();
  }
  next();
});

userSchema.methods.canSpend = function(amount) {
  const today = new Date().toDateString();
  if (this.dailySpentDate?.toDateString() !== today) {
    this.dailySpent = 0;
    this.dailySpentDate = new Date();
  }
  return (this.dailySpent + amount) <= 50000;
};

module.exports = mongoose.model('User', userSchema);
