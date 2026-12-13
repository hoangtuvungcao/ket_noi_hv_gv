const Joi = require('joi');
const { validate } = require('../utils/http');
const email = Joi.string()
  .trim()
  .lowercase()
  .email({ tlds: { allow: false } })
  .max(254)
  .required();
const password = Joi.string().min(8).max(72, 'utf8').required();
const otp = Joi.string()
  .pattern(/^\d{6}$/)
  .required();
const check = (schema) => (req, res, next) => {
  req.body = validate(schema, req.body);
  next();
};
module.exports = {
  register: check({
    email,
    password,
    phone: Joi.string()
      .pattern(/^0[35789]\d{8}$/)
      .required(),
    role: Joi.string().valid('student', 'tutor', 'center').required(),
    agreeTerms: Joi.boolean().valid(true).required(),
  }),
  verifyOtp: check({ email, otp }),
  resendOtp: check({ email }),
  forgotPassword: check({ email }),
  login: check({ email, password }),
  resetPassword: check({ email, otp, newPassword: password }),
  changePassword: check({ oldPassword: password, newPassword: password }),
};
