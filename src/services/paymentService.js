const Transaction = require('../models/Transaction');
const config = require('../config');

class PaymentService {
  /**
   * Process JazzCash payment
   * JazzCash is Pakistan's leading mobile wallet
   */
  static async processJazzCash(amount, phone, description = 'BlindBox Purchase') {
    // Sandbox implementation - replace with real JazzCash API integration
    const merchantId = process.env.JAZZCASH_MERCHANT_ID || 'sandbox_merchant';
    const password = process.env.JAZZCASH_PASSWORD || 'sandbox_password';
    
    const paymentData = {
      pp_Amount: String(Math.round(amount)),
      pp_BillReference: 'blindbox_' + Date.now(),
      pp_Description: description,
      pp_MobileNumber: phone,
      pp_MerchantID: merchantId,
      pp_Password: password,
      pp_ReturnURL: process.env.JAZZCASH_RETURN_URL || 'https://blindbox.pk/callback/jazzcash',
      pp_TxnType: 'MWALLET',
      pp_TxnCurrency: 'PKR',
      pp_TxnDateTime: new Date().toISOString().replace(/[-:T]/g, '').split('.')[0],
      pp_TxnExpiryDateTime: new Date(Date.now() + 3600000).toISOString().replace(/[-:T]/g, '').split('.')[0],
    };

    // Simulate successful payment for sandbox
    return {
      success: true,
      transactionId: 'JC' + Date.now(),
      paymentMethod: 'jazzcash',
      amount: amount,
      status: 'completed',
      data: paymentData
    };
  }

  /**
   * Process EasyPaisa payment
   */
  static async processEasyPaisa(amount, phone, description = 'BlindBox Purchase') {
    const storeId = process.env.EASYPAISA_STORE_ID || 'sandbox_store';
    const apiKey = process.env.EASYPAISA_API_KEY || 'sandbox_api_key';

    const paymentData = {
      orderId: 'EP' + Date.now(),
      storeId: storeId,
      transactionAmount: String(Math.round(amount)),
      transactionType: '1',
      mobileAccount: phone,
      email: '',
      callbackUrl: process.env.EASYPAISA_CALLBACK_URL || 'https://blindbox.pk/callback/easypaisa',
    };

    return {
      success: true,
      transactionId: 'EP' + Date.now(),
      paymentMethod: 'easypaisa',
      amount: amount,
      status: 'completed',
      data: paymentData
    };
  }

  /**
   * Process bank transfer (manual verification)
   */
  static async processBankTransfer(amount, bankDetails) {
    return {
      success: true,
      transactionId: 'BT' + Date.now(),
      paymentMethod: 'bank_transfer',
      amount: amount,
      status: 'pending', // Bank transfers require manual verification
      data: bankDetails
    };
  }

  /**
   * Process payment using wallet balance
   */
  static async processWalletPayment(user, amount) {
    if (user.balance < amount) {
      return {
        success: false,
        message: 'Insufficient wallet balance',
        required: amount,
        available: user.balance
      };
    }

    user.balance -= amount;
    await user.save();

    return {
      success: true,
      transactionId: 'WL' + Date.now(),
      paymentMethod: 'wallet',
      amount: amount,
      status: 'completed'
    };
  }

  /**
   * Main payment processor - routes to appropriate method
   */
  static async processPayment(userId, method, amount, details = {}) {
    let result;
    switch (method) {
      case 'jazzcash':
        result = await this.processJazzCash(amount, details.phone);
        break;
      case 'easypaisa':
        result = await this.processEasyPaisa(amount, details.phone);
        break;
      case 'bank_transfer':
        result = await this.processBankTransfer(amount, details);
        break;
      case 'wallet':
        result = await this.processWalletPayment(details.user, amount);
        break;
      default:
        return { success: false, message: 'Unsupported payment method' };
    }

    // Create transaction record
    if (result.success) {
      const transaction = await Transaction.create({
        user: userId,
        type: details.type || 'purchase',
        amount,
        status: result.status,
        paymentMethod: method,
        paymentDetails: result.data || {},
        reference: result.transactionId,
        blindBox: details.blindBoxId,
        ticket: details.ticketId,
        merchant: details.merchantId,
        description: details.description || ''
      });
      result.transaction = transaction;
    }

    return result;
  }

  /**
   * Verify payment status
   */
  static async verifyPayment(transactionId) {
    const transaction = await Transaction.findOne({ reference: transactionId });
    if (!transaction) {
      return { success: false, message: 'Transaction not found' };
    }
    return { success: true, status: transaction.status, transaction };
  }

  /**
   * Process refund
   */
  static async refundPayment(transactionId, reason = 'Refund') {
    const transaction = await Transaction.findOne({ reference: transactionId });
    if (!transaction) {
      return { success: false, message: 'Transaction not found' };
    }
    if (transaction.status === 'refunded') {
      return { success: false, message: 'Already refunded' };
    }

    // Create refund transaction
    const refund = await Transaction.create({
      user: transaction.user,
      type: 'refund',
      amount: transaction.amount,
      status: 'completed',
      paymentMethod: transaction.paymentMethod,
      description: `Refund for ${transactionId}: ${reason}`,
      reference: 'REF-' + transactionId
    });

    // Refund to wallet
    const User = require('../models/User');
    const user = await User.findById(transaction.user);
    if (user) {
      user.balance += transaction.amount;
      await user.save();
    }

    transaction.status = 'refunded';
    await transaction.save();

    return { success: true, refund, newBalance: user?.balance };
  }
}

module.exports = PaymentService;
