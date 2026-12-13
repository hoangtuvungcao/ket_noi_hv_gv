const mongoose = require('mongoose');
const paymentSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    match_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Match', required: true, unique: true },
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, default: 'transfer' },
    reference: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['pending', 'submitted', 'paid', 'cancelled'],
      default: 'pending',
      index: true,
    },
    transaction_id: { type: String, unique: true, sparse: true },
    reviewed_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    paid_at: { type: Date, index: true },
    reason: String,
  },
  { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } },
);
module.exports = mongoose.model('Payment', paymentSchema);
