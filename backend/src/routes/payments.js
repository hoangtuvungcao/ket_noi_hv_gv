const router = require('express').Router();
const crypto = require('node:crypto');
const Joi = require('joi');
const { Payment } = require('../models');
const {
  endpoint,
  guard,
  present,
  validate,
  paging,
  paginate,
  required,
  text,
  assert,
  audit,
  notify,
  transaction,
} = require('../utils/http');
const fee = () => Number(process.env.CONNECTION_FEE || 0);
async function createFee(match, amount) {
  if (amount)
    await Payment.create({
      user_id: match.tutor_id,
      match_id: match.id,
      amount,
      reference: 'GSV' + crypto.randomBytes(6).toString('hex').toUpperCase(),
    });
}
router.get(
  '/payments/policy',
  endpoint(() => ({ fee: fee() })),
);
router.get(
  '/payments/mine',
  ...guard('tutor'),
  endpoint(async (req) => {
    const page = await paginate(Payment, { user_id: req.user.id }, validate(paging, req.query));
    return { ...page, items: page.items.map(present), instructions: process.env.TRANSFER_INSTRUCTIONS };
  }),
);
router.patch(
  '/payments/:id/submit',
  ...guard('tutor'),
  endpoint(async (req) => {
    const { transactionId } = validate({ transactionId: required(80) }, req.body);
    const payment = await Payment.findOneAndUpdate(
      { _id: req.params.id, user_id: req.user.id, status: 'pending' },
      { status: 'submitted', transaction_id: transactionId, reason: '' },
      { new: true },
    );
    assert(payment, 'Phiếu không còn chờ nộp.', 409);
    return present(payment);
  }),
);
router.get(
  '/admin/payments',
  ...guard('admin'),
  endpoint(async (req) => {
    const query = validate(
      { ...paging, status: Joi.string().valid('submitted', 'paid', 'pending', 'cancelled') },
      req.query,
    );
    const page = await paginate(Payment, query.status ? { status: query.status } : {}, query);
    return { ...page, items: page.items.map(present) };
  }),
);
router.patch(
  '/admin/payments/:id',
  ...guard('admin'),
  endpoint(async (req) => {
    const { action, reason } = validate(
      { action: Joi.string().valid('confirm', 'return').required(), reason: text(400) },
      req.body,
    );
    const confirmed = action === 'confirm';
    const payment = await transaction(async () => {
      const update = confirmed
        ? { status: 'paid', paid_at: new Date() }
        : { status: 'pending', reason, $unset: { transaction_id: 1 } };
      const row = await Payment.findOneAndUpdate(
        { _id: req.params.id, status: 'submitted' },
        { ...update, reviewed_by: req.user.id },
        { new: true },
      );
      assert(row, 'Phiếu không còn chờ đối soát.', 409);
      await audit(req, action, 'payment', row.id, reason);
      return row;
    });
    await notify(
      req,
      payment.user_id,
      'payment',
      confirmed ? 'Đã xác nhận phí kết nối.' : 'Vui lòng kiểm tra lại giao dịch.',
      '/dashboard/payments',
    );
    return present(payment);
  }),
);
module.exports = { router, fee, createFee };
