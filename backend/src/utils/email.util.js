/** Gửi email xác thực và liên kết đặt lại mật khẩu bằng SMTP. */
const nodemailer = require('nodemailer');

let transporter = null;

const configurationError = () => {
  const error = new Error('Dịch vụ email chưa được cấu hình đầy đủ. Vui lòng thử lại sau.');
  error.statusCode = 503;
  error.code = 'EMAIL_SERVICE_UNAVAILABLE';
  return error;
};

const getTransporter = () => {
  if (Boolean(process.env.SMTP_USER) !== Boolean(process.env.SMTP_PASS)) {
    console.error('[SMTP] Cần cấu hình đồng thời SMTP_USER và SMTP_PASS. Với Gmail, SMTP_PASS phải là mật khẩu ứng dụng Google.');
    throw configurationError();
  }
  if ((process.env.SMTP_HOST || process.env.SMTP_USER)
    && /^smtp\.gmail\.com$/i.test(process.env.SMTP_HOST || 'smtp.gmail.com') && !process.env.SMTP_USER) {
    console.error('[SMTP] Gmail cần SMTP_USER là địa chỉ Gmail và SMTP_PASS là mật khẩu ứng dụng Google 16 ký tự. Không đặt SMTP_FROM thành địa chỉ giả.');
    throw configurationError();
  }
  if ((process.env.SMTP_HOST || process.env.SMTP_USER) && !(process.env.SMTP_FROM || process.env.SMTP_USER)) {
    console.error('[SMTP] SMTP relay cần SMTP_FROM.');
    throw configurationError();
  }
  if (!transporter && (process.env.SMTP_HOST || process.env.SMTP_USER)) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } } : {}),
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
  }
  return transporter;
};

const verifyEmailTransport = async () => {
  const smtp = getTransporter();
  if (!smtp) throw configurationError();
  try {
    await smtp.verify();
    return true;
  } catch (cause) {
    const codes = ['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'EDNS', 'ESOCKET'];
    const code = codes.includes(cause.code) ? cause.code : 'SMTP_ERROR';
    const responseCode = Number.isInteger(cause.responseCode) ? cause.responseCode : null;
    console.error('[SMTP] Kết nối SMTP thất bại:', { code, ...(responseCode ? { responseCode } : {}) });
    const error = new Error('Không thể kết nối dịch vụ email. Kiểm tra SMTP_USER, mật khẩu ứng dụng và kết nối mạng.');
    error.statusCode = 503;
    error.code = 'EMAIL_CONNECTION_FAILED';
    throw error;
  }
};

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

const deliver = async ({ toEmail, subject, text, html, developmentMessage }) => {
  const smtp = getTransporter();
  if (!smtp) {
    if (process.env.NODE_ENV === 'production') {
      const error = new Error('Chưa cấu hình dịch vụ gửi email. Vui lòng thử lại sau.');
      error.statusCode = 503;
      error.code = 'EMAIL_SERVICE_UNAVAILABLE';
      throw error;
    }
    console.info(`[EMAIL PHÁT TRIỂN] ${toEmail}: ${developmentMessage}`);
    return true;
  }
  try {
    const fromAddress = process.env.SMTP_FROM || process.env.SMTP_USER;
    if (!fromAddress) throw new Error('SMTP_FROM chưa được cấu hình.');
    await smtp.sendMail({
      from: { name: process.env.APP_NAME || 'Gia Sư Việt', address: fromAddress },
      to: toEmail,
      subject,
      text,
      html,
    });
    return true;
  } catch (cause) {
    // Không ghi token, mật khẩu SMTP hoặc nội dung thư vào log khi gửi thất bại.
    const codes = ['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'EDNS', 'ESOCKET', 'EENVELOPE', 'EMESSAGE'];
    const code = codes.includes(cause.code) ? cause.code : 'SMTP_ERROR';
    const responseCode = Number.isInteger(cause.responseCode) ? cause.responseCode : null;
    console.error('[SMTP] Gửi email thất bại:', { code, ...(responseCode ? { responseCode } : {}) });
    const error = new Error('Không thể gửi email lúc này. Vui lòng thử lại sau.');
    error.statusCode = 503;
    error.code = 'EMAIL_DELIVERY_FAILED';
    throw error;
  }
};

const sendOtpEmail = async (toEmail, otp) => deliver({
  toEmail,
  subject: '[Gia Sư Việt] Mã xác thực email',
  text: `Mã xác thực email của bạn: ${otp}. Mã có hiệu lực 5 phút. Không chia sẻ mã này với bất kỳ ai.`,
  html: `<div style="font-family:Arial,sans-serif;max-width:500px;margin:auto"><h2>Gia Sư Việt</h2><p>Mã xác thực email của bạn:</p><p style="font-size:32px;letter-spacing:6px;font-weight:bold">${escapeHtml(otp)}</p><p>Mã có hiệu lực <strong>5 phút</strong>. Không chia sẻ mã với bất kỳ ai.</p></div>`,
  developmentMessage: `MÃ OTP: ${otp} (hiệu lực 5 phút)`,
});

const sendPasswordResetEmail = async (toEmail, resetUrl) => deliver({
  toEmail,
  subject: '[Gia Sư Việt] Đặt lại mật khẩu',
  text: `Bạn đã yêu cầu đặt lại mật khẩu. Mở liên kết sau trong 15 phút: ${resetUrl}\nLiên kết chỉ dùng một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.`,
  html: `<div style="font-family:Arial,sans-serif;max-width:500px;margin:auto"><h2>Gia Sư Việt</h2><p>Bạn đã yêu cầu đặt lại mật khẩu.</p><p><a href="${escapeHtml(resetUrl)}">Đặt lại mật khẩu</a></p><p>Liên kết có hiệu lực <strong>15 phút</strong> và chỉ dùng một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p></div>`,
  developmentMessage: `LIÊN KẾT ĐẶT LẠI MẬT KHẨU: ${resetUrl} (hiệu lực 15 phút)`,
});

module.exports = { sendOtpEmail, sendPasswordResetEmail, verifyEmailTransport };
