const mongoose = require('mongoose');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
mongoose.set('transactionAsyncLocalStorage', true);
const production = process.env.NODE_ENV === 'production';
const origin = process.env.CLIENT_URL || 'http://localhost:5173';
const dataDir = path.resolve(__dirname, '..', process.env.DATA_DIR || '.data');
async function connect() {
  if (process.env.PRIVATE_S3_BUCKET && !process.env.AWS_REGION)
    throw Error('Thiếu AWS_REGION cho kho riêng tư.');
  const fee = Number(process.env.CONNECTION_FEE || 0);
  if (
    !Number.isSafeInteger(fee) ||
    fee < 0 ||
    fee > 1000000000 ||
    (fee && !process.env.TRANSFER_INSTRUCTIONS)
  )
    throw Error('Phí kết nối hoặc hướng dẫn chuyển khoản không hợp lệ.');
  const keys = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'ENCRYPTION_KEY'].map((name) => process.env[name]);
  if (
    keys.some((key) => !key || key.length < 32) ||
    new Set(keys).size !== 3 ||
    Buffer.byteLength(keys[2]) !== 32
  )
    throw Error('Cấu hình ba khóa riêng biệt; ENCRYPTION_KEY cần đúng 32 byte.');
  if (production && (!origin.startsWith('https://') || !process.env.SMTP_USER || !process.env.SMTP_PASS))
    throw Error('Production yêu cầu HTTPS và SMTP.');
  await mongoose.connect(process.env.DB_URI, { serverSelectionTimeoutMS: 15000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== 'isdbgrid')
    throw Error('Cần MongoDB replica set để bảo đảm giao dịch ghép lớp. Xem README.');
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
}
module.exports = { connect, production, origin, dataDir };
