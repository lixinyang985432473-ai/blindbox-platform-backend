require('dotenv').config();

module.exports = {
  PORT: process.env.PORT || 3000,
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/blindbox',
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
  JWT_SECRET: process.env.JWT_SECRET || 'blindbox-secret-key-2024',
  JWT_EXPIRE: process.env.JWT_EXPIRE || '7d',
  COMMISSION_RATE: parseFloat(process.env.COMMISSION_RATE) || 0.10,
  MAX_INVITE: parseInt(process.env.MAX_INVITE) || 10,
  DRAWS_PER_DAY: parseInt(process.env.DRAWS_PER_DAY) || 10,
  OTP_EXPIRY: parseInt(process.env.OTP_EXPIRY) || 300, // 5 minutes
  OTP_LENGTH: parseInt(process.env.OTP_LENGTH) || 6,
  MAX_DAILY_SPEND: parseInt(process.env.MAX_DAILY_SPEND) || 50000, // PKR
  MIN_WITHDRAW: parseInt(process.env.MIN_WITHDRAW) || 1000, // PKR
};
