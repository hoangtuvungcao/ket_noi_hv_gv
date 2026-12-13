const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { production } = require('../config');
const { User, StudentProfile, TutorProfile, Center, OtpCode, RefreshToken } = require('../models');
const { endpoint, assert, transaction } = require('../utils/http');
const { digest } = require('../utils/crypto.util');
const mail = require('../utils/email.util');
const { account } = require('./user.controller');
const lifetime = 7 * 86400000;
const cookie = { httpOnly: true, secure: production, sameSite: 'strict', path: '/' };
const access = (user, session) =>
  jwt.sign(
    { id: user.id, sid: session.id, role: user.role, version: user.session_version },
    process.env.JWT_SECRET,
    { expiresIn: '15m', audience: 'access' },
  );
async function sendCode(user, type) {
  const code = String(crypto.randomInt(100000, 1000000));
  const filter = { email: user.email, type };
  const last = await OtpCode.findOne(filter);
  assert(
    !last || Date.now() - last.updated_at.getTime() > 60000,
    'Vui lòng đợi 60 giây trước khi yêu cầu mã mới.',
    429,
  );
  await OtpCode.findOneAndUpdate(
    filter,
    {
      user_id: user.id,
      otp_hash: digest(user.email + type + code),
      attempts: 0,
      expires_at: new Date(Date.now() + 300000),
    },
    { upsert: true },
  );
  const sent = await mail.sendOtpEmail(user.email, code, type);
  assert(sent, 'Không gửi được email. Vui lòng yêu cầu gửi lại mã.', 424);
}
async function consume({ email, otp }, type) {
  const filter = { email, type, attempts: { $lt: 5 }, expires_at: { $gt: new Date() } };
  const record = await OtpCode.findOneAndDelete({ ...filter, otp_hash: digest(email + type + otp) });
  if (!record) await OtpCode.updateOne(filter, { $inc: { attempts: 1 } });
  assert(record, 'Mã OTP không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.', 400, 'INVALID_OTP');
  return record.user_id;
}
async function revoke(user, req) {
  user.session_version++;
  user.failed_login_count = 0;
  user.lock_until = null;
  await user.save();
  await RefreshToken.updateMany({ user_id: user.id }, { revoked: true });
  req.app.get('io')?.in(user.id).disconnectSockets(true);
}
module.exports = {
  register: endpoint(async (req) => {
    const { email, phone, password, role } = req.body;
    const user = await transaction(async () => {
      const created = await User.create({
        email,
        phone,
        role,
        password_hash: password,
        agreed_at: new Date(),
      });
      const Profile = { student: StudentProfile, tutor: TutorProfile, center: Center }[role];
      await Profile.create({
        user_id: created.id,
        ...(role === 'center' ? { phone, name: 'Trung tâm mới' } : {}),
      });
      return created;
    });
    await sendCode(user, 'verify_email');
    return { userId: user.id, status: user.status };
  }, 201),
  resendOtp: endpoint(async (req) => {
    const user = await User.findOne({ email: req.body.email, deleted_at: null, email_verified: false });
    if (user) await sendCode(user, 'verify_email');
  }),
  verifyOtp: endpoint(async (req) => {
    const user = await User.findById(await consume(req.body, 'verify_email'));
    assert(user && !user.deleted_at && user.status !== 'locked', 'Tài khoản không khả dụng', 403);
    user.email_verified = true;
    if (user.role === 'student') user.status = 'active';
    await user.save();
    return { verified: true };
  }),
  login: endpoint(async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email, deleted_at: null }).select('+password_hash');
    assert(!user?.lock_until || user.lock_until <= new Date(), 'Vui lòng thử lại sau 15 phút.', 429);
    if (!user || !(await user.comparePassword(password))) {
      if (user) {
        const failed = await User.findByIdAndUpdate(
          user.id,
          { $inc: { failed_login_count: 1 } },
          { new: true },
        );
        if (failed.failed_login_count >= 5)
          await User.updateOne(
            { _id: user.id },
            { failed_login_count: 0, lock_until: new Date(Date.now() + 900000) },
          );
      }
      assert(false, 'Email hoặc mật khẩu chưa đúng.', 401);
    }
    assert(user.status !== 'locked', 'Tài khoản bị khóa.', 403);
    assert(user.email_verified, 'Hãy xác thực email trước khi đăng nhập.', 403, 'UNVERIFIED');
    await User.updateOne(
      { _id: user.id },
      { last_login: new Date(), failed_login_count: 0, lock_until: null },
    );
    const token = crypto.randomBytes(48).toString('base64url');
    const session = await RefreshToken.create({
      user_id: user.id,
      token_hash: digest(token),
      expires_at: new Date(Date.now() + lifetime),
    });
    res.cookie('refreshToken', token, { ...cookie, maxAge: lifetime });
    return { accessToken: access(user, session), user: await account(user) };
  }),
  refreshToken: endpoint(async (req) => {
    const token = req.cookies.refreshToken;
    const session =
      token &&
      (await RefreshToken.findOne({
        token_hash: digest(token),
        revoked: false,
        expires_at: { $gt: new Date() },
      }));
    const user =
      session &&
      (await User.findOne({
        _id: session.user_id,
        deleted_at: null,
        status: { $ne: 'locked' },
        email_verified: true,
      }));
    assert(user, 'Phiên đăng nhập đã hết hạn.', 401);
    return { accessToken: access(user, session) };
  }),
  logout: endpoint(async (req, res) => {
    const token = req.cookies.refreshToken;
    if (token) {
      const session = await RefreshToken.findOneAndUpdate(
        { token_hash: digest(token) },
        { revoked: true },
      );
      if (session) req.app.get('io')?.in(`session:${session.id}`).disconnectSockets(true);
    }
    res.clearCookie('refreshToken', cookie);
  }),
  forgotPassword: endpoint(async (req) => {
    const user = await User.findOne({
      email: req.body.email,
      deleted_at: null,
      email_verified: true,
      status: { $ne: 'locked' },
    });
    if (user) await sendCode(user, 'reset_password');
  }),
  resetPassword: endpoint(async (req, res) => {
    const id = await consume(req.body, 'reset_password');
    await transaction(async () => {
      const user = await User.findById(id);
      user.password_hash = req.body.newPassword;
      await revoke(user, req);
    });
    res.clearCookie('refreshToken', cookie);
  }),
  changePassword: endpoint(async (req, res) => {
    await transaction(async () => {
      const user = await User.findById(req.user.id).select('+password_hash');
      assert(await user.comparePassword(req.body.oldPassword), 'Mật khẩu hiện tại chưa đúng.', 400);
      user.password_hash = req.body.newPassword;
      await revoke(user, req);
    });
    res.clearCookie('refreshToken', cookie);
  }),
};
