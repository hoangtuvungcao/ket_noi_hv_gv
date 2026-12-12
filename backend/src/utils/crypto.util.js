/** AES-256-GCM cho dữ liệu nhạy cảm. Lỗi mã hóa luôn dừng thao tác lưu. */
const crypto = require('crypto');

const cryptoError = () => Object.assign(new Error('Không thể xử lý dữ liệu đã mã hóa.'), { statusCode: 500, code: 'CRYPTO_ERROR' });
const getKey = () => {
  const value = process.env.ENCRYPTION_KEY || (process.env.NODE_ENV === 'production' ? '' : '12345678901234567890123456789012');
  const key = Buffer.from(value, 'utf8');
  if (key.length !== 32) throw cryptoError();
  return key;
};
const encryptBuffer = (buffer) => {
  try {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
    const content = Buffer.concat([cipher.update(buffer), cipher.final()]);
    return Buffer.from(`gcm:${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${content.toString('hex')}`, 'utf8');
  } catch { throw cryptoError(); }
};
const decryptBuffer = (buffer) => {
  try {
    const encoded = buffer.toString('utf8');
    if (!/^gcm:[a-f0-9]{24}:[a-f0-9]{32}:(?:[a-f0-9]{2})*$/.test(encoded)) throw cryptoError();
    const [, iv, tag, content] = encoded.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(iv, 'hex'));
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(content, 'hex')), decipher.final()]);
  } catch { throw cryptoError(); }
};
const encrypt = (value) => value === '' || value == null ? value : encryptBuffer(Buffer.from(String(value), 'utf8')).toString('utf8');
const decrypt = (value) => {
  if (value === '' || value == null) return value;
  if (value.startsWith('gcm:')) return decryptBuffer(Buffer.from(value, 'utf8')).toString('utf8');
  // Đọc dữ liệu AES-CBC đã mã hóa bằng phiên bản trước; các lần ghi mới dùng GCM.
  try {
    if (!/^[a-f0-9]{32}:(?:[a-f0-9]{32})+$/.test(value)) throw cryptoError();
    const [iv, content] = value.split(':');
    const decipher = crypto.createDecipheriv('aes-256-cbc', getKey(), Buffer.from(iv, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(content, 'hex')), decipher.final()]).toString('utf8');
  } catch { throw cryptoError(); }
};
const maskPhone = (phone) => !phone || typeof phone !== 'string' ? '' : phone.length <= 4 ? '***' : `${phone.slice(0, 2)}******${phone.slice(-2)}`;
const maskEmail = (email) => {
  if (!email || !email.includes('@')) return email;
  const [name, domain] = email.split('@');
  return `${name.slice(0, 2)}***@${domain}`;
};
const maskIdCard = (value) => !value || typeof value !== 'string' ? '' : `******${value.slice(-4)}`;
module.exports = { encrypt, decrypt, encryptBuffer, decryptBuffer, getKey, maskPhone, maskEmail, maskIdCard };
