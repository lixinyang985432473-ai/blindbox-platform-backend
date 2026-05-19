const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const config = require('./config');

// Import routes
const authRoutes = require('./routes/auth');
const blindboxRoutes = require('./routes/blindbox');
const merchantRoutes = require('./routes/merchant');
const userRoutes = require('./routes/user');
const drawRoutes = require('./routes/draw');

const app = express();

// ============ MIDDLEWARE ============
app.use(helmet());
app.use(cors({
  origin: config.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(morgan('combined'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Static files for uploads
app.use('/uploads', express.static('uploads'));

// ============ API ROUTES ============
app.use('/api/auth', authRoutes);
app.use('/api/blindboxes', blindboxRoutes);
app.use('/api/merchants', merchantRoutes);
app.use('/api/users', userRoutes);
app.use('/api/draws', drawRoutes);

// ============ HEALTH CHECK ============
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'BlindBox Platform API is running',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    services: {
      mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      redis: 'check_required'
    }
  });
});

// ============ ERROR HANDLING ============

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.url} not found`,
    availableEndpoints: {
      auth: '/api/auth',
      blindboxes: '/api/blindboxes',
      merchants: '/api/merchants',
      users: '/api/users',
      draws: '/api/draws',
      health: '/api/health'
    }
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('[ERROR]', err);

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map(e => e.message);
    return res.status(400).json({ success: false, message: 'Validation Error', errors });
  }

  // Mongoose duplicate key error
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue)[0];
    return res.status(400).json({ success: false, message: `${field} already exists` });
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }
  if (err.name === 'TokenExpiredError') {
    return res.status(401).json({ success: false, message: 'Token expired' });
  }

  // Default error
  res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || 'Internal Server Error',
    ...(process.env.NODE_ENV !== 'production' && { stack: err.stack })
  });
});

// ============ DATABASE CONNECTION & SERVER START ============

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(config.MONGODB_URI);
    console.log(`✅ MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    console.error('❌ MongoDB connection failed:', error.message);
    console.log('⚠️  Starting server without MongoDB. Some features will not work.');
  }
};

const startServer = async () => {
  await connectDB();

  const PORT = config.PORT;
  app.listen(PORT, () => {
    console.log('');
    console.log('🎁 ══════════════════════════════════════════');
    console.log('🎁   BlindBox Platform API Server');
    console.log('🎁   B2B2C Platform for Pakistan Market');
    console.log('🎁 ══════════════════════════════════════════');
    console.log(`🎁   Server:  http://localhost:${PORT}`);
    console.log(`🎁   API:     http://localhost:${PORT}/api`);
    console.log(`🎁   Health:  http://localhost:${PORT}/api/health`);
    console.log(`🎁   Env:     ${process.env.NODE_ENV || 'development'}`);
    console.log('🎁 ══════════════════════════════════════════');
    console.log('');
    console.log('📋 Available API Endpoints:');
    console.log('   POST   /api/auth/send-otp');
    console.log('   POST   /api/auth/verify-otp');
    console.log('   GET    /api/blindboxes');
    console.log('   GET    /api/blindboxes/featured');
    console.log('   POST   /api/blindboxes/:id/participate');
    console.log('   POST   /api/blindboxes          (merchant)');
    console.log('   POST   /api/merchants/apply');
    console.log('   GET    /api/merchants/dashboard (merchant)');
    console.log('   GET    /api/users/me');
    console.log('   GET    /api/users/wallet');
    console.log('   GET    /api/users/tickets');
    console.log('   GET    /api/draws/upcoming');
    console.log('   POST   /api/draws/:id/verify');
    console.log('   POST   /api/draws/:id/execute   (admin)');
    console.log('');
  });
};

// Handle unhandled rejections
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Rejection:', err);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  process.exit(1);
});

startServer();

module.exports = app;
