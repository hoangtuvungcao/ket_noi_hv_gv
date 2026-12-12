const Joi = require('joi');
const ApiResponse = require('../utils/response.util');

const text = (max) => Joi.string().trim().max(max).allow('');
const common = {
  fullName: text(120),
  avatar: Joi.string().trim().max(1000).allow('').custom((value, helpers) => {
    if (!value || /^\/api\/v1\/avatars\/[a-f0-9-]+\.(png|jpg)$/.test(value)) return value;
    return helpers.error('avatar.invalid');
  }).messages({ 'avatar.invalid': 'Vui lòng tải ảnh đại diện bằng chức năng chọn ảnh.' }),
  dob: Joi.date().iso().max('now').allow(null, ''),
  gender: Joi.string().valid('male', 'female', 'other'),
};
const version = Joi.number().integer().min(0).required().messages({
  'any.required': 'Thiếu phiên bản hồ sơ. Vui lòng tải lại trang.',
});
const validate = (schema, source = 'body') => (req, res, next) => {
  const { value, error } = schema.validate(req[source], {
    abortEarly: false,
    messages: {
      'any.required': 'Vui lòng cung cấp thông tin này.',
      'any.only': 'Giá trị lựa chọn không hợp lệ.',
      'object.unknown': 'Trường này không được phép cập nhật.',
      'object.min': 'Vui lòng nhập thông tin cần cập nhật.',
      'string.base': 'Vui lòng nhập nội dung dạng văn bản.',
      'string.empty': 'Vui lòng nhập thông tin này.',
      'string.min': 'Nội dung cần ít nhất {#limit} ký tự.',
      'string.max': 'Nội dung không được vượt quá {#limit} ký tự.',
      'date.base': 'Ngày không hợp lệ.',
      'date.format': 'Vui lòng nhập ngày đúng định dạng.',
      'date.max': 'Ngày sinh không được nằm trong tương lai.',
      'number.base': 'Vui lòng nhập một số hợp lệ.',
      'number.integer': 'Vui lòng nhập số nguyên.',
      'number.min': 'Giá trị tối thiểu là {#limit}.',
      'number.max': 'Giá trị tối đa là {#limit}.',
      'array.base': 'Danh sách không hợp lệ.',
      'array.max': 'Danh sách không được vượt quá {#limit} mục.',
      'array.unique': 'Danh sách chứa nội dung trùng lặp.',
    },
  });
  if (error) {
    return ApiResponse.error(res, 'Thông tin chưa hợp lệ, vui lòng kiểm tra lại.', 'VALIDATION_ERROR',
      error.details.map((item) => ({ field: item.path.join('.'), message: item.message })), 400);
  }
  req[source] = value;
  next();
};

module.exports = {
  student: validate(Joi.object({
    ...common, gradeLevel: text(80), province: text(100), district: text(100),
    addressDetail: text(500), learningGoal: text(2000),
  }).min(1)),
  tutor: validate(Joi.object({
    ...common, version, university: text(200), major: text(150), degree: text(150),
    occupation: Joi.string().valid('student', 'teacher', 'other', ''),
    experienceYears: Joi.number().min(0).max(80), bio: text(5000),
    teachingMode: Joi.string().valid('online', 'offline', 'both'),
    teachingAreas: Joi.array().items(Joi.string().trim().min(1).max(120)).max(30).unique(),
    rateMin: Joi.number().min(0).max(100000000), rateMax: Joi.number().min(0).max(100000000),
  }).min(2)),
  upload: validate(Joi.object({
    version, type: Joi.string().valid('cccd', 'degree', 'student_card', 'certificate').required(),
  })),
  submit: validate(Joi.object({ version })),
  review: validate(Joi.object({
    version, action: Joi.string().valid('approve', 'reject').required(),
    reason: Joi.when('action', { is: 'reject', then: Joi.string().trim().min(5).max(2000).required(), otherwise: text(2000) }),
  })),
  list: validate(Joi.object({
    status: Joi.string().valid('pending', 'approved', 'rejected').default('pending'),
    page: Joi.number().integer().min(1).default(1), limit: Joi.number().integer().min(1).max(50).default(10),
    q: text(100),
  }), 'query'),
  objectId: (...fields) => (req, res, next) => {
    if (fields.some((field) => !/^[a-f0-9]{24}$/i.test(req.params[field] || ''))) {
      return ApiResponse.error(res, 'Không tìm thấy tài nguyên.', 'NOT_FOUND', null, 404);
    }
    next();
  },
};
