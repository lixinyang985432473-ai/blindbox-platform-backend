const Joi = require('joi');

const validate = (schema) => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, { abortEarly: false, stripUnknown: true });
    if (error) {
      const messages = error.details.map(d => d.message).join(', ');
      return res.status(400).json({ success: false, message: messages });
    }
    req.body = value;
    next();
  };
};

const phoneSchema = Joi.object({
  phone: Joi.string().pattern(/^(\+92|0)?3\d{2}-?\d{7}$/).required()
    .messages({ 'string.pattern.base': 'Invalid Pakistani phone number format' }),
});

const otpSchema = Joi.object({
  phone: Joi.string().pattern(/^(\+92|0)?3\d{2}-?\d{7}$/).required(),
  otp: Joi.string().length(6).pattern(/^\d+$/).required(),
});

const createBlindBoxSchema = Joi.object({
  title: Joi.string().min(3).max(100).required(),
  description: Joi.string().max(1000),
  category: Joi.string().valid('electronics', 'fashion', 'food', 'gaming', 'beauty', 'lifestyle', 'other'),
  price: Joi.number().min(100).max(50000).required(),
  maxParticipants: Joi.number().min(10).max(100000).default(1000),
  maxInvite: Joi.number().min(0).max(10).default(10),
  prizes: Joi.array().min(1).items(Joi.object({
    name: Joi.string().required(),
    description: Joi.string(),
    value: Joi.number().min(0).required(),
    quantity: Joi.number().min(1).required(),
    probability: Joi.number().min(0).max(1).required(),
    tier: Joi.string().valid('grand', 'first', 'second', 'third', 'consolation').required()
  })).required(),
  consolationPrize: Joi.object({
    name: Joi.string().default('Mystery Box'),
    description: Joi.string(),
    value: Joi.number().min(0).default(200)
  }),
  drawSchedule: Joi.object({
    frequency: Joi.string().valid('daily', 'weekly', 'custom').default('daily'),
    times: Joi.array().items(Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/)).min(1).default(['09:00', '11:24', '13:48', '16:12', '18:36'])
  }).default(),
  startTime: Joi.date(),
  endTime: Joi.date()
});

const purchaseSchema = Joi.object({
  blindBoxId: Joi.string().required(),
  invitees: Joi.array().items(Joi.string()).max(10),
  shippingAddress: Joi.object({
    name: Joi.string().required(),
    phone: Joi.string().required(),
    address: Joi.string().required(),
    city: Joi.string().required(),
    province: Joi.string().required(),
    postalCode: Joi.string()
  }).required()
});

const merchantRegisterSchema = Joi.object({
  businessName: Joi.string().min(2).max(100).required(),
  businessType: Joi.string().valid('electronics', 'fashion', 'food', 'gaming', 'realestate', 'other').required(),
  description: Joi.string().max(500),
  bankAccount: Joi.object({
    bankName: Joi.string().required(),
    accountNumber: Joi.string().required(),
    accountHolder: Joi.string().required()
  })
});

const depositSchema = Joi.object({
  amount: Joi.number().min(100).max(500000).required(),
  paymentMethod: Joi.string().valid('jazzcash', 'easypaisa', 'bank_transfer').required(),
  paymentDetails: Joi.object()
});

const withdrawSchema = Joi.object({
  amount: Joi.number().min(1000).max(500000).required(),
  paymentMethod: Joi.string().valid('jazzcash', 'easypaisa', 'bank_transfer').required(),
  paymentDetails: Joi.object({
    bankName: Joi.string(),
    accountNumber: Joi.string(),
    accountHolder: Joi.string(),
    phone: Joi.string()
  }).required()
});

module.exports = {
  validate,
  phoneSchema,
  otpSchema,
  createBlindBoxSchema,
  purchaseSchema,
  merchantRegisterSchema,
  depositSchema,
  withdrawSchema
};
