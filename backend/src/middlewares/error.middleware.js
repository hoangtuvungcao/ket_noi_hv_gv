const api = require('../utils/response.util');
function notFoundHandler(req, res) {
  return api.error(res, 'Không tìm thấy trang', 'NOT_FOUND', null, 404);
}
function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error.code === 11000)
    return api.error(res, 'Dữ liệu đã tồn tại. Vui lòng kiểm tra lại.', 'CONFLICT', null, 409);
  if (error.name === 'MulterError')
    return api.error(res, 'Tệp không hợp lệ hoặc vượt quá 5 MB', 'INVALID_FILE', null, 400);
  if (
    error.type === 'entity.parse.failed' ||
    error.name === 'ValidationError' ||
    error.name === 'CastError'
  )
    return api.error(res, 'Dữ liệu không hợp lệ', 'INVALID', null, 400);
  if (error.statusCode >= 400 && error.statusCode < 500)
    return api.error(res, error.message, error.code || 'INVALID', error.details, error.statusCode);
  console.error('Lỗi xử lý', req.method, req.route?.path, error.name, error.code);
  return api.error(
    res,
    'Máy chủ chưa xử lý được yêu cầu, vui lòng thử lại.',
    'INTERNAL_ERROR',
    null,
    500,
  );
}
module.exports = { notFoundHandler, errorHandler };
