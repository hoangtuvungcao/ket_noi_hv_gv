const { StudentProfile, TutorProfile, TutorDocument, User } = require('../models');
const ApiResponse = require('../utils/response.util');
const { encrypt } = require('../utils/crypto.util');
const { savePrivateFile, removePrivateFile, createDocumentLink } = require('../utils/storage.util');
const {
  toStudentDto, toTutorDto, toDocumentDto, profileError, reviewReset, writeAudit, withTutorMutation,
} = require('../utils/profile.util');

const studentFields = {
  fullName: 'full_name', avatar: 'avatar', dob: 'dob', gender: 'gender', gradeLevel: 'grade_level',
  province: 'province', district: 'district', addressDetail: 'address_detail', learningGoal: 'learning_goal',
};
const tutorFields = {
  fullName: 'full_name', avatar: 'avatar', dob: 'dob', gender: 'gender', university: 'university',
  major: 'major', degree: 'degree', occupation: 'occupation', experienceYears: 'experience_years',
  bio: 'bio', teachingMode: 'teaching_mode', teachingAreas: 'teaching_areas', rateMin: 'rate_min', rateMax: 'rate_max',
};
const importantFields = ['full_name', 'dob', 'gender', 'university', 'major', 'degree', 'occupation'];
const mapFields = (body, fields) => Object.fromEntries(Object.entries(fields)
  .filter(([key]) => Object.hasOwn(body, key))
  .map(([key, field]) => [field, key === 'dob' && !body[key] ? null : body[key]]));
const currentDocuments = (userId) => TutorDocument.find({ tutor_id: userId, is_current: { $ne: false } }).sort({ created_at: -1 });
const setPendingAccount = (userId) => User.updateOne({ _id: userId, status: { $ne: 'locked' } }, { $set: { status: 'pending' } });
const changed = (before, after) => {
  if (before instanceof Date || after instanceof Date) return String(before || '') !== String(after || '');
  return JSON.stringify(before ?? '') !== JSON.stringify(after ?? '');
};

const profileController = {
  getStudent: async (req, res, next) => {
    try {
      const profile = await StudentProfile.findOne({ user_id: req.user.id });
      if (!profile) throw profileError('Không tìm thấy hồ sơ học viên.', 'PROFILE_NOT_FOUND', 404);
      return ApiResponse.success(res, 'Đã tải hồ sơ học viên.', toStudentDto(profile));
    } catch (error) { next(error); }
  },
  updateStudent: async (req, res, next) => {
    try {
      const patch = mapFields(req.body, studentFields);
      if (Object.hasOwn(patch, 'address_detail')) patch.address_detail = encrypt(patch.address_detail);
      const profile = await StudentProfile.findOneAndUpdate({ user_id: req.user.id }, { $set: patch }, { new: true, runValidators: true });
      if (!profile) throw profileError('Không tìm thấy hồ sơ học viên.', 'PROFILE_NOT_FOUND', 404);
      return ApiResponse.success(res, 'Đã lưu hồ sơ học viên.', toStudentDto(profile));
    } catch (error) { next(error); }
  },
  getTutor: async (req, res, next) => {
    try {
      const profile = await TutorProfile.findOne({ user_id: req.user.id });
      if (!profile) throw profileError('Không tìm thấy hồ sơ gia sư.', 'PROFILE_NOT_FOUND', 404);
      return ApiResponse.success(res, 'Đã tải hồ sơ gia sư.', toTutorDto(profile));
    } catch (error) { next(error); }
  },
  updateTutor: async (req, res, next) => {
    try {
      const patch = mapFields(req.body, tutorFields);
      const saved = await withTutorMutation(req.user.id, req.body.version, async (profile) => {
        if ((patch.rate_min ?? profile.rate_min) > (patch.rate_max ?? profile.rate_max)) {
          throw profileError('Mức học phí tối đa phải lớn hơn hoặc bằng mức tối thiểu.', 'VALIDATION_ERROR', 400,
            [{ field: 'rateMax', message: 'Học phí tối đa phải lớn hơn hoặc bằng học phí tối thiểu.' }]);
        }
        const needsReview = importantFields.some((field) => Object.hasOwn(patch, field) && changed(profile[field], patch[field]));
        return {
          patch: { ...patch, ...(needsReview ? reviewReset() : {}) },
          afterCommit: async (updated) => {
            if (needsReview) {
              await setPendingAccount(req.user.id);
              await TutorDocument.updateMany({ tutor_id: req.user.id, is_current: { $ne: false } }, {
                $set: { status: 'pending', reviewed_by: null, reviewed_at: null, reject_reason: '' },
              });
            }
            await writeAudit(req, 'UPDATE_TUTOR_PROFILE', req.user.id, {
              from: toTutorDto(profile).verificationStatus, to: toTutorDto(updated).verificationStatus,
              version: updated.revision, reviewRequired: needsReview,
            });
          },
        };
      });
      return ApiResponse.success(res, 'Đã lưu hồ sơ gia sư.', toTutorDto(saved));
    } catch (error) { next(error); }
  },
  getDocuments: async (req, res, next) => {
    try {
      const [documents, profile] = await Promise.all([
        currentDocuments(req.user.id), TutorProfile.findOne({ user_id: req.user.id }),
      ]);
      if (!profile) throw profileError('Không tìm thấy hồ sơ gia sư.', 'PROFILE_NOT_FOUND', 404);
      return ApiResponse.success(res, 'Đã tải giấy tờ xác minh.', {
        items: documents.map(toDocumentDto), profile: toTutorDto(profile),
      });
    } catch (error) { next(error); }
  },
  uploadDocument: async (req, res, next) => {
    let fileKey;
    let created;
    let committed = false;
    try {
      if (!req.file) throw profileError('Vui lòng chọn giấy tờ cần tải lên.', 'FILE_REQUIRED', 400);
      const saved = await withTutorMutation(req.user.id, req.body.version, async (profile) => {
        fileKey = await savePrivateFile(req.file.buffer, req.file.mimetype);
        created = await TutorDocument.create({
          tutor_id: req.user.id, type: req.body.type, file_key: fileKey,
          mime_type: req.file.mimetype, size: req.file.size, status: 'pending', is_current: true,
        });
        return {
          patch: reviewReset(),
          afterCommit: async (updated) => {
            await TutorDocument.updateMany({
              tutor_id: req.user.id, type: req.body.type, _id: { $ne: created._id }, is_current: { $ne: false },
            }, { $set: { is_current: false } });
            await TutorDocument.updateMany({ tutor_id: req.user.id, is_current: { $ne: false } }, {
              $set: { status: 'pending', reviewed_by: null, reviewed_at: null, reject_reason: '' },
            });
            await setPendingAccount(req.user.id);
            await writeAudit(req, 'UPLOAD_TUTOR_DOCUMENT', req.user.id, {
              documentId: String(created._id), documentType: req.body.type,
              from: toTutorDto(profile).verificationStatus, to: 'draft', version: updated.revision,
            });
          },
        };
      });
      committed = true;
      const items = await currentDocuments(req.user.id);
      return ApiResponse.success(res, 'Đã tải giấy tờ. Hoàn thiện hồ sơ và gửi duyệt khi sẵn sàng.', {
        items: items.map(toDocumentDto), profile: toTutorDto(saved),
      }, 201);
    } catch (error) {
      if (!committed) {
        if (created) await TutorDocument.deleteOne({ _id: created._id }).catch(() => {});
        if (fileKey) await removePrivateFile(fileKey).catch(() => {});
      }
      next(error);
    }
  },
  documentLink: async (req, res, next) => {
    try {
      const document = await TutorDocument.findOne({ _id: req.params.id, tutor_id: req.user.id, is_current: { $ne: false } });
      if (!document) throw profileError('Không tìm thấy giấy tờ.', 'DOCUMENT_NOT_FOUND', 404);
      return ApiResponse.success(res, 'Liên kết xem giấy tờ có hiệu lực 5 phút.', createDocumentLink(req, document));
    } catch (error) { next(error); }
  },
  submit: async (req, res, next) => {
    try {
      const saved = await withTutorMutation(req.user.id, req.body.version, async (profile) => {
        if (profile.verification_status === 'approved' || (profile.verification_status === 'pending' && profile.submitted_at)) {
          throw profileError('Hồ sơ đã được gửi hoặc đã được xác minh.', 'ALREADY_SUBMITTED', 409);
        }
        const required = { full_name: 'fullName', university: 'university', major: 'major', degree: 'degree', occupation: 'occupation' };
        const details = Object.entries(required).filter(([field]) => !String(profile[field] || '').trim())
          .map(([, field]) => ({ field, message: 'Vui lòng hoàn thiện thông tin này trước khi gửi duyệt.' }));
        const documents = await currentDocuments(req.user.id);
        const types = new Set(documents.map((document) => document.type));
        if (!types.has('cccd')) details.push({ field: 'documents', message: 'Cần tải giấy tờ định danh để xác minh.' });
        if (!types.has(profile.occupation === 'student' ? 'student_card' : 'degree')) {
          details.push({ field: 'documents', message: profile.occupation === 'student' ? 'Sinh viên cần tải thẻ sinh viên.' : 'Cần tải bằng cấp.' });
        }
        if (details.length) throw profileError('Hồ sơ chưa đủ điều kiện gửi duyệt.', 'INCOMPLETE_PROFILE', 400, details);
        return {
          patch: { ...reviewReset(), submitted_at: new Date() },
          afterCommit: async (updated) => {
            await TutorDocument.updateMany({ tutor_id: req.user.id, is_current: { $ne: false } }, {
              $set: { status: 'pending', reviewed_by: null, reviewed_at: null, reject_reason: '' },
            });
            await setPendingAccount(req.user.id);
            await writeAudit(req, 'SUBMIT_TUTOR_PROFILE', req.user.id, {
              from: toTutorDto(profile).verificationStatus, to: 'pending', version: updated.revision,
            });
          },
        };
      });
      return ApiResponse.success(res, 'Đã gửi hồ sơ, vui lòng chờ quản trị viên kiểm duyệt.', toTutorDto(saved));
    } catch (error) { next(error); }
  },
};

module.exports = profileController;
