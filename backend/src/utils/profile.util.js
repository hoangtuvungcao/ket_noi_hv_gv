const crypto = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');
const { TutorProfile, TutorDocument, User, AuditLog } = require('../models');
const { decrypt } = require('./crypto.util');
const mutationContext = new AsyncLocalStorage();

const profileError = (message, code = 'PROFILE_CONFLICT', statusCode = 409, details) => {
  const error = new Error(message);
  Object.assign(error, { code, statusCode, details });
  return error;
};
const toStudentDto = (profile) => ({
  id: String(profile._id), userId: String(profile.user_id),
  fullName: profile.full_name || '', avatar: profile.avatar || '',
  dob: profile.dob || null, gender: profile.gender || 'other',
  gradeLevel: profile.grade_level || '', province: profile.province || '',
  district: profile.district || '',
  addressDetail: profile.address_detail ? decrypt(profile.address_detail) : '',
  learningGoal: profile.learning_goal || '',
});
const toTutorDto = (profile) => ({
  id: String(profile._id), userId: String(profile.user_id),
  fullName: profile.full_name || '', avatar: profile.avatar || '',
  dob: profile.dob || null, gender: profile.gender || 'other',
  university: profile.university || '', major: profile.major || '', degree: profile.degree || '',
  occupation: profile.occupation || '', experienceYears: profile.experience_years || 0,
  bio: profile.bio || '', teachingMode: profile.teaching_mode || 'both',
  teachingAreas: profile.teaching_areas || [], rateMin: profile.rate_min || 0, rateMax: profile.rate_max || 0,
  verificationStatus: profile.verification_status === 'pending' && !profile.submitted_at
    ? 'draft' : profile.verification_status,
  rejectReason: profile.reject_reason || '', submittedAt: profile.submitted_at || null,
  reviewedAt: profile.reviewed_at || null, version: profile.revision || 0,
  subjects: (profile.teaching_subjects || []).map((item) => ({
    subjectId: String(item.subject_id), level: item.level, pricePerSession: item.price_per_session,
  })),
  availability: (profile.availability || []).map((item) => ({
    dayOfWeek: item.day_of_week, startTime: item.start_time, endTime: item.end_time,
  })),
});
const toDocumentDto = (doc) => ({
  id: String(doc._id), type: doc.type, status: doc.status,
  rejectReason: doc.reject_reason || '', mimeType: doc.mime_type,
  size: doc.size, createdAt: doc.created_at,
});
const reviewReset = () => ({
  verification_status: 'pending', submitted_at: null,
  reviewed_by: null, reviewed_at: null, reject_reason: '',
});
const writeAudit = (req, action, userId, metadata = {}, targetType = 'tutor_profile') => AuditLog.create({
  actor_id: req.user.id, action, target_type: targetType, target_id: String(userId),
  ip: req.ip, user_agent: req.get('user-agent') || '',
  metadata: { ...metadata, ...(mutationContext.getStore() ? { mutationId: mutationContext.getStore().id } : {}) },
});

// Revisions reject stale forms. A lease also prevents separate Node processes from
// changing documents while an administrator reviews the same profile revision.
const withTutorMutation = async (userId, version, action) => {
  const token = crypto.randomUUID();
  const profile = await TutorProfile.findOneAndUpdate({
    user_id: userId,
    $and: [
      version === 0 ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] } : { revision: version },
      { $or: [{ mutation_token: null }, { mutation_expires: { $lt: new Date() } }] },
    ],
  }, { $set: { mutation_token: token, mutation_expires: new Date(Date.now() + 60000) } }, { new: true });
  if (!profile) {
    throw profileError('Hồ sơ đã thay đổi hoặc đang được xử lý. Vui lòng tải lại trước khi tiếp tục.');
  }
  let previousDocuments;
  let previousUser;
  let result;
  let saved;
  try {
    [previousDocuments, previousUser] = await Promise.all([
      TutorDocument.find({ tutor_id: userId }).select('_id status reviewed_by reviewed_at reject_reason is_current').lean(),
      User.findById(userId).select('status').lean(),
    ]);
    return await mutationContext.run({ id: token }, async () => {
      result = await action(profile);
      saved = await TutorProfile.findOneAndUpdate({
        _id: profile._id, mutation_token: token, mutation_expires: { $gt: new Date() },
      }, {
        $set: result.patch,
        $inc: { revision: 1 },
      }, { new: true, runValidators: true });
      if (!saved) throw profileError('Phiên xử lý hồ sơ đã hết hạn. Vui lòng tải lại.');
      if (result.afterCommit) await result.afterCommit(saved);
      return saved;
    });
  } catch (error) {
    // Standalone MongoDB has no multi-document transactions. Keep the lease while
    // compensating a failed write so a failed approval/upload can be retried with
    // the original revision, without leaving an active but unaudited verification.
    if (previousDocuments && await TutorProfile.exists({ _id: profile._id, mutation_token: token })) {
      const fields = ['status', 'reviewed_by', 'reviewed_at', 'reject_reason', 'is_current'];
      for (const document of previousDocuments) {
        const restore = { $set: {}, $unset: {} };
        for (const field of fields) {
          if (Object.hasOwn(document, field)) restore.$set[field] = document[field];
          else restore.$unset[field] = '';
        }
        if (!Object.keys(restore.$set).length) delete restore.$set;
        if (!Object.keys(restore.$unset).length) delete restore.$unset;
        await TutorDocument.updateOne({ _id: document._id, tutor_id: userId }, restore);
      }
      await TutorDocument.deleteMany({ tutor_id: userId, _id: { $nin: previousDocuments.map((document) => document._id) } });
      await AuditLog.deleteMany({ 'metadata.mutationId': token });
      if (previousUser && previousUser.status !== 'locked') {
        // A concurrent administrative lock always wins over compensating changes.
        await User.updateOne({ _id: userId, status: { $ne: 'locked' } }, { $set: { status: previousUser.status } });
      }
      if (saved) {
        const original = profile.toObject();
        const restore = { $set: { revision: profile.revision || 0 }, $unset: {} };
        for (const field of Object.keys(result.patch)) {
          if (Object.hasOwn(original, field)) restore.$set[field] = original[field];
          else restore.$unset[field] = '';
        }
        if (!Object.keys(restore.$unset).length) delete restore.$unset;
        await TutorProfile.updateOne({ _id: profile._id, mutation_token: token }, restore);
      }
    }
    throw error;
  } finally {
    await TutorProfile.updateOne({ _id: profile._id, mutation_token: token }, {
      $set: { mutation_token: null, mutation_expires: null },
    });
  }
};

module.exports = { toStudentDto, toTutorDto, toDocumentDto, profileError, reviewReset, writeAudit, withTutorMutation };
