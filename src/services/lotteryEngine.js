const crypto = require('crypto');

class LotteryEngine {
  /**
   * Generate a cryptographically secure random seed
   */
  static generateSeed() {
    return crypto.randomBytes(32).toString('hex');
  }

  /**
   * Hash a seed using SHA-256 for provably fair verification
   */
  static hashSeed(seed) {
    return crypto.createHash('sha256').update(seed).digest('hex');
  }

  /**
   * Seed-based pseudo-random number generator (PRNG) for deterministic results
   * Uses a simple multiply-with-carry approach
   */
  static seededRandom(seed) {
    let s = 0;
    for (let i = 0; i < seed.length; i++) {
      s = ((s << 5) - s) + seed.charCodeAt(i);
      s = s & s; // Convert to 32-bit integer
    }
    return function() {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
  }

  /**
   * Draw winners from participants based on prize configuration
   * @param {Array} participants - Array of ticket objects
   * @param {Array} prizes - Array of prize objects from BlindBox
   * @param {String} seed - Random seed for provably fair
   * @returns {Object} { winners, seed, seedHash }
   */
  static drawWinners(participants, prizes, seed) {
    if (!seed) seed = this.generateSeed();
    const seedHash = this.hashSeed(seed);
    const rng = this.seededRandom(seed);

    // Shuffle participants using Fisher-Yates with seeded RNG
    const shuffled = [...participants];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    // Sort prizes by tier priority
    const tierOrder = { grand: 0, first: 1, second: 2, third: 3, consolation: 4 };
    const sortedPrizes = [...prizes].sort((a, b) => tierOrder[a.tier] - tierOrder[b.tier]);

    const winners = [];
    const wonUserIds = new Set();
    let participantIndex = 0;

    for (const prize of sortedPrizes) {
      let remaining = prize.remaining || prize.quantity;
      for (let q = 0; q < remaining && participantIndex < shuffled.length; q++) {
        // Probability check
        const prob = rng();
        if (prob < prize.probability) {
          // Find next participant who hasn't won yet
          while (participantIndex < shuffled.length && wonUserIds.has(shuffled[participantIndex].user.toString())) {
            participantIndex++;
          }
          if (participantIndex < shuffled.length) {
            const winner = shuffled[participantIndex];
            winners.push({
              ticket: winner._id,
              user: winner.user,
              prize: {
                name: prize.name,
                tier: prize.tier,
                value: prize.value,
                image: prize.image
              }
            });
            wonUserIds.add(winner.user.toString());
            participantIndex++;
          }
        }
      }
    }

    return { winners, seed, seedHash };
  }

  /**
   * Calculate discount based on invite count
   * 0 invites = full price (0% discount)
   * 3 invites = 30% discount
   * 5 invites = 50% discount
   * 10 invites = 100% discount (free)
   */
  static calculateInviteDiscount(basePrice, inviteCount) {
    const maxInvite = 10;
    if (inviteCount <= 0) return { discount: 0, finalPrice: basePrice, discountPercent: 0 };
    if (inviteCount >= maxInvite) return { discount: basePrice, finalPrice: 0, discountPercent: 100 };

    let discountPercent;
    if (inviteCount >= 5) {
      discountPercent = 50;
    } else if (inviteCount >= 3) {
      discountPercent = 30;
    } else {
      discountPercent = inviteCount * 5; // 5% per invite up to 3
    }

    const discount = Math.floor(basePrice * discountPercent / 100);
    const finalPrice = basePrice - discount;
    return { discount, finalPrice, discountPercent };
  }

  /**
   * Generate draw times for a day (evenly distributed)
   * @param {Number} drawsPerDay - Number of draws per day (default 10)
   * @returns {Array} Array of time strings in HH:mm format
   */
  static generateDailyDrawTimes(drawsPerDay = 10) {
    const startHour = 9; // 9:00 AM PKT
    const endHour = 22;  // 10:00 PM PKT
    const totalMinutes = (endHour - startHour) * 60;
    const interval = totalMinutes / drawsPerDay;
    
    const times = [];
    for (let i = 0; i < drawsPerDay; i++) {
      const minutes = Math.round(startHour * 60 + interval * i);
      const hour = Math.floor(minutes / 60);
      const minute = minutes % 60;
      times.push(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
    }
    return times;
  }

  /**
   * Verify a provably fair draw result
   */
  static verifyDraw(seed, seedHash) {
    return this.hashSeed(seed) === seedHash;
  }
}

module.exports = LotteryEngine;
