/**
 * middleware xử lý lỗi tập trung và xử lý route không tồn tại (404)
 * tuân thủ bảo mật tầng 3 trong tài liệu đặc tả:
 * - không lộ vết lỗi hệ thống (stack trace) ra ngoài môi trường production
 * - chuẩn hóa định dạng trả về đồng nhất
 */

const ApiResponse = require('../utils/response.util');

/**
 * xử lý khi client gọi đến route không tồn tại (404)
 */
const notFoundHandler = (req, res, next) => {
  return ApiResponse.error(
    res,
    `đường dẫn [${req.method}] ${req.originalUrl} không tồn tại trên máy chủ`,
    'ROUTE_NOT_FOUND',
    null,
    404
  );
};

/**
 * bộ bắt lỗi tập trung (global error handler) cho toàn bộ ứng dụng express
 */
const errorHandler = (err, req, res, next) => {
  // Unique indexes là lớp kiểm tra cuối cùng nếu hai đăng ký xảy ra đồng thời.
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0];
    const code = field === 'phone' ? 'PHONE_ALREADY_EXISTS' : 'EMAIL_ALREADY_EXISTS';
    return ApiResponse.error(res, 'Email hoặc số điện thoại này đã được sử dụng', code, null, 409);
  }
  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) console.error('lỗi máy chủ chưa được xử lý (unhandled error):', err);
  const message = err.message || 'đã xảy ra lỗi máy chủ nội bộ, vui lòng thử lại sau';

  return res.status(statusCode).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_SERVER_ERROR',
      message: statusCode === 500 && process.env.NODE_ENV === 'production'
        ? 'lỗi máy chủ nội bộ, chúng tôi đang khắc phục'
        : message,
      ...(err.details ? { details: err.details } : {}),
      // chỉ hiển thị chi tiết stack trace khi chạy môi trường phát triển (development)
      stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
    },
  });
};

module.exports = {
  notFoundHandler,
  errorHandler,
};

