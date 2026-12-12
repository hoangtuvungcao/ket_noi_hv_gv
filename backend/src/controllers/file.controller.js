const jwt = require('jsonwebtoken');
const { isValidObjectId } = require('mongoose');
const { TutorDocument, StudentProfile, TutorProfile, AuditLog } = require('../models');
const ApiResponse = require('../utils/response.util');
const storage = require('../utils/storage.util');

const streamScopedDocument = async (req, res, next) => {
  try {
    let decoded;
    try { decoded = jwt.verify(req.query.token, storage.documentSecret(), { algorithms: ['HS256'] }); }
    catch { return ApiResponse.error(res, 'Liên kết xem giấy tờ không hợp lệ hoặc đã hết hạn.', 'INVALID_DOCUMENT_LINK', null, 403); }
    if (decoded.purpose !== 'document-download' || decoded.documentId !== req.params.id || decoded.version !== req.user.version) {
      return ApiResponse.error(res, 'Liên kết xem giấy tờ không hợp lệ.', 'INVALID_DOCUMENT_LINK', null, 403);
    }
    if (decoded.viewerId !== req.user.id) return ApiResponse.error(res, 'Bạn không có quyền xem giấy tờ này.', 'FORBIDDEN', null, 403);
    const doc = isValidObjectId(req.params.id) && await TutorDocument.findOne({ _id: req.params.id, is_current: { $ne: false } });
    if (!doc) return ApiResponse.error(res, 'Không tìm thấy giấy tờ.', 'DOCUMENT_NOT_FOUND', null, 404);
    if (req.user.role !== 'admin' && doc.tutor_id.toString() !== req.user.id) {
      return ApiResponse.error(res, 'Bạn không có quyền xem giấy tờ này.', 'FORBIDDEN', null, 403);
    }
    const content = await storage.readPrivateFile(doc.file_key);
    if (req.user.role === 'admin') await AuditLog.create({
      actor_id: req.user.id, action: 'VIEW_DOCUMENT', target_type: 'tutor_document', target_id: doc.id,
      ip: req.ip, user_agent: req.get('user-agent') || '', metadata: { tutorId: doc.tutor_id.toString() },
    });
    res.set({ 'Cache-Control': 'no-store', 'Content-Type': doc.mime_type || 'application/octet-stream',
      'Content-Disposition': 'inline; filename="document"', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    res.send(content);
  } catch (error) { next(error); }
};

const uploadAvatar = async (req, res, next) => {
  let key;
  try {
    const Model = req.user.role === 'student' ? StudentProfile : TutorProfile;
    key = await storage.saveAvatar(req.file.buffer, req.file.mimetype);
    const avatar = `/api/v1/avatars/${key}`;
    const previous = await Model.findOneAndUpdate({ user_id: req.user.id }, { $set: { avatar } });
    if (!previous) throw Object.assign(new Error('Không tìm thấy hồ sơ.'), { statusCode: 404, code: 'PROFILE_NOT_FOUND' });
    // File cũ được giữ để các trang đang mở tiếp tục hiển thị, tên mới chống cache cũ.
    return ApiResponse.success(res, 'Đã cập nhật ảnh đại diện.', { avatar });
  } catch (error) {
    if (key) await storage.removeAvatar(key).catch(() => {});
    next(error);
  }
};
const getAvatar = async (req, res, next) => {
  try {
    const content = await storage.readAvatar(req.params.key);
    res.set({ 'Content-Type': req.params.key.endsWith('.png') ? 'image/png' : 'image/jpeg',
      'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
    res.send(content);
  } catch (error) { next(error); }
};
module.exports = { streamScopedDocument, uploadAvatar, getAvatar };
