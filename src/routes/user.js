const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Ticket = require('../models/Ticket');
const Transaction = require('../models/Transaction');
const BlindBox = require('../models/BlindBox');
const { auth } = require('../middleware/auth');
const PaymentService = require('../services/paymentService');

// ============ USER PROFILE ============

/**
 * GET /api/users/me - Get current user profile
 */
router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-__v');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    // Get stats
    const ticketCount = await Ticket.countDocuments({ user: user._id });
    const winCount = await Ticket.countDocuments({ user: user._id, isWinner: true });
    const inviteCount = await User.countDocuments({ invitedBy: user.inviteCode });

    res.json({
      success: true,
      data: {
        ...user.toObject(),
        stats: { ticketCount, winCount, inviteCount, winRate: ticketCount > 0 ? ((winCount / ticketCount) * 100).toFixed(1) + '%' : '0%' }
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch profile', error: error.message });
  }
});

/**
 * PUT /api/users/me - Update user profile
 * Body: { name, avatar, email }
 */
router.put('/me', auth, async (req, res) => {
  try {
    const allowedUpdates = ['name', 'avatar', 'email'];
    const user = await User.findById(req.user._id);

    allowedUpdates.forEach(field => {
      if (req.body[field] !== undefined) user[field] = req.body[field];
    });

    await user.save();
    res.json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update profile', error: error.message });
  }
});

/**
 * POST /api/users/me/verify-age - Verify user is 18+
 * Body: { cnicNumber, dateOfBirth }
 * CNIC = Computerized National Identity Card (Pakistan)
 */
router.post('/me/verify-age', auth, async (req, res) => {
  try {
    const { cnicNumber, dateOfBirth } = req.body;

    if (!cnicNumber || !dateOfBirth) {
      return res.status(400).json({ success: false, message: 'CNIC number and date of birth required' });
    }

    // Validate age
    const dob = new Date(dateOfBirth);
    const age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000));

    if (age < 18) {
      return res.status(400).json({ success: false, message: 'You must be 18 or older to participate' });
    }

    const user = await User.findById(req.user._id);
    user.is18Plus = true;
    user.cnicNumber = cnicNumber;
    user.dateOfBirth = dob;
    await user.save();

    res.json({ success: true, message: 'Age verification successful' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Verification failed', error: error.message });
  }
});

// ============ USER BALANCE & WALLET ============

/**
 * GET /api/users/wallet - Get wallet info
 */
router.get('/wallet', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('balance points');

    const recentTransactions = await Transaction.find({ user: user._id })
      .sort('-createdAt')
      .limit(20);

    res.json({
      success: true,
      data: {
        balance: user.balance,
        points: user.points,
        recentTransactions
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch wallet', error: error.message });
  }
});

/**
 * POST /api/users/wallet/deposit - Add money to wallet
 * Body: { amount, paymentMethod }
 */
router.post('/wallet/deposit', auth, async (req, res) => {
  try {
    const { amount, paymentMethod } = req.body;

    if (!amount || amount < 500) {
      return res.status(400).json({ success: false, message: 'Minimum deposit is PKR 500' });
    }
    if (amount > 50000) {
      return res.status(400).json({ success: false, message: 'Maximum deposit is PKR 50,000' });
    }

    const result = await PaymentService.initiatePayment(amount, paymentMethod, `wallet_${req.user._id}`);

    if (result.success) {
      const user = await User.findById(req.user._id);
      user.balance += amount;
      await user.save();

      await Transaction.create({
        user: req.user._id,
        type: 'deposit',
        amount,
        currency: 'PKR',
        paymentMethod,
        paymentId: result.paymentId,
        status: 'completed',
        description: 'Wallet top-up'
      });
    }

    res.json({ success: true, message: 'Deposit processed', data: result });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to deposit', error: error.message });
  }
});

/**
 * POST /api/users/wallet/withdraw - Withdraw from wallet
 * Body: { amount, paymentMethod, accountDetails }
 */
router.post('/wallet/withdraw', auth, async (req, res) => {
  try {
    const { amount, paymentMethod, accountDetails } = req.body;
    const user = await User.findById(req.user._id);

    if (!amount || amount < 1000) {
      return res.status(400).json({ success: false, message: 'Minimum withdrawal is PKR 1,000' });
    }
    if (user.balance < amount) {
      return res.status(400).json({ success: false, message: 'Insufficient balance' });
    }

    user.balance -= amount;
    await user.save();

    await Transaction.create({
      user: req.user._id,
      type: 'withdrawal',
      amount,
      currency: 'PKR',
      paymentMethod,
      status: 'pending',
      description: 'Wallet withdrawal',
      metadata: accountDetails
    });

    res.json({ success: true, message: 'Withdrawal request submitted. Processing within 24 hours.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to withdraw', error: error.message });
  }
});

// ============ INVITE SYSTEM ============

/**
 * GET /api/users/invite-code - Get user's invite code
 */
router.get('/invite-code', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    // Generate invite code if not exists
    if (!user.inviteCode) {
      user.inviteCode = 'BB' + user._id.toString().slice(-6).toUpperCase();
      await user.save();
    }

    const inviteeCount = await User.countDocuments({ invitedBy: user.inviteCode });

    res.json({
      success: true,
      data: {
        inviteCode: user.inviteCode,
        inviteLink: `https://blindbox.pk/invite/${user.inviteCode}`,
        inviteeCount,
        discountTiers: [
          { invites: 3, discount: '30%', label: '3人 = 7折' },
          { invites: 5, discount: '50%', label: '5人 = 5折' },
          { invites: 10, discount: '100%', label: '10人 = 免费' }
        ]
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to get invite code', error: error.message });
  }
});

/**
 * POST /api/users/apply-invite - Apply invite code (new user)
 * Body: { inviteCode }
 */
router.post('/apply-invite', auth, async (req, res) => {
  try {
    const { inviteCode } = req.body;
    const user = await User.findById(req.user._id);

    if (user.invitedBy) {
      return res.status(400).json({ success: false, message: 'Invite code already applied' });
    }

    const inviter = await User.findOne({ inviteCode });
    if (!inviter) {
      return res.status(400).json({ success: false, message: 'Invalid invite code' });
    }
    if (inviter._id.toString() === user._id.toString()) {
      return res.status(400).json({ success: false, message: 'Cannot use your own invite code' });
    }

    user.invitedBy = inviteCode;
    user.points += 100; // Bonus for using invite code
    inviter.points += 50; // Bonus for inviter

    await user.save();
    await inviter.save();

    res.json({ success: true, message: 'Invite code applied! You earned 100 bonus points.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to apply invite code', error: error.message });
  }
});

/**
 * GET /api/users/invitees - List user's invitees
 */
router.get('/invitees', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    const invitees = await User.find({ invitedBy: user.inviteCode })
      .select('name phone createdAt')
      .sort('-createdAt');

    res.json({ success: true, data: { total: invitees.length, invitees } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch invitees', error: error.message });
  }
});

// ============ TICKETS & PRIZES ============

/**
 * GET /api/users/tickets - Get user's tickets
 * Query: status, page, limit
 */
router.get('/tickets', auth, async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const filter = { user: req.user._id };
    if (status) filter.status = status;

    const tickets = await Ticket.find(filter)
      .populate('blindBox', 'title coverImage price')
      .populate('draw', 'seed hash executedAt')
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
    res.status(500).json({ success: false, message: 'Failed to fetch tickets', error: error.message });
  }
});

/**
 * GET /api/users/prizes - Get user's winning prizes
 */
router.get('/prizes', auth, async (req, res) => {
  try {
    const prizes = await Ticket.find({ user: req.user._id, isWinner: true })
      .populate('blindBox', 'title coverImage')
      .sort('-createdAt');

    res.json({ success: true, data: prizes });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch prizes', error: error.message });
  }
});

/**
 * GET /api/users/transactions - Get transaction history
 */
router.get('/transactions', auth, async (req, res) => {
  try {
    const { type, page = 1, limit = 20 } = req.query;
    const filter = { user: req.user._id };
    if (type) filter.type = type;

    const transactions = await Transaction.find(filter)
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await Transaction.countDocuments(filter);

    res.json({
      success: true,
      data: transactions,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch transactions', error: error.message });
  }
});

module.exports = router;
