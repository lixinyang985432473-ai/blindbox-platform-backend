const config = require('../config');

class NotificationService {
  // In-memory OTP store (use Redis in production)
  static otpStore = new Map();

  /**
   * Generate and send OTP via SMS
   */
  static async sendOTP(phone) {
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + config.OTP_EXPIRY * 1000;

    // Store OTP
    this.otpStore.set(phone, { otp, expiresAt, attempts: 0 });

    // In production: integrate Twilio or local SMS gateway
    console.log(`[SMS] OTP for ${phone}: ${otp} (expires in ${config.OTP_EXPIRY}s)`);

    return {
      success: true,
      message: 'OTP sent successfully',
      // In development mode, return OTP for testing
      ...(process.env.NODE_ENV !== 'production' && { otp })
    };
  }

  /**
   * Verify OTP
   */
  static async verifyOTP(phone, otp) {
    const stored = this.otpStore.get(phone);
    if (!stored) {
      return { success: false, message: 'OTP not found or expired' };
    }
    if (Date.now() > stored.expiresAt) {
      this.otpStore.delete(phone);
      return { success: false, message: 'OTP expired' };
    }
    if (stored.attempts >= 3) {
      this.otpStore.delete(phone);
      return { success: false, message: 'Too many attempts. Please request a new OTP.' };
    }
    stored.attempts++;

    if (stored.otp !== otp) {
      return { success: false, message: 'Invalid OTP' };
    }

    this.otpStore.delete(phone);
    return { success: true, message: 'OTP verified' };
  }

  /**
   * Send push notification
   */
  static async sendPushNotification(userId, title, body, data = {}) {
    // In production: integrate Firebase Cloud Messaging
    console.log(`[Push] To: ${userId}, Title: ${title}, Body: ${body}`);
    return { success: true };
  }

  /**
   * Notify user about upcoming draw
   */
  static async sendDrawReminder(userId, blindBoxTitle, drawTime) {
    return this.sendPushNotification(
      userId,
      '🎁 Draw Coming Soon!',
      `${blindBoxTitle} draw starts at ${drawTime}. Don't miss it!`,
      { type: 'draw_reminder' }
    );
  }

  /**
   * Notify winner
   */
  static async notifyWinner(userId, prizeName, prizeValue) {
    return this.sendPushNotification(
      userId,
      '🎉 Congratulations! You Won!',
      `You won ${prizeName} worth PKR ${prizeValue}! Check your prizes.`,
      { type: 'winner_notification' }
    );
  }

  /**
   * Notify draw result to all participants
   */
  static async notifyDrawResult(blindBoxId, drawNumber, winnerCount) {
    console.log(`[Draw] BlindBox ${blindBoxId}, Draw #${drawNumber}: ${winnerCount} winners`);
    return { success: true };
  }

  /**
   * Send invite notification
   */
  static async sendInviteNotification(userId, inviterName, blindBoxTitle) {
    return this.sendPushNotification(
      userId,
      '👥 You\'re Invited!',
      `${inviterName} invited you to join "${blindBoxTitle}" blind box draw!`,
      { type: 'invite' }
    );
  }
}

module.exports = NotificationService;
