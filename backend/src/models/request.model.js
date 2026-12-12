/**
 * mô hình dữ liệu tin đăng tìm gia sư của học viên
 * tuân thủ mục 7 và luồng kiểm duyệt mục 9.1
 */

const mongoose = require('mongoose');

// ==========================================
// 1. TIN ĐĂNG TÌM GIA SƯ CỦA HỌC VIÊN (class_requests)
// ==========================================
const classRequestSchema = new mongoose.Schema(
  {
    // học viên / phụ huynh đăng tin
    student_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    // môn học cần tìm
    subject_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
      index: true,
    },
    // lớp hoặc trình độ học (lớp 9, lớp 12, giao tiếp...)
    level: {
      type: String,
      required: true,
    },
    // mô tả học lực hiện tại của học viên
    current_level_desc: {
      type: String,
      default: '',
    },
    // hình thức học (online, offline tại nhà, hoặc cả hai)
    mode: {
      type: String,
      enum: ['online', 'offline', 'both'],
      default: 'offline',
    },
    // tỉnh / thành phố cần học
    province: {
      type: String,
      required: true,
      index: true,
    },
    // quận / huyện cần học
    district: {
      type: String,
      required: true,
    },
    // ngân sách chi trả cho mỗi buổi học (vnd)
    budget: {
      type: Number,
      required: true,
      min: 0,
    },
    // số buổi học mỗi tuần
    sessions_per_week: {
      type: Number,
      default: 2,
    },
    // lịch học mong muốn (ví dụ: tối thứ 2, 4, 6)
    preferred_schedule: {
      type: String,
      default: '',
    },
    // yêu cầu giới tính gia sư (nam, nữ, hoặc không yêu cầu)
    tutor_gender_pref: {
      type: String,
      enum: ['male', 'female', 'any'],
      default: 'any',
    },
    // mô tả chi tiết thêm về yêu cầu lớp học
    description: {
      type: String,
      default: '',
    },
    // trạng thái tin đăng:
    // - pending_review: chờ admin duyệt nội dung
    // - open: đã duyệt và đang mở cho gia sư ứng tuyển
    // - closed: đã tìm được gia sư hoặc đủ ứng viên
    // - cancelled: học viên tự hủy tin
    status: {
      type: String,
      enum: ['pending_review', 'open', 'rejected', 'closed', 'cancelled'],
      default: 'pending_review',
      index: true,
    },
    // admin kiểm duyệt bài đăng
    reviewed_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewed_at: { type: Date, default: null },
    reject_reason: { type: String, default: '' },
    moderation_flags: { type: [String], default: [] },
    revision: { type: Number, default: 0 },
    mutation_token: { type: String, default: null },
    mutation_expires: { type: Date, default: null },
    deleted_at: { type: Date, default: null },
    review_history: { type: [{
      actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      action: String, reason: String, version: Number, created_at: Date,
    }], default: [] },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

classRequestSchema.index({ deleted_at: 1, status: 1, created_at: -1, _id: -1 });
classRequestSchema.index({ status: 1, subject_id: 1, province: 1, mode: 1, budget: 1 });
classRequestSchema.index({ student_id: 1, deleted_at: 1, created_at: -1 });

module.exports = {
  ClassRequest: mongoose.model('ClassRequest', classRequestSchema),
};

