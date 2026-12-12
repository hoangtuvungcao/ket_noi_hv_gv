const multer = require('multer');

const invalidFile = () => Object.assign(new Error('File không hợp lệ. Vui lòng chọn ảnh JPG/PNG hoặc PDF đúng định dạng.'), {
  statusCode: 400, code: 'INVALID_FILE_TYPE',
});

// Kiểm tra chữ ký và cấu trúc tối thiểu, không chỉ tin phần mở rộng/MIME từ trình duyệt.
const detectMime = (buffer) => {
  if (buffer.length >= 24 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    && buffer.toString('ascii', 12, 16) === 'IHDR' && buffer.includes(Buffer.from('IEND'))) return 'image/png';
  if (buffer.length >= 4 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255
    && buffer[buffer.length - 2] === 255 && buffer[buffer.length - 1] === 217) return 'image/jpeg';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 5) === '%PDF-'
    && buffer.subarray(-1024).includes(Buffer.from('%%EOF'))) return 'application/pdf';
  return null;
};

const upload = (maxBytes, allowed) => {
  const parser = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 5, fieldSize: 1024, parts: 6 },
    fileFilter: (_req, file, done) => done(allowed.includes(file.mimetype) ? null : invalidFile(), allowed.includes(file.mimetype)),
  });
  return {
    single: (field) => (req, res, next) => parser.single(field)(req, res, (error) => {
      if (error) {
        error.statusCode = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        error.code = error.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : error.code || 'INVALID_UPLOAD';
        error.message = error.code === 'FILE_TOO_LARGE' ? `File vượt quá giới hạn ${maxBytes / 1024 / 1024} MB.` : 'Không thể nhận file. Kiểm tra loại file và số lượng file.';
        return next(error);
      }
      if (!req.file) return next(Object.assign(new Error('Vui lòng chọn file để tải lên.'), { statusCode: 400, code: 'FILE_REQUIRED' }));
      const detected = detectMime(req.file.buffer);
      if (!allowed.includes(detected) || detected !== req.file.mimetype) return next(invalidFile());
      next();
    }),
  };
};

module.exports = {
  documentUpload: upload(5 * 1024 * 1024, ['image/jpeg', 'image/png', 'application/pdf']),
  avatarUpload: upload(2 * 1024 * 1024, ['image/jpeg', 'image/png']),
  detectMime,
};
