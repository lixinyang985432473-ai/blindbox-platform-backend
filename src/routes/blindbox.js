const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const BlindBox = require('../models/BlindBox');
const Ticket = require('../models/Ticket');
const Merchant = require('../models/Merchant');
const { auth, merchantOnly } = require('../middleware/auth');
const PaymentService = require('../services/paymentService');
const NotificationService = require('../services/notificationService');

// ============ PUBLIC ROUTES ============

/**
 * GET /api/blindboxes - Browse all active blind boxes
 * Query: category, sort, page, limit, search
 */
router.get('/', async (req, res) => {
  try {
    const { category, sort = '-createdAt', page = 1, limit = 20, search } = req.query;
    const filter = { status: 'active' };

    if (category) filter.category = category;
    if (search) filter.title = { $regex: search, $options: 'i' };

    const blindboxes = await BlindBox.find(filter)
      .populate('merchant', 'businessName businessType')
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await BlindBox.countDocuments(filter);

    res.json({
      success: true,
      data: blindboxes,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch blind boxes', error: error.message });
  }
});

/**
 * GET /api/blindboxes/featured - Featured / trending blind boxes
 */
router.get('/featured', async (req, res) => {
  try {
    const featured = await BlindBox.find({ status: 'active', isFeatured: true })
      .populate('merchant', 'businessName')
      .sort('-totalParticipants')
      .limit(10);

    const trending = await BlindBox.find({ status: 'active' })
      .sort('-totalParticipants')
      .limit(10);

    res.json({ success: true, data: { featured, trending } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch featured', error: error.message });
  }
});

/**
 * GET /api/blindboxes/:id - Get blind box detail
 */
router.get('/:id', async (req, res) => {
  try {
    const blindbox = await BlindBox.findById(req.params.id)
      .populate('merchant', 'businessName businessType avatar');

    if (!blindbox) return res.status(404).json({ success: false, message: 'Blind box not found' });

    // Get recent draw results
    const Draw = require('../models/Draw');
    const recentDraws = await Draw.find({ blindBox: blindbox._id, status: 'completed' })
      .sort('-executedAt')
      .limit(5);

    res.json({ success: true, data: { blindbox, recentDraws } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch blind box', error: error.message });
  }
});

// ============ AUTHENTICATED USER ROUTES ============

/**
 * POST /api/blindboxes/:id/participate - User participates in a blind box draw
 * Body: { paymentMethod: 'jazzcash'|'easypaisa'|'balance', invitees: [] }
 */
router.post('/:id/participate', auth, async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const { id } = req.params;
    const { paymentMethod, invitees = [] } = req.body;
    const userId = req.user._id;

    const blindbox = await BlindBox.findById(id).session(session);
    if (!blindbox || blindbox.status !== 'active') {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'Blind box not available' });
    }

    // Check if within date range
    const now = new Date();
    if (now < blindbox.startDate || now > blindbox.endDate) {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'Blind box not in active period' });
    }

    // Check if user already has an active ticket for this blind box
    const existingTicket = await Ticket.findOne({ user: userId, blindBox: id, status: 'active' }).session(session);
    if (existingTicket) {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'You already have an active ticket for this blind box' });
    }

    // Calculate price with invite discount
    const User = require('../models/User');
    const user = await User.findById(userId).session(session);

    let discount = 0;
    if (invitees.length >= 10) discount = 1.0;       // 10人 = 免费
    else if (invitees.length >= 5) discount = 0.5;    // 5人 = 5折
    else if (invitees.length >= 3) discount = 0.3;    // 3人 = 7折

    const originalPrice = blindbox.price;
    const finalPrice = Math.round(originalPrice * (1 - discount));

    // Check daily spending limit
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const todaySpend = await Ticket.aggregate([
      { $match: { user: userId, createdAt: { $gte: todayStart }, status: { $ne: 'cancelled' } } },
      { $group: { _id: null, total: { $sum: '$finalPrice' } } }
    ]);

    const dailyTotal = (todaySpend[0]?.total || 0) + finalPrice;
    if (dailyTotal > user.dailySpendingLimit) {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'Daily spending limit exceeded' });
    }

    // Process payment
    let paymentResult;
    if (paymentMethod === 'balance') {
      if (user.balance < finalPrice) {
        await session.abortTransaction();
        return res.status(400).json({ success: false, message: 'Insufficient balance' });
      }
      user.balance -= finalPrice;
      await user.save({ session });
      paymentResult = { success: true, paymentId: `balance_${Date.now()}` };
    } else if (paymentMethod === 'jazzcash' || paymentMethod === 'easypaisa') {
      paymentResult = await PaymentService.initiatePayment(finalPrice, paymentMethod, `blindbox_${id}_${userId}`);
      if (!paymentResult.success) {
        await session.abortTransaction();
        return res.status(400).json({ success: false, message: 'Payment initiation failed', details: paymentResult });
      }
    } else {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'Invalid payment method' });
    }

    // Create ticket
    const ticket = await Ticket.create([{
      user: userId,
      blindBox: id,
      purchasePrice: originalPrice,
      inviteCount: invitees.length,
      discount,
      finalPrice,
      status: 'active'
    }], { session });

    // Update blind box participant count
    blindbox.totalParticipants += 1;
    await blindbox.save({ session });

    // Create transaction record
    const Transaction = require('../models/Transaction');
    await Transaction.create([{
      user: userId,
      type: 'purchase',
      amount: finalPrice,
      currency: 'PKR',
      paymentMethod,
      paymentId: paymentResult.paymentId,
      status: 'completed',
      description: `Participated in "${blindbox.title}"`
    }], { session });

    await session.commitTransaction();

    // Send notifications to invitees
    if (invitees.length > 0) {
      for (const inviteePhone of invitees) {
        NotificationService.sendInviteNotification(inviteePhone, user.name || 'A friend', blindbox.title).catch(() => {});
      }
    }

    res.json({
      success: true,
      message: discount >= 1 ? '🎉 You got a FREE ticket!' : `Ticket purchased with ${discount * 100}% discount!`,
      data: {
        ticket: ticket[0],
        originalPrice,
        finalPrice,
        discount: discount * 100 + '%',
        paymentId: paymentResult.paymentId
      }
    });
  } catch (error) {
    await session.abortTransaction();
    res.status(500).json({ success: false, message: 'Failed to participate', error: error.message });
  } finally {
    session.endSession();
  }
});

// ============ MERCHANT ROUTES ============

/**
 * POST /api/blindboxes - Merchant creates a new blind box
 */
router.post('/', auth, merchantOnly, async (req, res) => {
  try {
    const merchant = await Merchant.findOne({ user: req.user._id });
    if (!merchant || merchant.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Merchant not approved yet' });
    }

    const blindbox = await BlindBox.create({
      merchant: merchant._id,
      ...req.body,
      status: 'draft'
    });

    res.status(201).json({ success: true, message: 'Blind box created', data: blindbox });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to create blind box', error: error.message });
  }
});

/**
 * PUT /api/blindboxes/:id - Merchant updates blind box
 */
router.put('/:id', auth, merchantOnly, async (req, res) => {
  try {
    const merchant = await Merchant.findOne({ user: req.user._id });
    const blindbox = await BlindBox.findById(req.params.id);

    if (!blindbox) return res.status(404).json({ success: false, message: 'Not found' });
    if (blindbox.merchant.toString() !== merchant._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not your blind box' });
    }
    if (blindbox.status === 'active') {
      return res.status(400).json({ success: false, message: 'Cannot update active blind box. Pause it first.' });
    }

    Object.assign(blindbox, req.body);
    await blindbox.save();
    res.json({ success: true, data: blindbox });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update', error: error.message });
  }
});

/**
 * PATCH /api/blindboxes/:id/status - Merchant changes blind box status
 * Body: { status: 'active'|'paused'|'ended' }
 */
router.patch('/:id/status', auth, merchantOnly, async (req, res) => {
  try {
    const { status } = req.body;
    const merchant = await Merchant.findOne({ user: req.user._id });
    const blindbox = await BlindBox.findById(req.params.id);

    if (!blindbox) return res.status(404).json({ success: false, message: 'Not found' });
    if (blindbox.merchant.toString() !== merchant._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not your blind box' });
    }

    const validTransitions = {
      draft: ['active'],
      active: ['paused', 'ended'],
      paused: ['active', 'ended'],
      ended: []
    };

    if (!validTransitions[blindbox.status]?.includes(status)) {
      return res.status(400).json({ success: false, message: `Cannot change from ${blindbox.status} to ${status}` });
    }

    blindbox.status = status;
    await blindbox.save();
    res.json({ success: true, message: `Blind box status changed to ${status}`, data: blindbox });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to change status', error: error.message });
  }
});

/**
 * DELETE /api/blindboxes/:id - Merchant deletes draft blind box
 */
router.delete('/:id', auth, merchantOnly, async (req, res) => {
  try {
    const merchant = await Merchant.findOne({ user: req.user._id });
    const blindbox = await BlindBox.findById(req.params.id);

    if (!blindbox) return res.status(404).json({ success: false, message: 'Not found' });
    if (blindbox.merchant.toString() !== merchant._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not your blind box' });
    }
    if (blindbox.status !== 'draft') {
      return res.status(400).json({ success: false, message: 'Can only delete draft blind boxes' });
    }

    await blindbox.deleteOne();
    res.json({ success: true, message: 'Blind box deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to delete', error: error.message });
  }
});

/**
 * GET /api/blindboxes/merchant/mine - Merchant lists their own blind boxes
 */
router.get('/merchant/mine', auth, merchantOnly, async (req, res) => {
  try {
    const merchant = await Merchant.findOne({ user: req.user._id });
    const blindboxes = await BlindBox.find({ merchant: merchant._id }).sort('-createdAt');
    res.json({ success: true, data: blindboxes });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch', error: error.message });
  }
});

module.exports = router;
