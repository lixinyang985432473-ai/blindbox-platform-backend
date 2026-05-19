const express = require('express');
const router = express.Router();
const Joi = require('joi');
const User = require('../models/User');
const NotificationService = require('../services/notificationService');
const { generateToken } = require('../middleware/auth');
const { validate, phoneSchema, otpSchema } = require('../middleware/validation');

router.post('/send-otp', validate(phoneSchema), async (req, res) => {
  try {
    const { phone } = req.body;
    const normalizedPhone = phone.startsWith('0') ? '+92' + phone.substring(1) : phone;
    
    const result = await NotificationService.sendOTP(normalizedPhone);
    res.json({ success: true, message: 'OTP sent', ...(result.otp && { otp: result.otp }) });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to send OTP', error: error.message });
  }
});

router.post('/verify-otp', validate(otpSchema), async (req, res) => {
  try {
    const { phone, otp } = req.body;
    const normalizedPhone = phone.startsWith('0') ? '+92' + phone.substring(1) : phone;

    const verifyResult = await NotificationService.verifyOTP(normalizedPhone, otp);
    if (!verifyResult.success) {
      return res.status(400).json(verifyResult);
    }

    // Find or create user
    let user = await User.findOne({ phone: normalizedPhone });
    let isNewUser = false;
    
    if (!user) {
      user = await User.create({
        phone: normalizedPhone,
        isVerified: true,
        lastLogin: new Date()
      });
      isNewUser = true;
    } else {
      user.isVerified = true;
      user.lastLogin = new Date();
      await user.save();
    }

    const token = generateToken(user._id);
    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        phone: user.phone,
        name: user.name,
        role: user.role,
        balance: user.balance,
        points: user.points,
        isNewUser
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Verification failed', error: error.message });
  }
});

router.post('/refresh-token', async (req, res) => {
  // In production, use refresh token mechanism
  res.json({ success: false, message: 'Refresh token not implemented yet' });
});

router.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ success: false, message: 'No token' });
    
    const { auth } = require('../middleware/auth');
    // This route needs middleware, handle inline
    const token = authHeader.split(' ')[1];
    const jwt = require('jsonwebtoken');
    const config = require('../config');
    const decoded = jwt.verify(token, config.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-__v');
    
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    
    res.json({ success: true, user });
  } catch (error) {
    res.status(401).json({ success: false, message: 'Invalid token' });
  }
});

module.exports = router;
