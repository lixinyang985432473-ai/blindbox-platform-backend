// ═══════════════════════════════════════════════════════════════
// BlindBox Platform - Database Seed Script v3
// Correct order: User → Merchant → BlindBox → Draw
// ═══════════════════════════════════════════════════════════════

const mongoose = require('mongoose');
const BlindBox = require('./models/BlindBox');
const User = require('./models/User');
const Draw = require('./models/Draw');
const Merchant = require('./models/Merchant');
const config = require('./config');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/blindbox';

async function seed() {
  try {
    console.log('🔗 Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('✅ MongoDB connected');

    // Clear existing data
    console.log('🗑️  Clearing existing data...');
    await BlindBox.deleteMany({});
    await User.deleteMany({});
    await Draw.deleteMany({});
    await Merchant.deleteMany({});
    console.log('✅ Existing data cleared');

    // ═══════════════════════════════════════
    // 1. Create Users (with bcrypt password)
    // ═══════════════════════════════════════
    console.log('👤 Creating users...');
    const bcrypt = require('bcryptjs');

    const demoUsers = [
      {
        phone: '+923001234567',
        name: 'Ali Khan',
        email: 'ali.khan@example.com',
        password: await bcrypt.hash('test123456', 10),
        balance: 50000,
        isVerified: true,
        inviteCode: 'ALI123',
        totalInvited: 5,
        stats: { totalSpent: 25000, totalWon: 450000, winCount: 1 }
      },
      {
        phone: '+923009876543',
        name: 'Sara Ahmed',
        email: 'sara.ahmed@example.com',
        password: await bcrypt.hash('test123456', 10),
        balance: 30000,
        isVerified: true,
        inviteCode: 'SARA456',
        totalInvited: 3,
        stats: { totalSpent: 15000, totalWon: 0, winCount: 0 }
      }
    ];

    const createdUsers = await User.insertMany(demoUsers);
    console.log(`✅ Created ${createdUsers.length} users`);
    const [aliUser, saraUser] = createdUsers;

    // ═══════════════════════════════════════
    // 2. Create Merchant (linked to aliUser)
    // ═══════════════════════════════════════
    console.log('🏪 Creating merchant...');
    const merchant = await Merchant.create({
      user: aliUser._id,
      businessName: 'BlindBox PK Official',
      businessType: 'electronics',
      description: 'Official BlindBox platform in Pakistan',
      logo: 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=200',
      deposit: 1000000,
      commissionRate: 0.05,
      rating: 4.8,
      totalSales: 12500000,
      isVerified: true,
      isActive: true,
      contactPerson: 'Ali Khan',
      contactPhone: '+923001234567'
    });
    console.log(`✅ Merchant created: ${merchant.businessName} (ID: ${merchant._id})`);

    // ═══════════════════════════════════════
    // 3. Create Blind Boxes (linked to merchant)
    // ═══════════════════════════════════════
    console.log('📦 Seeding blind boxes...');

    const now = new Date();
    const tomorrow = new Date(now.getTime() + 86400000);
    const nextWeek = new Date(now.getTime() + 7 * 86400000);

    const demoBlindBoxes = [
      {
        merchant: merchant._id,
        title: 'iPhone15 Pro Max Lucky Box',
        description: 'Win the latest iPhone 15 Pro Max! 10 lucky winners per draw.',
        price: 5000,
        maxParticipants: 100,
        currentParticipants: 47,
        minInvite: 0,
        maxInvite: 10,
        coverImage: 'https://images.unsplash.com/photo-1696446702266-04e03d439d2b?w=800',
        images: [
          'https://images.unsplash.com/photo-1696446702266-04e03d439d2b?w=800',
          'https://images.unsplash.com/photo-1696446701794-41d4d683a968?w=800'
        ],
        category: 'electronics',
        prizes: [
          { name: 'iPhone 15 Pro Max 256GB', value: 450000, quantity: 1, remaining: 1, probability: 0.01, tier: 'grand' },
          { name: 'AirPods Pro 2nd Gen', value: 60000, quantity: 5, remaining: 5, probability: 0.05, tier: 'first' },
          { name: 'JazzCash PKR 2000', value: 2000, quantity: 20, remaining: 20, probability: 0.20, tier: 'second' },
          { name: 'Mystery Gift Box', value: 500, quantity: 74, remaining: 74, probability: 0.74, tier: 'consolation' }
        ],
        consolationPrize: { name: 'Mystery Box', description: 'A surprise gift for all', value: 500 },
        drawSchedule: { frequency: 'daily', times: ['20:00'], nextDrawAt: tomorrow },
        status: 'active',
        isFeatured: true,
        tags: ['trending', 'iphone', 'apple'],
        viewCount: 2560
      },
      {
        merchant: merchant._id,
        title: 'MacBook Air M3 Ultra Box',
        description: 'MacBook Air with M3 chip - ultimate productivity machine!',
        price: 8000,
        maxParticipants: 200,
        currentParticipants: 89,
        minInvite: 3,
        maxInvite: 10,
        coverImage: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800',
        images: [
          'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800',
          'https://images.unsplash.com/photo-1541807084-5c52b6b3adef?w=800'
        ],
        category: 'electronics',
        prizes: [
          { name: 'MacBook Air M3 15-inch', value: 650000, quantity: 1, remaining: 1, probability: 0.005, tier: 'grand' },
          { name: 'iPad Air M2', value: 250000, quantity: 4, remaining: 4, probability: 0.02, tier: 'first' },
          { name: 'Apple Gift Card PKR 10000', value: 10000, quantity: 20, remaining: 20, probability: 0.10, tier: 'second' },
          { name: 'Stickers Pack', value: 500, quantity: 175, remaining: 175, probability: 0.875, tier: 'consolation' }
        ],
        consolationPrize: { name: 'Mac Stickers', description: 'Apple-themed stickers', value: 500 },
        drawSchedule: { frequency: 'weekly', times: ['21:00'], nextDrawAt: nextWeek },
        status: 'active',
        isFeatured: true,
        tags: ['macbook', 'apple', 'premium'],
        viewCount: 1890
      },
      {
        merchant: merchant._id,
        title: 'Samsung Galaxy S24 Ultra Box',
        description: 'The best Android phone of 2026. 200MP camera!',
        price: 4500,
        maxParticipants: 150,
        currentParticipants: 112,
        minInvite: 0,
        maxInvite: 10,
        coverImage: 'https://images.unsplash.com/photo-1610945265064-0e34e5519bbf?w=800',
        images: ['https://images.unsplash.com/photo-1610945265064-0e34e5519bbf?w=800'],
        category: 'electronics',
        prizes: [
          { name: 'Samsung Galaxy S24 Ultra 512GB', value: 400000, quantity: 1, remaining: 1, probability: 0.01, tier: 'grand' },
          { name: 'Galaxy Buds Pro', value: 50000, quantity: 7, remaining: 7, probability: 0.05, tier: 'first' },
          { name: 'Samsung Voucher PKR 5000', value: 5000, quantity: 22, remaining: 22, probability: 0.15, tier: 'second' },
          { name: 'Phone Case + Screen Protector', value: 2000, quantity: 120, remaining: 120, probability: 0.79, tier: 'consolation' }
        ],
        consolationPrize: { name: 'Samsung Stickers', description: 'Galaxy accessories', value: 500 },
        drawSchedule: { frequency: 'daily', times: ['19:00'], nextDrawAt: tomorrow },
        status: 'active',
        isFeatured: false,
        tags: ['samsung', 'android', 'galaxy'],
        viewCount: 4120
      },
      {
        merchant: merchant._id,
        title: 'PS5 Slim + Games Box',
        description: 'PlayStation 5 Slim with 3 AAA games!',
        price: 6000,
        maxParticipants: 120,
        currentParticipants: 67,
        minInvite: 2,
        maxInvite: 10,
        coverImage: 'https://images.unsplash.com/photo-1605901309584-818e25960a0f?w=800',
        images: ['https://images.unsplash.com/photo-1605901309584-818e25960a0f?w=800'],
        category: 'gaming',
        prizes: [
          { name: 'PS5 Slim Digital Edition', value: 350000, quantity: 1, remaining: 1, probability: 0.008, tier: 'grand' },
          { name: 'DualSense Controller', value: 45000, quantity: 6, remaining: 6, probability: 0.05, tier: 'first' },
          { name: 'PSN Wallet Card PKR 5000', value: 5000, quantity: 18, remaining: 18, probability: 0.15, tier: 'second' },
          { name: 'Gaming Stickers Pack', value: 1000, quantity: 95, remaining: 95, probability: 0.792, tier: 'consolation' }
        ],
        consolationPrize: { name: 'Game Stickers', description: 'PlayStation stickers', value: 300 },
        drawSchedule: { frequency: 'weekly', times: ['20:00'], nextDrawAt: new Date(now.getTime() + 3 * 86400000) },
        status: 'active',
        isFeatured: true,
        tags: ['playstation', 'gaming', 'sony'],
        viewCount: 3200
      }
    ];

    const createdBoxes = await BlindBox.insertMany(demoBlindBoxes);
    console.log(`✅ Created ${createdBoxes.length} blind boxes`);

    // ═══════════════════════════════════════
    // 4. Create Demo Draws (matching Draw model)
    // ═══════════════════════════════════════
    console.log('🎯 Creating demo draws...');
    const demoDraws = createdBoxes.map((box, i) => ({
      blindBox: box._id,
      drawNumber: i + 1,
      scheduledAt: new Date(now.getTime() + (i + 1) * 86400000),
      status: 'scheduled',
      totalParticipants: box.currentParticipants,
      totalPool: box.price * box.currentParticipants,
      totalPrizeValue: box.prizes.reduce((sum, p) => sum + p.value * p.quantity, 0)
    }));

    const createdDraws = await Draw.insertMany(demoDraws);
    console.log(`✅ Created ${createdDraws.length} demo draws`);

    // ═══════════════════════════════════════
    // Summary
    // ═══════════════════════════════════════
    console.log('\n🎉 Seed completed successfully!');
    console.log('\n📋 Demo Data Summary:');
    console.log(`   Users: ${createdUsers.length}`);
    console.log(`   Merchant: ${merchant.businessName}`);
    console.log(`   Blind Boxes: ${createdBoxes.length}`);
    console.log(`   Draws: ${createdDraws.length}`);
    console.log('\n🔑 Demo Login:');
    console.log('   Phone: +923001234567');
    console.log('   OTP: send to phone (check /api/auth/send-otp response)');
    console.log('\n🌐 API Base URL: http://localhost:3000/api');

  } catch (error) {
    console.error('❌ Seed failed:', error.message);
    console.error(error.stack);
  } finally {
    await mongoose.disconnect();
    console.log('🔌 MongoDB disconnected');
    process.exit(0);
  }
}

seed();
