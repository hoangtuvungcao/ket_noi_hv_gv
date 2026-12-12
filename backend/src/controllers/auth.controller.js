/** Luồng tài khoản US01, US02: OTP, JWT và quản lý phiên đăng nhập. */
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { User, StudentProfile, TutorProfile, OtpCode, RefreshToken } = require('../models');
const ApiResponse = require('../utils/response.util');
const { sendOtpEmail, sendPasswordResetEmail } = require('../utils/email.util');
const {
  hashToken, OTP_TTL_MS, RESET_TOKEN_TTL_MS, MAX_OTP_ATTEMPTS, OTP_COOLDOWN_MS,
} = require('../utils/auth.util');

const REFRESH_TOKEN_EXPIRY_DAYS = 7;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const forgotPasswordMessage = 'Nếu email tồn tại trong hệ thống, bạn sẽ nhận được liên kết đặt lại mật khẩu.';

const generateAccessToken = (user) => jwt.sign(
  { id: user._id, role: user.role, version: user.auth_version || 0 },
  process.env.JWT_SECRET || 'jwt_access_secret_key_sprint_1_dev',
  { expiresIn: '15m', algorithm: 'HS256' }
);

const generateRefreshToken = (user) => jwt.sign(
  { id: user._id, version: user.auth_version || 0 },
  process.env.JWT_REFRESH_SECRET || 'jwt_refresh_secret_key_sprint_1_dev',
  { expiresIn: `${REFRESH_TOKEN_EXPIRY_DAYS}d`, jwtid: crypto.randomUUID(), algorithm: 'HS256' }
);

const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
  path: '/',
});

const saveEmailOtp = async (user) => {
  const otp = crypto.randomInt(100000, 1000000).toString();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);
  await OtpCode.deleteMany({ email: user.email, type: 'verify_email' });
  await OtpCode.create({
    user_id: user._id,
    email: user.email,
    otp_hash: hashToken(otp),
    type: 'verify_email',
    expires_at: expiresAt,
  });
  await sendOtpEmail(user.email, otp, 'verify_email');
  return expiresAt;
};

const accountUnavailable = (user) => !user || Boolean(user.deleted_at) || user.status === 'locked'
  || !User.schema.path('role').enumValues.includes(user.role);

const authController = {
  register: async (req, res, next) => {
    try {
      const { email, phone, password, role } = req.body;
      if (await User.findOne({ email })) {
        return ApiResponse.error(res, 'Địa chỉ email này đã được sử dụng.', 'EMAIL_ALREADY_EXISTS', null, 409);
      }
      if (await User.findOne({ phone })) {
        return ApiResponse.error(res, 'Số điện thoại này đã được sử dụng.', 'PHONE_ALREADY_EXISTS', null, 409);
      }

      const user = await User.create({ email, phone, password_hash: password, role, status: 'pending' });
      if (role === 'student') await StudentProfile.create({ user_id: user._id });
      else if (role === 'tutor') await TutorProfile.create({ user_id: user._id });

      const expiresAt = await saveEmailOtp(user);
      return ApiResponse.success(res, 'Đăng ký thành công! Vui lòng kiểm tra email để lấy mã xác thực.', {
        userId: user._id, status: user.status, expiresAt,
      }, 201);
    } catch (error) {
      if (error.code === 11000) {
        const phoneDuplicate = Boolean(error.keyPattern?.phone);
        return ApiResponse.error(res, phoneDuplicate ? 'Số điện thoại này đã được sử dụng.' : 'Địa chỉ email này đã được sử dụng.',
          phoneDuplicate ? 'PHONE_ALREADY_EXISTS' : 'EMAIL_ALREADY_EXISTS', null, 409);
      }
      next(error);
    }
  },

  verifyOtp: async (req, res, next) => {
    try {
      const { email, otp } = req.body;
      const record = await OtpCode.findOne({
        email, type: 'verify_email', expires_at: { $gt: new Date() }, attempts: { $lt: MAX_OTP_ATTEMPTS },
      });
      if (!record) {
        return ApiResponse.error(res, 'Mã OTP không hợp lệ, đã hết hạn hoặc đã nhập sai quá nhiều lần.', 'INVALID_OTP', null, 400);
      }
      if (record.otp_hash !== hashToken(otp)) {
        await OtpCode.updateOne({ _id: record._id, attempts: { $lt: MAX_OTP_ATTEMPTS } }, { $inc: { attempts: 1 } });
        return ApiResponse.error(res, 'Mã OTP không chính xác hoặc đã hết hạn.', 'INVALID_OTP', null, 400);
      }
      const user = await User.findById(record.user_id);
      if (accountUnavailable(user)) {
        return ApiResponse.error(res, 'Tài khoản không tồn tại hoặc đã bị khóa.', 'ACCOUNT_UNAVAILABLE', null, 403);
      }
      const consumed = await OtpCode.findOneAndDelete({
        _id: record._id, otp_hash: hashToken(otp), attempts: { $lt: MAX_OTP_ATTEMPTS }, expires_at: { $gt: new Date() },
      });
      if (!consumed) {
        return ApiResponse.error(res, 'Mã OTP đã được sử dụng hoặc đã hết hạn.', 'INVALID_OTP', null, 400);
      }
      user.email_verified = true;
      if (user.role === 'student') user.status = 'active';
      await user.save();
      return ApiResponse.success(res, 'Xác thực tài khoản thành công.', { verified: true });
    } catch (error) { next(error); }
  },

  resendOtp: async (req, res, next) => {
    try {
      const { email } = req.body;
      const user = await User.findOne({ email });
      if (!user || user.deleted_at) {
        return ApiResponse.error(res, 'Địa chỉ email chưa được đăng ký.', 'USER_NOT_FOUND', null, 404);
      }
      if (!User.schema.path('role').enumValues.includes(user.role)) {
        return ApiResponse.error(res, 'Vai trò tài khoản không còn được hỗ trợ.', 'ACCOUNT_UNAVAILABLE', null, 403);
      }
      if (user.status === 'locked') {
        return ApiResponse.error(res, 'Tài khoản đã bị khóa.', 'ACCOUNT_LOCKED', null, 403);
      }
      if (user.email_verified) {
        return ApiResponse.error(res, 'Tài khoản đã được xác thực email.', 'ALREADY_VERIFIED', null, 400);
      }
      const previous = await OtpCode.findOne({ email, type: 'verify_email' }).sort({ created_at: -1 });
      if (previous && Date.now() - previous.created_at.getTime() < OTP_COOLDOWN_MS) {
        return ApiResponse.error(res, 'Vui lòng đợi 60 giây trước khi yêu cầu mã OTP mới.', 'OTP_COOLDOWN', null, 429);
      }
      const expiresAt = await saveEmailOtp(user);
      return ApiResponse.success(res, 'Đã gửi mã OTP mới đến email của bạn.', { message: 'Gửi lại thành công.', expiresAt });
    } catch (error) { next(error); }
  },

  login: async (req, res, next) => {
    try {
      const { email, password } = req.body;
      const user = await User.findOne({ email }).select('+password_hash');
      if (!user || user.deleted_at) {
        return ApiResponse.error(res, 'Email hoặc mật khẩu không chính xác.', 'INVALID_CREDENTIALS', null, 401);
      }
      if (!User.schema.path('role').enumValues.includes(user.role)) {
        return ApiResponse.error(res, 'Vai trò tài khoản không còn được hỗ trợ.', 'ACCOUNT_UNAVAILABLE', null, 403);
      }
      if (user.status === 'locked') {
        return ApiResponse.error(res, 'Tài khoản đã bị khóa. Vui lòng liên hệ ban quản trị.', 'ACCOUNT_LOCKED', null, 403);
      }
      if (user.locked_until && user.locked_until.getTime() > Date.now()) {
        return ApiResponse.error(res, 'Tài khoản tạm khóa do nhập sai mật khẩu. Vui lòng thử lại sau 15 phút.', 'ACCOUNT_TEMPORARILY_LOCKED', null, 403);
      }
      if (user.locked_until) {
        // Chỉ yêu cầu đầu tiên gặp khóa đã hết hạn được đặt lại bộ đếm.
        await User.updateOne(
          { _id: user._id, locked_until: { $lte: new Date() } },
          { $set: { failed_login_count: 0, locked_until: null } }
        );
        user.failed_login_count = 0;
        user.locked_until = null;
      }
      if (!(await user.comparePassword(password))) {
        // $inc tránh mất lượt sai khi nhiều yêu cầu đăng nhập đến cùng lúc.
        const failedUser = await User.findOneAndUpdate(
          { _id: user._id }, { $inc: { failed_login_count: 1 } }, { new: true }
        );
        const temporarilyLocked = failedUser && failedUser.failed_login_count >= 5;
        if (temporarilyLocked) {
          await User.updateOne({ _id: user._id }, { $set: { locked_until: new Date(Date.now() + LOGIN_LOCK_MS) } });
        }
        return ApiResponse.error(res,
          temporarilyLocked ? 'Bạn đã nhập sai 5 lần. Tài khoản tạm khóa trong 15 phút.' : 'Email hoặc mật khẩu không chính xác.',
          temporarilyLocked ? 'ACCOUNT_TEMPORARILY_LOCKED' : 'INVALID_CREDENTIALS', null, temporarilyLocked ? 403 : 401);
      }
      if (!user.email_verified) {
        return ApiResponse.error(res, 'Vui lòng xác thực email trước khi đăng nhập.', 'EMAIL_NOT_VERIFIED', null, 403);
      }

      user.failed_login_count = 0;
      user.locked_until = null;
      user.last_login = new Date();
      await user.save();

      let profile = null;
      if (user.role === 'student') profile = await StudentProfile.findOne({ user_id: user._id });
      else if (user.role === 'tutor') profile = await TutorProfile.findOne({ user_id: user._id });
      const fullName = user.role === 'admin' ? 'Quản trị viên' : (profile?.full_name || user.email.split('@')[0]);

      const accessToken = generateAccessToken(user);
      const refreshToken = generateRefreshToken(user);
      await RefreshToken.create({
        user_id: user._id, token_hash: hashToken(refreshToken),
        expires_at: new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000),
      });
      res.cookie('refreshToken', refreshToken, {
        ...cookieOptions(), maxAge: REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
      });
      return ApiResponse.success(res, 'Đăng nhập thành công.', {
        accessToken,
        user: {
          id: user._id, role: user.role, email: user.email, fullName,
          avatar: profile?.avatar || '', status: user.status, email_verified: user.email_verified,
        },
      });
    } catch (error) { next(error); }
  },

  refreshToken: async (req, res, next) => {
    try {
      const token = req.cookies?.refreshToken;
      if (!token) {
        return ApiResponse.error(res, 'Vui lòng đăng nhập lại.', 'NO_REFRESH_TOKEN', null, 401);
      }
      let decoded;
      try {
        decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET || 'jwt_refresh_secret_key_sprint_1_dev', { algorithms: ['HS256'] });
      } catch {
        return ApiResponse.error(res, 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.', 'INVALID_REFRESH_TOKEN', null, 401);
      }
      const storedToken = await RefreshToken.findOne({
        token_hash: hashToken(token), user_id: decoded.id, revoked: false, expires_at: { $gt: new Date() },
      });
      if (!storedToken) {
        return ApiResponse.error(res, 'Phiên đăng nhập đã bị thu hồi hoặc không hợp lệ.', 'INVALID_REFRESH_TOKEN', null, 401);
      }
      const user = await User.findById(decoded.id);
      if (accountUnavailable(user) || !user.email_verified || decoded.version !== (user.auth_version || 0)) {
        return ApiResponse.error(res, 'Tài khoản hoặc phiên đăng nhập không còn khả dụng.', 'ACCOUNT_UNAVAILABLE', null, 403);
      }
      return ApiResponse.success(res, 'Làm mới phiên đăng nhập thành công.', { accessToken: generateAccessToken(user) });
    } catch (error) { next(error); }
  },

  logout: async (req, res, next) => {
    try {
      const token = req.cookies?.refreshToken;
      if (token) await RefreshToken.updateOne({ token_hash: hashToken(token) }, { revoked: true });
      res.clearCookie('refreshToken', cookieOptions());
      return ApiResponse.success(res, 'Đăng xuất thành công.', { message: 'Đã kết thúc phiên làm việc.' });
    } catch (error) { next(error); }
  },

  logoutAll: async (req, res, next) => {
    try {
      await User.updateOne({ _id: req.user.id }, { $inc: { auth_version: 1 } });
      await RefreshToken.updateMany({ user_id: req.user.id }, { revoked: true });
      res.clearCookie('refreshToken', cookieOptions());
      return ApiResponse.success(res, 'Đã đăng xuất khỏi mọi thiết bị.');
    } catch (error) { next(error); }
  },

  forgotPassword: async (req, res, next) => {
    try {
      const { email } = req.body;
      const user = await User.findOne({ email });
      if (accountUnavailable(user)) return ApiResponse.success(res, forgotPasswordMessage);

      const previous = await OtpCode.findOne({ email, type: 'reset_password' }).sort({ created_at: -1 });
      if (previous && Date.now() - previous.created_at.getTime() < OTP_COOLDOWN_MS) {
        return ApiResponse.success(res, forgotPasswordMessage);
      }
      const token = crypto.randomBytes(32).toString('hex');
      await OtpCode.deleteMany({ email, type: 'reset_password' });
      await OtpCode.create({
        user_id: user._id, email, otp_hash: hashToken(token), type: 'reset_password',
        expires_at: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      });
      const resetUrl = new URL('/reset-password', process.env.CLIENT_URL || 'http://localhost:5173');
      resetUrl.searchParams.set('token', token);
      await sendPasswordResetEmail(email, resetUrl.toString());
      return ApiResponse.success(res, forgotPasswordMessage);
    } catch (error) { next(error); }
  },

  resetPassword: async (req, res, next) => {
    try {
      const { token, newPassword } = req.body;
      const record = await OtpCode.findOneAndDelete({
        otp_hash: hashToken(token), type: 'reset_password', expires_at: { $gt: new Date() },
      });
      if (!record) {
        return ApiResponse.error(res, 'Liên kết đặt lại mật khẩu không hợp lệ, đã hết hạn hoặc đã sử dụng.', 'INVALID_RESET_TOKEN', null, 400);
      }
      const user = await User.findById(record.user_id);
      if (accountUnavailable(user)) {
        return ApiResponse.error(res, 'Tài khoản không còn khả dụng.', 'ACCOUNT_UNAVAILABLE', null, 403);
      }
      user.password_hash = newPassword;
      user.failed_login_count = 0;
      user.locked_until = null;
      user.$inc('auth_version', 1);
      await user.save();
      await RefreshToken.updateMany({ user_id: user._id }, { revoked: true });
      res.clearCookie('refreshToken', cookieOptions());
      return ApiResponse.success(res, 'Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới.');
    } catch (error) { next(error); }
  },

  changePassword: async (req, res, next) => {
    try {
      const { oldPassword, newPassword } = req.body;
      const user = await User.findById(req.user.id).select('+password_hash');
      if (accountUnavailable(user)) {
        return ApiResponse.error(res, 'Tài khoản không còn khả dụng.', 'ACCOUNT_UNAVAILABLE', null, 403);
      }
      if (!(await user.comparePassword(oldPassword))) {
        return ApiResponse.error(res, 'Mật khẩu hiện tại không đúng.', 'INCORRECT_PASSWORD', null, 400);
      }
      user.password_hash = newPassword;
      user.$inc('auth_version', 1);
      await user.save();
      await RefreshToken.updateMany({ user_id: user._id }, { revoked: true });
      await OtpCode.deleteMany({ user_id: user._id, type: 'reset_password' });
      res.clearCookie('refreshToken', cookieOptions());
      return ApiResponse.success(res, 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại.');
    } catch (error) { next(error); }
  },
};

module.exports = authController;
