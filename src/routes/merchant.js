const express = require('express');
const router = express.Router();
const Merchant = require('../models/Merchant');
const User = require('../models/User');
const BlindBox = require('../models/BlindBox');
const Ticket = require('../models/Ticket');
const Transaction = require('../models/Transaction');
const { auth, merchantOnly, adminOnly } = require('../middleware/auth');

// ============ MERCHANT ONBOARDING ============

/**
 * POST /api/merchants/apply - User applies to become a merchant
 * Body: { businessName, businessType, license, bankAccount, bankName }
 */
router.post('/apply', auth, async (req, res) => {
  try {
    const userId = req.user._id;

    // Check if already a merchant
    const existing = await Merchant.findOne({ user: userId });
    if (existing) {
      return res.status(400).json({
        success: false,
        message: existing.status === 'rejected'
          ? 'Your previous application was rejected. Please contact support.'
          : `You already have a merchant account (status: ${existing.status})`
      });
    }

    const merchant = await Merchant.create({
      user: userId,
      businessName: req.body.businessName,
      businessType: req.body.businessType,
      license: req.body.license,
      bankAccount: req.body.bankAccount,
      bankName: req.body.bankName,
      commissionRate: 0.12, // Default 12% commission
      deposit: 0,
      status: 'pending'
    });

    // Update user role
    await User.findByIdAndUpdate(userId, { role: 'merchant' });

    res.status(201).json({
      success: true,
      message: 'Application submitted! We will review within 24-48 hours.',
      data: merchant
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to submit application', error: error.message });
  }
});

/**
 * GET /api/merchants/me - Get current merchant profile
 */
router.get('/me', auth, merchantOnly, async (req, res) => {
  try {
    const merchant = await Merchant.findOne({ user: req.user._id }).populate('user', 'name phone email');
    if (!merchant) return res.status(404).json({ success: false, message: 'Merchant profile not found' });
    res.json({ success: true, data: merchant });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch profile', error: error.message });
  }
});

/**
 * PUT /api/merchants/me - Update merchant profile
 */
router.put('/me', auth, merchantOnly, async (req, res) => {
  try {
    const merchant = await Merchant.findOne({ user: req.user._id });
    if (!merchant) return res.status(404).json({ success: false, message: 'Not found' });

    const allowedUpdates = ['businessName', 'businessType', 'bankAccount', 'bankName', 'logo', 'description'];
    allowedUpdates.forEach(field => {
      if (req.body[field] !== undefined) merchant[field] = req.body[field];
    });

    await merchant.save();
    res.json({ success: true, data: merchant });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update', error: error.message });
  }
});

// ============ MERCHANT DASHBOARD ============

/**
 * GET /api/merchants/dashboard - Merchant analytics dashboard
 */
router.get('/dashboard', auth, merchantOnly, async (req, res) => {
  try {
    const merchant = await Merchant.findOne({ user: req.user._id });
    if (!merchant) return res.status(404).json({ success: false, message: 'Not found' });

    // Blind box stats
    const blindBoxStats = await BlindBox.aggregate([
      { $match: { merchant: merchant._id } },
      { $group: {
        _id: '$status',
        count: { $sum: 1 },
        totalRevenue: { $sum: '$totalRevenue' },
        totalParticipants: { $sum: '$totalParticipants' }
      }}
    ]);

    // Revenue this month
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const monthlyRevenue = await Transaction.aggregate([
      { $match: { createdAt: { $gte: monthStart }, type: 'purchase' } },
      { $lookup: { from: 'tickets', localField: 'user', foreignField: 'user', as: 'ticket' } },
      { $unwind: '$ticket' },
      { $lookup: { from: 'blindboxes', localField: 'ticket.blindBox', foreignField: '_id', as: 'box' } },
      { $unwind: '$box' },
      { $match: { 'box.merchant': merchant._id } },
      { $group: { _id: null, totalRevenue: { $sum: '$amount' }, totalOrders: { $sum: 1 } } }
    ]);

    // Recent orders
    const recentTickets = await Ticket.find()
      .populate('user', 'name phone')
      .populate('blindBox', 'title price')
      .sort('-createdAt')
      .limit(20);

    // Commission owed
    const totalRevenue = blindBoxStats.reduce((sum, s) => sum + (s.totalRevenue || 0), 0);
    const commissionOwed = totalRevenue * (merchant.commissionRate / 100);

    res.json({
      success: true,
      data: {
        merchant: {
          businessName: merchant.businessName,
          status: merchant.status,
          commissionRate: merchant.commissionRate,
          deposit: merchant.deposit,
          balance: merchant.balance
        },
        stats: {
          blindBoxes: blindBoxStats,
          monthlyRevenue: monthlyRevenue[0] || { totalRevenue: 0, totalOrders: 0 },
          commissionOwed,
          netRevenue: totalRevenue - commissionOwed
        },
        recentOrders: recentTickets
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch dashboard', error: error.message });
  }
});

/**
 * GET /api/merchants/orders - Merchant order list
 * Query: status, page, limit
 */
router.get('/orders', auth, merchantOnly, async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const merchant = await Merchant.findOne({ user: req.user._id });

    const merchantBoxes = await BlindBox.find({ merchant: merchant._id }).select('_id');
    const boxIds = merchantBoxes.map(b => b._id);

    const filter = { blindBox: { $in: boxIds } };
    if (status) filter.status = status;

    const tickets = await Ticket.find(filter)
      .populate('user', 'name phone')
      .populate('blindBox', 'title')
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await Ticket.countDocuments(filter);

    res.json({
      success: true,
      data: tickets,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch orders', error: error.message });
  }
});

/**
 * POST /api/merchants/deposit - Merchant pays security deposit
 * Body: { amount, paymentMethod }
 */
router.post('/deposit', auth, merchantOnly, async (req, res) => {
  try {
    const { amount, paymentMethod } = req.body;
    const merchant = await Merchant.findOne({ user: req.user._id });

    if (!amount || amount < 2000) {
      return res.status(400).json({ success: false, message: 'Minimum deposit is PKR 2,000' });
    }

    const PaymentService = require('../services/paymentService');
    const paymentResult = await PaymentService.initiatePayment(amount, paymentMethod, `deposit_${merchant._id}`);

    if (paymentResult.success) {
      merchant.deposit += amount;
      await merchant.save();

      await Transaction.create({
        user: req.user._id,
        type: 'deposit',
        amount,
        currency: 'PKR',
        paymentMethod,
        paymentId: paymentResult.paymentId,
        status: 'completed',
        description: 'Merchant security deposit'
      });
    }

    res.json({ success: true, message: 'Deposit processed', data: paymentResult });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to process deposit', error: error.message });
  }
});

// ============ ADMIN ROUTES ============

/**
 * GET /api/merchants/admin/all - Admin lists all merchants
 */
router.get('/admin/all', auth, adminOnly, async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const filter = status ? { status } : {};

    const merchants = await Merchant.find(filter)
      .populate('user', 'name phone email')
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await Merchant.countDocuments(filter);

    res.json({
      success: true,
      data: merchants,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch merchants', error: error.message });
  }
});

/**
 * PATCH /api/merchants/admin/:id/status - Admin approves/rejects/suspends merchant
 * Body: { status, reason }
 */
router.patch('/admin/:id/status', auth, adminOnly, async (req, res) => {
  try {
    const { status, reason } = req.body;
    const merchant = await Merchant.findById(req.params.id);

    if (!merchant) return res.status(404).json({ success: false, message: 'Merchant not found' });

    merchant.status = status;
    if (reason) merchant.rejectionReason = reason;
    await merchant.save();

    // Notify merchant
    const NotificationService = require('../services/notificationService');
    const statusMessages = {
      approved: '🎉 Your merchant application has been approved! You can now create blind boxes.',
      rejected: `Your merchant application was rejected. Reason: ${reason}`,
      suspended: `Your merchant account has been suspended. Reason: ${reason}`
    };
    await NotificationService.sendPushNotification(
      merchant.user, 'Merchant Account Update', statusMessages[status] || `Status changed to ${status}`
    );

    res.json({ success: true, message: `Merchant status changed to ${status}`, data: merchant });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update status', error: error.message });
  }
});

module.exports = router;
