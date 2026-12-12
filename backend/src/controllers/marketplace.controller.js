const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const { User, Subject, TutorProfile, ClassRequest, Application, Review } = require('../models');
const ApiResponse = require('../utils/response.util');
const { profileError, withTutorMutation, toTutorDto, writeAudit } = require('../utils/profile.util');
const { publicText, escapeRegex, exact, moderationFlags, subjectDto, requestDto, tutorDto } = require('../utils/marketplace.util');

const handle = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (error) { next(error); } };
const notFound = () => profileError('Không tìm thấy nội dung.', 'NOT_FOUND', 404);
const conflict = () => profileError('Nội dung đã thay đổi hoặc đã được xử lý. Vui lòng tải lại trang.', 'POST_CONFLICT', 409);
const requestPatch = (body) => ({
  subject_id: body.subjectId, level: body.level, current_level_desc: body.currentLevelDesc,
  mode: body.mode, province: body.province, district: body.district, budget: body.budget,
  sessions_per_week: body.sessionsPerWeek, preferred_schedule: body.preferredSchedule,
  tutor_gender_pref: body.tutorGenderPref, description: body.description,
  moderation_flags: moderationFlags(body), status: 'pending_review',
  reviewed_by: null, reviewed_at: null, reject_reason: '',
});
const requireSubject = async (id) => {
  if (!await Subject.exists({ _id: id })) throw profileError('Môn học không tồn tại. Vui lòng chọn lại.', 'INVALID_SUBJECT', 400);
};
const publicOwners = (role) => [
  { $lookup: { from: User.collection.name, localField: role === 'tutor' ? 'user_id' : 'student_id', foreignField: '_id', as: 'owner' } },
  { $match: { owner: { $elemMatch: { role, status: 'active', email_verified: true, deleted_at: null } } } },
  { $unset: 'owner' },
];
const paginate = async (model, pipeline, query, sort, dto) => {
  const { page, limit } = query;
  const [result] = await model.aggregate([...pipeline, { $sort: sort }, { $facet: {
    items: [{ $skip: (page - 1) * limit }, { $limit: limit }], total: [{ $count: 'count' }],
  } }]);
  return { items: result.items.map(dto), total: result.total[0]?.count || 0, page, limit };
};
const requestLookup = [
  { $lookup: { from: Subject.collection.name, localField: 'subject_id', foreignField: '_id', as: 'subject' } },
  { $unwind: '$subject' }, { $set: { subject_id: '$subject' } }, { $unset: 'subject' },
];
const tutorLookup = { $lookup: { from: Subject.collection.name, localField: 'teaching_subjects.subject_id', foreignField: '_id', as: 'subjectRecords' } };
const postById = (id) => ClassRequest.findOne({ _id: id, deleted_at: null }).populate('subject_id');
const ownPost = async (req) => {
  const post = await postById(req.params.id);
  if (!post) throw notFound();
  if (String(post.student_id) !== req.user.id) throw profileError('Bạn không sở hữu tin này.', 'FORBIDDEN', 403);
  return post;
};
// Content, review history, and revision change atomically, including on standalone MongoDB.
const changePost = async (req, post, patch, action, allowedStatuses) => {
  const previous = post.toObject();
  const version = req.body.version;
  const mutationToken = randomUUID();
  const saved = await ClassRequest.findOneAndUpdate({
    _id: post._id, deleted_at: null, status: { $in: allowedStatuses },
    $and: [
      version === 0 ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] } : { revision: version },
      { $or: [{ mutation_token: null }, { mutation_expires: { $lt: new Date() } }] },
    ],
  }, { $set: { ...patch, mutation_token: mutationToken, mutation_expires: new Date(Date.now() + 60000) }, $inc: { revision: 1 }, $push: { review_history: {
    actor_id: req.user.id, action, reason: req.body.reason || '', version: version + 1, created_at: new Date(),
  } } }, { new: true, runValidators: true });
  if (!saved) throw conflict();
  try { await writeAudit(req, action, post.id, { reason: req.body.reason || '', version: saved.revision }, 'class_request'); }
  catch (error) {
    const restore = Object.fromEntries(Object.keys(patch).map((key) => [key, previous[key] ?? null]));
    await ClassRequest.updateOne({ _id: post._id, revision: saved.revision, mutation_token: mutationToken }, {
      $set: { ...restore, revision: version, review_history: previous.review_history || [] },
    });
    throw error;
  } finally {
    await ClassRequest.updateOne({ _id: post._id, mutation_token: mutationToken }, {
      $set: { mutation_token: null, mutation_expires: null },
    });
  }
  return postById(saved.id);
};

module.exports = {
  subjects: handle(async (req, res) => ApiResponse.success(res, 'Danh mục môn học.', (await Subject.find().sort({ name: 1, level: 1 })).map(subjectDto))),
  create: handle(async (req, res) => {
    await requireSubject(req.body.subjectId);
    const post = await ClassRequest.create({ ...requestPatch(req.body), student_id: req.user.id });
    return ApiResponse.success(res, 'Đã gửi tin để kiểm duyệt.', requestDto(await postById(post.id), true), 201);
  }),
  mine: handle(async (req, res) => {
    const match = { student_id: new mongoose.Types.ObjectId(req.user.id), deleted_at: null };
    if (req.query.status) match.status = req.query.status;
    const data = await paginate(ClassRequest, [{ $match: match }, ...requestLookup], req.query, { created_at: -1, _id: -1 }, (post) => requestDto(post, true));
    const counts = await Application.aggregate([
      { $match: { target_type: 'class_request', target_id: { $in: data.items.map((item) => new mongoose.Types.ObjectId(item.id)) } } },
      { $group: { _id: '$target_id', count: { $sum: 1 } } },
    ]);
    data.items.forEach((item) => { item.applicationCount = counts.find((entry) => String(entry._id) === item.id)?.count || 0; });
    return ApiResponse.success(res, 'Yêu cầu của bạn.', data);
  }),
  ownDetail: handle(async (req, res) => ApiResponse.success(res, 'Chi tiết yêu cầu.', requestDto(await ownPost(req), true))),
  update: handle(async (req, res) => {
    const post = await ownPost(req);
    await requireSubject(req.body.subjectId);
    const saved = await changePost(req, post, requestPatch(req.body), 'EDIT_CLASS_REQUEST', ['pending_review', 'open', 'rejected']);
    return ApiResponse.success(res, 'Đã lưu và gửi tin để duyệt lại.', requestDto(saved, true));
  }),
  remove: handle(async (req, res) => {
    const post = await ownPost(req);
    await changePost(req, post, { status: 'cancelled', deleted_at: new Date() }, 'DELETE_CLASS_REQUEST', ['pending_review', 'open', 'rejected']);
    return ApiResponse.success(res, 'Đã gỡ tin của bạn.', { id: post.id, status: 'cancelled', version: req.body.version + 1 });
  }),
  requests: handle(async (req, res) => {
    const q = req.query;
    const match = { status: 'open', deleted_at: null, mutation_token: null };
    if (q.subject) match.subject_id = new mongoose.Types.ObjectId(q.subject);
    for (const key of ['level', 'province', 'district']) if (q[key]) match[key] = exact(q[key]);
    if (q.mode) match.mode = q.mode === 'both' ? 'both' : { $in: [q.mode, 'both'] };
    if (q.budgetMin !== undefined || q.budgetMax !== undefined) match.budget = {
      ...(q.budgetMin !== undefined ? { $gte: q.budgetMin } : {}), ...(q.budgetMax !== undefined ? { $lte: q.budgetMax } : {}),
    };
    if (q.q) match.$or = ['description', 'level'].map((field) => ({ [field]: new RegExp(escapeRegex(q.q), 'i') }));
    const sort = q.sort === 'budget' ? { budget: 1, _id: -1 } : q.sort === '-budget' ? { budget: -1, _id: -1 } : { created_at: -1, _id: -1 };
    return ApiResponse.success(res, 'Danh sách lớp đang tìm gia sư.', await paginate(ClassRequest,
      [{ $match: match }, ...publicOwners('student'), ...requestLookup], q, sort, (post) => requestDto(post)));
  }),
  requestDetail: handle(async (req, res) => {
    const [post] = await ClassRequest.aggregate([{ $match: { _id: new mongoose.Types.ObjectId(req.params.id), status: 'open', deleted_at: null, mutation_token: null } }, ...publicOwners('student'), ...requestLookup]);
    if (!post) throw notFound();
    return ApiResponse.success(res, 'Chi tiết lớp cần gia sư.', requestDto(post));
  }),
  posts: handle(async (req, res) => {
    const match = { status: req.query.status, deleted_at: null };
    if (req.query.q) match.description = new RegExp(escapeRegex(req.query.q), 'i');
    return ApiResponse.success(res, 'Danh sách kiểm duyệt tin.', await paginate(ClassRequest,
      [{ $match: match }, ...requestLookup], req.query, { created_at: -1, _id: -1 }, (post) => requestDto(post, true)));
  }),
  postDetail: handle(async (req, res) => {
    const post = await postById(req.params.id);
    if (!post) throw notFound();
    return ApiResponse.success(res, 'Chi tiết kiểm duyệt tin.', requestDto(post, true));
  }),
  review: handle(async (req, res) => {
    const post = await postById(req.params.id);
    if (!post) throw notFound();
    const approved = req.body.action === 'approve';
    if (approved && post.moderation_flags.includes('blocked_keyword')) {
      throw profileError('Tin có từ khóa bị chặn. Hãy từ chối và yêu cầu người đăng chỉnh sửa.', 'BLOCKED_CONTENT', 400);
    }
    if (approved && !await User.exists({ _id: post.student_id, role: 'student', status: 'active', email_verified: true, deleted_at: null })) {
      throw profileError('Tài khoản đăng tin không khả dụng.', 'ACCOUNT_UNAVAILABLE', 409);
    }
    const saved = await changePost(req, post, { status: approved ? 'open' : 'rejected', reviewed_by: req.user.id,
      reviewed_at: new Date(), reject_reason: approved ? '' : req.body.reason },
    approved ? 'APPROVE_CLASS_REQUEST' : 'REJECT_CLASS_REQUEST', ['pending_review']);
    return ApiResponse.success(res, approved ? 'Đã duyệt tin.' : 'Đã từ chối tin và lưu lý do.', requestDto(saved, true));
  }),
  tutors: handle(async (req, res) => {
    const q = req.query;
    const match = { verification_status: 'approved' };
    if (q.subject || q.level) match.teaching_subjects = { $elemMatch: {
      ...(q.subject ? { subject_id: new mongoose.Types.ObjectId(q.subject) } : {}), ...(q.level ? { level: exact(q.level) } : {}),
    } };
    if (q.province || q.district) match.teaching_areas = { $all: [q.province, q.district].filter(Boolean).map(exact) };
    if (q.mode) match.teaching_mode = q.mode === 'both' ? 'both' : { $in: [q.mode, 'both'] };
    if (q.gender) match.gender = q.gender;
    if (q.minRating !== undefined) { match.rating_avg = { $gte: q.minRating }; if (q.minRating > 0) match.rating_count = { $gt: 0 }; }
    if (q.priceMin !== undefined) match.rate_max = { $gte: q.priceMin };
    if (q.priceMax !== undefined) match.rate_min = { $lte: q.priceMax };
    if (q.q) match.$or = ['full_name', 'bio', 'university'].map((field) => ({ [field]: new RegExp(escapeRegex(q.q), 'i') }));
    const sort = q.sort === 'price' ? { rate_min: 1, _id: -1 } : q.sort === '-price' ? { rate_min: -1, _id: -1 }
      : q.sort === '-rating' ? { rating_avg: -1, rating_count: -1, _id: -1 } : { created_at: -1, _id: -1 };
    return ApiResponse.success(res, 'Danh sách gia sư đã xác minh.', await paginate(TutorProfile,
      [{ $match: match }, ...publicOwners('tutor'), tutorLookup], q, sort, tutorDto));
  }),
  tutorDetail: handle(async (req, res) => {
    const [profile] = await TutorProfile.aggregate([{ $match: { user_id: new mongoose.Types.ObjectId(req.params.id), verification_status: 'approved' } }, ...publicOwners('tutor'), tutorLookup]);
    if (!profile) throw notFound();
    const reviews = await Review.find({ reviewee_id: req.params.id, status: 'visible' }).sort({ created_at: -1, _id: -1 }).limit(10).populate('reviewer_id', 'role deleted_at');
    return ApiResponse.success(res, 'Hồ sơ gia sư công khai.', { ...tutorDto(profile),
      reviews: reviews.map((review) => ({ id: review.id, rating: review.rating, comment: publicText(review.comment), reviewerName: 'Học viên ẩn danh', createdAt: review.created_at })),
    });
  }),
  saveSubjects: handle(async (req, res) => {
    const ids = [...new Set(req.body.subjects.map((item) => item.subjectId))];
    if (await Subject.countDocuments({ _id: { $in: ids } }) !== ids.length) throw profileError('Có môn học không tồn tại.', 'INVALID_SUBJECT', 400);
    const prices = req.body.subjects.map((item) => item.pricePerSession);
    const saved = await withTutorMutation(req.user.id, req.body.version, async () => ({ patch: {
      teaching_subjects: req.body.subjects.map((item) => ({ subject_id: item.subjectId, level: item.level, price_per_session: item.pricePerSession })),
      rate_min: prices.length ? Math.min(...prices) : 0, rate_max: prices.length ? Math.max(...prices) : 0,
    } }));
    return ApiResponse.success(res, 'Đã lưu môn học và học phí.', toTutorDto(saved));
  }),
  saveAvailability: handle(async (req, res) => {
    const slots = [...req.body.availability].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
    if (slots.some((slot, index) => slot.startTime >= slot.endTime || (index > 0 && slot.dayOfWeek === slots[index - 1].dayOfWeek && slot.startTime < slots[index - 1].endTime))) {
      throw profileError('Lịch rảnh bị trùng hoặc giờ kết thúc không sau giờ bắt đầu.', 'INVALID_SCHEDULE', 400);
    }
    const saved = await withTutorMutation(req.user.id, req.body.version, async () => ({ patch: {
      availability: slots.map((slot) => ({ day_of_week: slot.dayOfWeek, start_time: slot.startTime, end_time: slot.endTime })),
    } }));
    return ApiResponse.success(res, 'Đã lưu lịch rảnh.', toTutorDto(saved));
  }),
};
