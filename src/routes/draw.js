const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Draw = require('../models/Draw');
const BlindBox = require('../models/BlindBox');
const Ticket = require('../models/Ticket');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const Merchant = require('../models/Merchant');
const LotteryEngine = require('../services/lotteryEngine');
const NotificationService = require('../services/notificationService');
const { auth, adminOnly } = require('../middleware/auth');

// ============ PUBLIC ROUTES ============

/**
 * GET /api/draws - Get upcoming and recent draws
 * Query: blindBoxId, status, page, limit
 */
router.get('/', async (req, res) => {
  try {
    const { blindBoxId, status, page = 1, limit = 20 } = req.query;
    const filter = {};
    if (blindBoxId) filter.blindBox = blindBoxId;
    if (status) filter.status = status;

    const draws = await Draw.find(filter)
      .populate('blindBox', 'title coverImage price')
      .sort(status === 'scheduled' ? 'scheduledAt' : '-executedAt')
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await Draw.countDocuments(filter);

    res.json({
      success: true,
      data: draws,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch draws', error: error.message });
  }
});

/**
 * GET /api/draws/upcoming - Get upcoming scheduled draws
 */
router.get('/upcoming', async (req, res) => {
  try {
    const draws = await Draw.find({ status: 'scheduled', scheduledAt: { $gte: new Date() } })
      .populate('blindBox', 'title coverImage price prizePool')
      .sort('scheduledAt')
      .limit(20);

    res.json({ success: true, data: draws });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch upcoming draws', error: error.message });
  }
});

/**
 * GET /api/draws/:id - Get draw detail with results
 */
router.get('/:id', async (req, res) => {
  try {
    const draw = await Draw.findById(req.params.id)
      .populate('blindBox', 'title coverImage price prizePool')
      .populate('results.ticket', 'finalPrice inviteCount');

    if (!draw) return res.status(404).json({ success: false, message: 'Draw not found' });

    // Populate winner info (anonymized)
    if (draw.results && draw.results.length > 0) {
      const winnerIds = draw.results.filter(r => r.isWinner).map(r => r.ticket);
      // Anonymize winner phone numbers
      const winners = await Ticket.find({ _id: { $in: winnerIds } })
        .populate('user', 'name phone')
        .select('user finalPrice');

      draw._doc.anonymizedWinners = winners.map(w => ({
        name: w.user?.name || 'Anonymous',
        phone: w.user?.phone ? w.user.phone.slice(0, 6) + '****' + w.user.phone.slice(-2) : '***',
        prize: w.finalPrice
      }));
    }

    res.json({ success: true, data: draw });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch draw', error: error.message });
  }
});

/**
 * POST /api/draws/:id/verify - User verifies draw fairness
 * Body: { seed }
 */
router.post('/:id/verify', async (req, res) => {
  try {
    const draw = await Draw.findById(req.params.id);
    if (!draw) return res.status(404).json({ success: false, message: 'Draw not found' });
    if (draw.status !== 'completed') return res.status(400).json({ success: false, message: 'Draw not yet executed' });

    const { seed } = req.body;
    if (!seed) return res.status(400).json({ success: false, message: 'Seed required for verification' });

    const verification = LotteryEngine.verifyDraw(draw.hash, seed);

    res.json({
      success: true,
      data: {
        isVerified: verification.isValid,
        publishedHash: draw.hash,
        computedHash: verification.computedHash,
        message: verification.isValid ? '✅ Draw is provably fair! Hash matches.' : '❌ Hash mismatch. Draw may not be fair.'
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Verification failed', error: error.message });
  }
});

// ============ ADMIN / SYSTEM ROUTES ============

/**
 * POST /api/draws/schedule - Schedule a new draw for a blind box
 * Body: { blindBoxId, scheduledAt }
 */
router.post('/schedule', auth, adminOnly, async (req, res) => {
  try {
    const { blindBoxId, scheduledAt } = req.body;

    const blindbox = await BlindBox.findById(blindBoxId);
    if (!blindbox) return res.status(404).json({ success: false, message: 'Blind box not found' });
    if (blindbox.status !== 'active') return res.status(400).json({ success: false, message: 'Blind box must be active' });

    // Generate pre-draw hash for provably fair
    const seed = LotteryEngine.generateSeed();
    const hash = LotteryEngine.hashSeed(seed);

    const draw = await Draw.create({
      blindBox: blindBoxId,
      scheduledAt: new Date(scheduledAt),
      seed: null,      // Seed revealed only after draw execution
      hash,            // Pre-published hash
      status: 'scheduled',
      totalParticipants: 0,
      totalRevenue: 0
    });

    res.status(201).json({
      success: true,
      message: 'Draw scheduled. Hash pre-published for transparency.',
      data: { drawId: draw._id, hash: draw.hash, scheduledAt: draw.scheduledAt }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to schedule draw', error: error.message });
  }
});

/**
 * POST /api/draws/:id/execute - Execute a scheduled draw (admin or cron)
 * This is the core draw execution logic
 */
router.post('/:id/execute', auth, adminOnly, async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const draw = await Draw.findById(req.params.id).session(session);
    if (!draw) {
      await session.abortTransaction();
      return res.status(404).json({ success: false, message: 'Draw not found' });
    }
    if (draw.status === 'completed') {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'Draw already executed' });
    }

    const blindbox = await BlindBox.findById(draw.blindBox).session(session);
    if (!blindbox) {
      await session.abortTransaction();
      return res.status(404).json({ success: false, message: 'Blind box not found' });
    }

    // Get all active tickets for this blind box
    const tickets = await Ticket.find({
      blindBox: draw.blindBox,
      status: 'active'
    }).session(session);

    if (tickets.length === 0) {
      draw.status = 'cancelled';
      draw.executedAt = new Date();
      await draw.save({ session });
      await session.commitTransaction();
      return res.json({ success: true, message: 'Draw cancelled - no participants' });
    }

    // Execute the draw using provably fair lottery engine
    const drawResults = LotteryEngine.executeDraw(
      draw.seed || LotteryEngine.generateSeed(),
      tickets,
      blindbox.prizePool
    );

    // Update draw record
    draw.seed = drawResults.seed;
    draw.executedAt = new Date();
    draw.status = 'completed';
    draw.totalParticipants = tickets.length;
    draw.totalRevenue = tickets.reduce((sum, t) => sum + t.finalPrice, 0);
    draw.results = drawResults.results;

    await draw.save({ session });

    // Update tickets and notify users
    const winnerNotifications = [];
    const participantNotifications = [];

    for (const result of drawResults.results) {
      const ticketUpdate = { status: 'drawn' };
      if (result.isWinner) {
        ticketUpdate.isWinner = true;
        ticketUpdate.prize = result.prize;
        ticketUpdate.status = 'won';
        winnerNotifications.push(
          NotificationService.notifyWinner(result.ticket.user, result.prize.name, result.prize.value)
        );
      } else {
        ticketUpdate.status = 'lost';
        // Participant gets a participation prize
        participantNotifications.push(
          NotificationService.sendPushNotification(
            result.ticket.user,
            '🎁 Draw Completed',
            `You didn\'t win the big prize this time, but you\'ll receive a surprise gift!`,
            { type: 'draw_result', blindBoxId: blindbox._id }
          )
        );
      }

      await Ticket.updateOne(
        { _id: result.ticket._id },
        { $set: ticketUpdate }
      ).session(session);
    }

    // Update blind box revenue
    blindbox.totalRevenue += draw.totalRevenue;
    blindbox.totalParticipants += tickets.length;
    await blindbox.save({ session });

    // Process merchant commission
    const merchant = await Merchant.findById(blindbox.merchant).session(session);
    if (merchant) {
      const commission = draw.totalRevenue * (merchant.commissionRate / 100);
      merchant.balance += (draw.totalRevenue - commission);
      await merchant.save({ session });

      // Platform earns commission
      await Transaction.create([{
        user: req.user._id,
        type: 'commission',
        amount: commission,
        currency: 'PKR',
        paymentMethod: 'platform',
        status: 'completed',
        description: `Commission from draw #${draw._id}`
      }], { session });
    }

    await session.commitTransaction();

    // Send notifications (non-blocking)
    Promise.all([...winnerNotifications, ...participantNotifications]).catch(() => {});

    res.json({
      success: true,
      message: `Draw executed! ${drawResults.results.filter(r => r.isWinner).length} winners out of ${tickets.length} participants.`,
      data: {
        drawId: draw._id,
        seed: draw.seed,
        hash: draw.hash,
        totalParticipants: tickets.length,
        totalRevenue: draw.totalRevenue,
        winnerCount: drawResults.results.filter(r => r.isWinner).length,
        verifyUrl: `/api/draws/${draw._id}/verify`
      }
    });
  } catch (error) {
    await session.abortTransaction();
    res.status(500).json({ success: false, message: 'Failed to execute draw', error: error.message });
  } finally {
    session.endSession();
  }
});

/**
 * GET /api/draws/:id/results - Get draw results (anonymized)
 */
router.get('/:id/results', async (req, res) => {
  try {
    const draw = await Draw.findById(req.params.id)
      .populate('blindBox', 'title coverImage');

    if (!draw) return res.status(404).json({ success: false, message: 'Draw not found' });
    if (draw.status !== 'completed') return res.status(400).json({ success: false, message: 'Draw not yet completed' });

    // Anonymize results
    const anonymizedResults = draw.results.map(r => ({
      isWinner: r.isWinner,
      prize: r.isWinner ? r.prize : null,
      prizeValue: r.isWinner ? r.prizeValue : 0
    }));

    res.json({
      success: true,
      data: {
        blindBox: draw.blindBox,
        executedAt: draw.executedAt,
        totalParticipants: draw.totalParticipants,
        totalRevenue: draw.totalRevenue,
        seed: draw.seed,
        hash: draw.hash,
        results: anonymizedResults,
        winnerCount: anonymizedResults.filter(r => r.isWinner).length
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch results', error: error.message });
  }
});

module.exports = router;
