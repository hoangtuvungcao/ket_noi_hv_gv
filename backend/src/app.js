/**
 * cấu hình ứng dụng express chính
 * thiết lập các middleware bảo mật, cors, phân tích json, cookie, rate limit
 * và gắn kết các tuyến đường api phiên bản 1 (/api/v1)
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const ApiResponse = require('./utils/response.util');
const routesV1 = require('./routes');
const { apiRateLimiter } = require('./middlewares/rateLimiter.middleware');
const { notFoundHandler, errorHandler } = require('./middlewares/error.middleware');

if (process.env.NODE_ENV === 'production') {
  const accessSecret = process.env.JWT_SECRET || '';
  const refreshSecret = process.env.JWT_REFRESH_SECRET || '';
  if (accessSecret.length < 32 || refreshSecret.length < 32 || accessSecret === refreshSecret) {
    throw new Error('Production cần JWT_SECRET và JWT_REFRESH_SECRET khác nhau, mỗi khóa ít nhất 32 ký tự.');
  }
  if (!process.env.CLIENT_URL || new URL(process.env.CLIENT_URL).protocol !== 'https:') {
    throw new Error('Production cần CLIENT_URL là địa chỉ HTTPS của frontend.');
  }
  require('./utils/crypto.util').getKey();
}

const app = express();

// 1. thiết lập bảo mật http headers với helmet
app.use(helmet());

// 2. cấu hình cors cho phép frontend gọi api và truyền nhận cookie an toàn
const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
app.use((req, res, next) => {
  if (req.headers.origin && req.headers.origin !== clientUrl) {
    return ApiResponse.error(res, 'nguồn truy cập không được phép', 'CORS_ORIGIN_DENIED', null, 403);
  }
  next();
});
app.use(
  cors({
    origin: clientUrl,
    credentials: true, // bắt buộc bật để trình duyệt gửi kèm httponly cookie
  })
);

// 3. phân tích dữ liệu json và urlencoded trong body
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 4. phân tích cookie từ request headers (để đọc refresh token)
app.use(cookieParser());

// 5. giới hạn tần suất gọi api chung để tránh nghẽn mạng
app.use('/api', apiRateLimiter);

// 6. khai báo đường dẫn api phiên bản 1 chính thức theo chuẩn mục 2.3 & 3.1
app.use('/api/v1', routesV1);

// hỗ trợ thêm alias đường dẫn ngắn /api để tương thích ngược
app.use('/api', routesV1);

// 7. xử lý các route không tồn tại (404)
app.use(notFoundHandler);

// 8. bộ xử lý lỗi tập trung toàn hệ thống (500)
app.use(errorHandler);

module.exports = app;
