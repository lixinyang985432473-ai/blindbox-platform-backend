const mongoose = require('mongoose');

const drawSchema = new mongoose.Schema({
  blindBox: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'BlindBox',
    required: true,
    index: true
  },
  drawNumber: { type: Number, required: true },
  scheduledAt: { type: Date, required: true },
  startedAt: { type: Date },
  completedAt: { type: Date },
  status: {
    type: String,
    enum: ['scheduled', 'in_progress', 'completed', 'cancelled'],
    default: 'scheduled'
  },
  participants: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ticket'
  }],
  totalParticipants: { type: Number, default: 0 },
  winners: [{
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket' },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    prize: {
      name: { type: String },
      tier: { type: String },
      value: { type: Number },
      image: { type: String }
    }
  }],
  seedHash: { type: String },
  seed: { type: String },
  totalPool: { type: Number, default: 0 },
  totalPrizeValue: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

drawSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

module.exports = mongoose.model('Draw', drawSchema);
