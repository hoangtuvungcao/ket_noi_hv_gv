const crypto = require('node:crypto');
function encrypt(text) {
  if (!text) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(process.env.ENCRYPTION_KEY), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString('hex')).join(':');
}
function decrypt(text) {
  if (!text) return '';
  const parts = text.split(':').map((part) => Buffer.from(part, 'hex'));
  const legacy = parts.length === 2;
  const decipher = crypto.createDecipheriv(
    legacy ? 'aes-256-cbc' : 'aes-256-gcm',
    Buffer.from(process.env.ENCRYPTION_KEY),
    parts[0],
  );
  if (!legacy) decipher.setAuthTag(parts[1]);
  return Buffer.concat([decipher.update(parts.at(-1)), decipher.final()]).toString();
}
const maskPhone = (phone) => (phone ? `${phone.slice(0, 2)}******${phone.slice(-2)}` : '');
const maskIdCard = (number) => (number ? '******' + number.slice(-4) : '');
const maskEmail = (email) => email.replace(/^(.{1,2})[^@]*@/, '$1***@');
const digest = (value) =>
  crypto.createHmac('sha256', process.env.JWT_REFRESH_SECRET).update(value).digest('hex');
module.exports = { encrypt, decrypt, maskPhone, maskIdCard, maskEmail, digest };
