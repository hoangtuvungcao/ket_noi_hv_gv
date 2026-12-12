const { TutorProfile, TutorDocument, User, AuditLog } = require('../models');
const ApiResponse = require('../utils/response.util');
const { createDocumentLink } = require('../utils/storage.util');
const {
  toTutorDto, toDocumentDto, profileError, writeAudit, withTutorMutation,
} = require('../utils/profile.util');

const verificationController = {
  list: async (req, res, next) => {
    try {
      const { status, page, limit, q } = req.query;
      const pipeline = [
        { $match: { verification_status: status, submitted_at: { $ne: null } } },
        { $lookup: { from: User.collection.name, localField: 'user_id', foreignField: '_id', as: 'user' } },
        { $unwind: '$user' },
        { $match: { 'user.role': 'tutor', 'user.deleted_at': null } },
      ];
      if (q) {
        const search = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        pipeline.push({ $match: { $or: [{ full_name: search }, { 'user.email': search }] } });
      }
      pipeline.push({ $sort: { submitted_at: -1, _id: -1 } }, {
        $facet: { items: [{ $skip: (page - 1) * limit }, { $limit: limit }], total: [{ $count: 'count' }] },
      });
      const [result] = await TutorProfile.aggregate(pipeline);
      const items = result.items.map((profile) => ({
        userId: String(profile.user_id), fullName: profile.full_name || '', email: profile.user.email,
        avatar: profile.avatar || '', verificationStatus: profile.verification_status,
        submittedAt: profile.submitted_at, reviewedAt: profile.reviewed_at || null, version: profile.revision || 0,
      }));
      return ApiResponse.success(res, 'Đã tải danh sách kiểm duyệt.', {
        items, total: result.total[0]?.count || 0, page, limit,
      });
    } catch (error) { next(error); }
  },
  detail: async (req, res, next) => {
    try {
      const userId = req.params.userId;
      const [profile, user, documents] = await Promise.all([
        TutorProfile.findOne({ user_id: userId }),
        User.findOne({ _id: userId, role: 'tutor', deleted_at: null }),
        TutorDocument.find({ tutor_id: userId, is_current: { $ne: false } }).sort({ created_at: -1 }),
      ]);
      if (!profile || !user) throw profileError('Không tìm thấy hồ sơ gia sư.', 'PROFILE_NOT_FOUND', 404);
      await writeAudit(req, 'VIEW_TUTOR_PROFILE', userId, { version: profile.revision || 0 });
      const history = await AuditLog.find({
        $or: [{ target_type: 'tutor_profile', target_id: userId }, { 'metadata.tutorId': userId }],
      }).sort({ created_at: -1, _id: -1 }).limit(100);
      return ApiResponse.success(res, 'Đã tải hồ sơ kiểm duyệt.', {
        profile: toTutorDto(profile), user: { id: String(user._id), email: user.email, phone: user.phone, status: user.status },
        documents: documents.map(toDocumentDto),
        history: history.map((entry) => ({
          id: String(entry._id), action: entry.action, actorId: entry.actor_id ? String(entry.actor_id) : null,
          createdAt: entry.created_at, metadata: entry.metadata || {},
        })),
      });
    } catch (error) { next(error); }
  },
  documentLink: async (req, res, next) => {
    try {
      const doc = await TutorDocument.findOne({
        _id: req.params.id, tutor_id: req.params.userId, is_current: { $ne: false },
      });
      if (!doc) throw profileError('Không tìm thấy giấy tờ.', 'DOCUMENT_NOT_FOUND', 404);
      return ApiResponse.success(res, 'Liên kết xem giấy tờ có hiệu lực 5 phút.', createDocumentLink(req, doc));
    } catch (error) { next(error); }
  },
  review: async (req, res, next) => {
    try {
      const userId = req.params.userId;
      const user = await User.findOne({ _id: userId, role: 'tutor', deleted_at: null });
      if (!user) throw profileError('Không tìm thấy hồ sơ gia sư.', 'PROFILE_NOT_FOUND', 404);
      const saved = await withTutorMutation(userId, req.body.version, async (profile) => {
        if (profile.verification_status !== 'pending' || !profile.submitted_at) {
          throw profileError('Hồ sơ chưa được gửi duyệt hoặc đã được xử lý.', 'NOT_PENDING_REVIEW', 409);
        }
        const documents = await TutorDocument.find({ tutor_id: userId, is_current: { $ne: false } });
        const approved = req.body.action === 'approve';
        const nextStatus = approved ? 'approved' : 'rejected';
        const reviewedAt = new Date();
        const reason = approved ? '' : req.body.reason;
        return {
          patch: { verification_status: nextStatus, reviewed_by: req.user.id, reviewed_at: reviewedAt, reject_reason: reason },
          afterCommit: async (updated) => {
            await TutorDocument.updateMany({ tutor_id: userId, is_current: { $ne: false } }, {
              $set: { status: nextStatus, reviewed_by: req.user.id, reviewed_at: reviewedAt, reject_reason: reason },
            });
            // Profile verification must never override an administrative account lock.
            await User.updateOne({ _id: userId, status: { $ne: 'locked' }, deleted_at: null }, {
              $set: { status: approved ? 'active' : 'pending' },
            });
            await writeAudit(req, approved ? 'APPROVE_TUTOR_PROFILE' : 'REJECT_TUTOR_PROFILE', userId, {
              reason, from: 'pending', to: nextStatus, version: updated.revision,
              documentIds: documents.map((document) => String(document._id)),
            });
          },
        };
      });
      return ApiResponse.success(res, req.body.action === 'approve' ? 'Đã xác minh hồ sơ gia sư.' : 'Đã từ chối hồ sơ và lưu lý do.', toTutorDto(saved));
    } catch (error) { next(error); }
  },
};

module.exports = verificationController;
