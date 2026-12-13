const Joi = require('joi');
const mongoose = require('mongoose');
const { AuditLog, Notification } = require('../models');
const ApiResponse = require('./response.util');
const { verifyToken, checkRole } = require('../middlewares/auth.middleware');
const oid = Joi.string().hex().length(24).required();
const text = (length = 160) => Joi.string().trim().max(length).allow('');
const required = (length = 160) => Joi.string().trim().max(length).required();
const money = Joi.number().integer().min(1).max(1000000000);
const mode = Joi.string().valid('both', 'online', 'offline');
function assert(condition, message = 'Không tìm thấy dữ liệu', status = 404, code = 'REQUEST_ERROR') {
  if (!condition) throw Object.assign(new Error(message), { statusCode: status, code });
}
function validate(schema, input) {
  const { error, value } = Joi.compile(schema).required().validate(input, { abortEarly: false });
  if (error) {
    const details = error.details.map((issue) => ({
      field: issue.path.join('.'),
      message: 'Giá trị thiếu hoặc không hợp lệ',
    }));
    throw Object.assign(new Error(`Kiểm tra lại thông tin: ${details[0].field}`), {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      details,
    });
  }
  return value;
}
const endpoint =
  (handler, status = 200) =>
  async (req, res, next) => {
    try {
      if (req.params.id) validate(oid, req.params.id);
      const data = await handler(req, res);
      if (!res.headersSent) ApiResponse.success(res, 'Thành công', data, status);
    } catch (error) {
      next(error);
    }
  };
const guard = (...roles) => [verifyToken, checkRole(...roles)];
const transaction = (task) => mongoose.connection.transaction(task);
const snake = (object) =>
  Object.fromEntries(
    Object.entries(object).map(([key, value]) => [
      key.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase()),
      value,
    ]),
  );
function present(record) {
  if (!record) return null;
  return Object.fromEntries(
    Object.entries(record.toObject?.() || record)
      .filter(([key]) => !['__v', 'file_key', 'license_file_key', 'password_hash'].includes(key))
      .map(([key, val]) => [
        key === '_id' ? 'id' : key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()),
        val,
      ]),
  );
}
const paging = {
  page: Joi.number().integer().min(1).max(100000).default(1),
  limit: Joi.number().integer().min(1).max(50).default(12),
};
async function paginate(Model, filter, { page, limit }, sort = { created_at: -1 }, populate) {
  const query = Model.find(filter)
    .sort({ ...sort, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit);
  if (populate) query.populate(populate);
  const [items, total] = await Promise.all([query.lean(), Model.countDocuments(filter)]);
  return { items, total, page, limit };
}
const regex = (value) => new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
function checkPublic(...fields) {
  assert(
    !/(?:\d[. ()-]*){9,}|@|https?:|www\.|zalo\b|telegram\b|cá cược|đánh bạc|lô đề|vay nóng|chuyển khoản trước/i.test(
      fields.flat().filter(Boolean).join(' '),
    ),
    'Không đăng liên hệ cá nhân, liên kết hay nội dung quảng cáo bị cấm.',
    400,
  );
}
function audit(req, action, targetType, id, reason = '') {
  return AuditLog.create({
    actor_id: req.user.id,
    action,
    target_type: targetType,
    target_id: String(id),
    reason,
    ip: req.ip,
    user_agent: req.get('user-agent')?.slice(0, 250),
  });
}
async function notify(req, userId, type, content, link) {
  const note = await Notification.create({ user_id: userId, type, content, link });
  req.app.get('io')?.to(String(userId)).emit('notification', present(note));
}
module.exports = {
  oid,
  text,
  required,
  money,
  mode,
  assert,
  validate,
  endpoint,
  guard,
  transaction,
  snake,
  present,
  paging,
  paginate,
  regex,
  checkPublic,
  audit,
  notify,
};
