const jwt = require('jsonwebtoken');
const { User, RefreshToken } = require('../models');
const ApiResponse = require('../utils/response.util');
async function authenticate(token) {
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'], audience: 'access' });
  } catch {
    return null;
  }
  const session = await RefreshToken.exists({
    _id: decoded.sid,
    user_id: decoded.id,
    revoked: false,
    expires_at: { $gt: new Date() },
  });
  if (!session) return null;
  return User.findOne({
    _id: decoded.id,
    session_version: decoded.version,
    email_verified: true,
    status: { $ne: 'locked' },
    deleted_at: null,
  });
}
async function verifyToken(req, res, next) {
  try {
    req.user = await authenticate(req.get('authorization')?.split(' ')[1]);
    if (!req.user) return ApiResponse.error(res, 'Vui lòng đăng nhập lại', 'UNAUTHORIZED', null, 401);
    next();
  } catch (error) {
    next(error);
  }
}
const checkRole =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user.role)
      ? next()
      : ApiResponse.error(res, 'Bạn không có quyền thực hiện thao tác này', 'FORBIDDEN', null, 403);
module.exports = { authenticate, verifyToken, checkRole };
