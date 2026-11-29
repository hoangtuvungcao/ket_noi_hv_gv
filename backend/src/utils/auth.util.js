const crypto = require('crypto');

const OTP_TTL_MS = 5 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const OTP_COOLDOWN_MS = 60 * 1000;

// Chỉ lưu dấu vân tay của OTP/token, không lưu giá trị có thể dùng để đăng nhập.
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

module.exports = {
  hashToken,
  OTP_TTL_MS,
  RESET_TOKEN_TTL_MS,
  MAX_OTP_ATTEMPTS,
  OTP_COOLDOWN_MS,
};
