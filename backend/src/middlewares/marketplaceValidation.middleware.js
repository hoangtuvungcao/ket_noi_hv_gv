const Joi = require('joi');
const ApiResponse = require('../utils/response.util');

const id = Joi.string().hex().length(24);
const text = (max) => Joi.string().trim().max(max);
const optionalText = (max) => text(max).allow('').default('');
const money = Joi.number().integer().min(0).max(100000000);
const version = Joi.number().integer().min(0).required();
const paging = {
  page: Joi.number().integer().min(1).max(10000).default(1),
  limit: Joi.number().integer().min(1).max(50).default(12),
};
const modes = Joi.string().valid('online', 'offline', 'both');
const statuses = ['pending_review', 'open', 'rejected', 'closed', 'cancelled'];
const requestFields = {
  subjectId: id.required(), level: text(80).required(), currentLevelDesc: optionalText(1500),
  mode: modes.required(), province: text(100).required(), district: text(100).required(),
  budget: money.required(), sessionsPerWeek: Joi.number().integer().min(1).max(14).required(),
  preferredSchedule: optionalText(500), tutorGenderPref: Joi.string().valid('male', 'female', 'any').default('any'),
  description: text(5000).min(10).required(),
};
const queryFields = {
  ...paging, subject: id, level: text(80), province: text(100), district: text(100), mode: modes, q: text(100),
};
const validate = (schema, source = 'body') => (req, res, next) => {
  const { value, error } = schema.validate(req[source], { abortEarly: false });
  if (error) return ApiResponse.error(res, 'Thông tin chưa hợp lệ, vui lòng kiểm tra lại.', 'VALIDATION_ERROR',
    error.details.map((item) => ({ field: item.path.join('.'), message: item.message })), 400);
  req[source] = value;
  next();
};
module.exports = {
  create: validate(Joi.object(requestFields)),
  update: validate(Joi.object({ ...requestFields, version })),
  remove: validate(Joi.object({ version })),
  requests: validate(Joi.object({ ...queryFields, budgetMin: money, budgetMax: money.min(Joi.ref('budgetMin', { adjust: (v) => v ?? 0 })),
    sort: Joi.string().valid('-createdAt', 'budget', '-budget').default('-createdAt') }), 'query'),
  tutors: validate(Joi.object({ ...queryFields, priceMin: money,
    priceMax: money.min(Joi.ref('priceMin', { adjust: (v) => v ?? 0 })), gender: Joi.string().valid('male', 'female', 'other'),
    minRating: Joi.number().min(0).max(5), sort: Joi.string().valid('-createdAt', 'price', '-price', '-rating').default('-createdAt') }), 'query'),
  mine: validate(Joi.object({ ...paging, status: Joi.string().valid(...statuses) }), 'query'),
  posts: validate(Joi.object({ ...paging, type: Joi.string().valid('request').default('request'),
    status: Joi.string().valid(...statuses).default('pending_review'), q: text(100) }), 'query'),
  review: validate(Joi.object({ version, action: Joi.string().valid('approve', 'reject').required(),
    reason: Joi.when('action', { is: 'reject', then: text(2000).min(5).required(), otherwise: optionalText(2000) }) })),
  subjects: validate(Joi.object({ version, subjects: Joi.array().items(Joi.object({
    subjectId: id.required(), level: text(80).required(), pricePerSession: money.required(),
  })).max(30).unique((a, b) => a.subjectId === b.subjectId && a.level.toLowerCase() === b.level.toLowerCase()).required() })),
  availability: validate(Joi.object({ version, availability: Joi.array().items(Joi.object({
    dayOfWeek: Joi.number().integer().min(2).max(8).required(),
    startTime: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
    endTime: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
  })).max(50).required() })),
};
