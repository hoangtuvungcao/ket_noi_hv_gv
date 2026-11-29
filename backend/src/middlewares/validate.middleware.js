/** Kiểm tra và chuẩn hóa dữ liệu cho các API tài khoản (mục 3.3.a). */
const Joi = require('joi');
const ApiResponse = require('../utils/response.util');

const email = Joi.string().trim().lowercase().email().required().messages({
  'string.empty': 'Vui lòng nhập địa chỉ email',
  'string.email': 'Địa chỉ email không đúng định dạng',
  'any.required': 'Email là bắt buộc',
});

// Bcrypt chỉ sử dụng 72 byte đầu tiên; từ chối mật khẩu bị cắt ngầm.
const password = Joi.string().min(8).custom((value, helpers) => {
  return Buffer.byteLength(value, 'utf8') <= 72 ? value : helpers.error('password.tooLong');
}).required().messages({
  'string.empty': 'Vui lòng nhập mật khẩu',
  'string.min': 'Mật khẩu cần có ít nhất 8 ký tự',
  'password.tooLong': 'Mật khẩu không được vượt quá 72 byte UTF-8',
  'any.required': 'Mật khẩu là bắt buộc',
});

const validate = (fields) => (req, res, next) => {
  const { error, value } = Joi.object(fields).validate(req.body, {
    abortEarly: false,
    stripUnknown: true,
  });
  if (error) {
    const details = error.details.map((detail) => ({
      field: detail.path.join('.'),
      message: detail.message.replace(/['"]/g, ''),
    }));
    return ApiResponse.error(res, 'Thông tin chưa hợp lệ, vui lòng kiểm tra lại.', 'VALIDATION_ERROR', details, 400);
  }
  req.body = value;
  next();
};

module.exports = {
  register: validate({
    email,
    phone: Joi.string().trim().pattern(/^0[35789][0-9]{8}$/).required()

      .messages({
        'string.empty': 'Vui lòng nhập số điện thoại',
        'string.pattern.base': 'Số điện thoại không hợp lệ (gồm 10 số, ví dụ 0912345678)',
        'any.required': 'Số điện thoại là bắt buộc',
      }),
    password,
    role: Joi.string().valid('student', 'tutor', 'center').required().messages({
      'any.only': 'Vai trò không hợp lệ (chỉ chấp nhận: học viên, gia sư, trung tâm)',
      'any.required': 'Vui lòng chọn vai trò',
    }),
    agreeTerms: Joi.boolean().strict().valid(true).required().messages({
      'any.only': 'Bạn cần đồng ý điều khoản và việc xử lý dữ liệu cá nhân',
      'any.required': 'Bạn cần đồng ý điều khoản và việc xử lý dữ liệu cá nhân',
    }),
  }),
  verifyOtp: validate({
    email,
    otp: Joi.string().pattern(/^[0-9]{6}$/).required().messages({
      'string.empty': 'Vui lòng nhập mã OTP',
      'string.pattern.base': 'Mã OTP gồm đúng 6 chữ số',
      'any.required': 'Mã OTP là bắt buộc',
    }),
  }),
  resendOtp: validate({ email }),
  login: validate({
    email,
    password: Joi.string().required().messages({
      'string.empty': 'Vui lòng nhập mật khẩu',
      'any.required': 'Mật khẩu là bắt buộc',
    }),
  }),
  forgotPassword: validate({ email }),
  resetPassword: validate({
    token: Joi.string().pattern(/^[a-f0-9]{64}$/).required().messages({
      'string.pattern.base': 'Liên kết đặt lại mật khẩu không hợp lệ',
      'string.empty': 'Vui lòng mở liên kết đặt lại mật khẩu trong email',
      'any.required': 'Thiếu token đặt lại mật khẩu',
    }),
    newPassword: password,
  }),
  changePassword: validate({
    oldPassword: Joi.string().required().messages({
      'string.empty': 'Vui lòng nhập mật khẩu hiện tại',
      'any.required': 'Mật khẩu hiện tại là bắt buộc',
    }),
    newPassword: password.invalid(Joi.ref('oldPassword')).messages({
      'any.invalid': 'Mật khẩu mới phải khác mật khẩu hiện tại',
    }),
  }),
};
