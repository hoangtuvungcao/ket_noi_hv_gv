/** Tạo admin ban đầu. Không nâng quyền hay ghi đè tài khoản đã tồn tại. */
require('dotenv').config();
const mongoose = require('mongoose');
const Joi = require('joi');
const User = require('../src/models/user.model');

async function main() {
  const { value, error } = Joi.object({
    email: Joi.string().trim().lowercase().email().required(),
    password: Joi.string().min(12).required(),
  }).validate({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
  if (error || Buffer.byteLength(value.password || '', 'utf8') > 72) {
    throw new Error('Cần ADMIN_EMAIL hợp lệ và ADMIN_PASSWORD từ 12 ký tự đến 72 byte UTF-8.');
  }
  try {
    await mongoose.connect(process.env.DB_URI || 'mongodb://127.0.0.1:27017/ket_noi_hv_gv');
    await User.init();
    if (await User.exists({ email: value.email })) throw new Error('Email đã tồn tại. Không thay đổi tài khoản hiện có.');
    const user = await User.create({ email: value.email, password_hash: value.password,
      role: 'admin', email_verified: true, status: 'active' });
    console.log(`Đã tạo admin: ${user.email} (${user.id}).`);
  } finally {
    await mongoose.disconnect();
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
