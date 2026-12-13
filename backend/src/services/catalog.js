const {
  User,
  ClassRequest,
  CenterJob,
  Subject,
  TutorProfile,
  TutorSubject,
  Center,
} = require('../models');
const { present, assert, regex } = require('../utils/http');
const { active, publicTutors } = require('./profiles');
const posts = {
  request: {
    Model: ClassRequest,
    owner: 'student_id',
    role: 'student',
    route: 'class-requests',
    target: 'class_request',
  },
  job: {
    Model: CenterJob,
    owner: 'center_id',
    role: 'center',
    route: 'center-jobs',
    target: 'center_job',
  },
};
const targetType = (target) => (target === 'center_job' ? 'job' : 'request');
const ownerId = (post) => post.student_id || post.center_id;
const postTitle = (post) => `${post.subject_id?.name || 'Lớp học'} · ${post.level}`;
async function visibleFilter(type) {
  const { role, owner } = posts[type];
  const owners = await User.distinct('_id', { role, ...active });
  const filter = { status: 'open', deleted_at: null, [owner]: { $in: owners } };
  if (type === 'job') {
    filter.deadline = { $gt: new Date() };
    filter[owner].$in = await Center.distinct('user_id', {
      user_id: { $in: owners },
      verification_status: 'approved',
    });
  }
  return filter;
}
function postView(record, privateView = false) {
  const { subjectId, studentId, centerId, reviewedBy, rejectReason, deletedAt, ...fields } =
    present(record);
  return {
    ...fields,
    subjectId: subjectId._id,
    subject: subjectId.name,
    type: studentId ? 'request' : 'job',
    ...(privateView ? { rejectReason, ownerId: studentId || centerId } : {}),
  };
}
async function publicPost(type, id) {
  const record = await posts[type].Model.findOne({ _id: id, ...(await visibleFilter(type)) }).populate(
    'subject_id',
  );
  assert(record, 'Tin không còn mở.');
  const result = postView(record);
  if (type === 'job') {
    const center = await Center.findOne({ user_id: record.center_id });
    result.center = { name: center.name, description: center.description, logo: center.logo };
  }
  return result;
}
async function tutorFilter(query = {}) {
  const filter = {
    verification_status: 'approved',
    user_id: { $in: await User.distinct('_id', { role: 'tutor', ...active }) },
  };
  if (query.subject || query.level) {
    const criteria = {};
    if (query.subject) criteria.subject_id = query.subject;
    if (query.level) criteria.level = query.level;
    filter.user_id.$in = await TutorSubject.distinct('tutor_id', {
      ...criteria,
      tutor_id: filter.user_id,
    });
  }
  if (query.q) {
    const search = regex(query.q);
    const subjectIds = await Subject.distinct('_id', { name: search, deleted_at: null });
    const tutors = await TutorSubject.distinct('tutor_id', { subject_id: { $in: subjectIds } });
    filter.$or = [
      { full_name: search },
      { university: search },
      { major: search },
      { user_id: { $in: tutors } },
    ];
  }
  if (query.province)
    filter.$and = [
      { $or: [{ province: regex(query.province) }, { teaching_areas: regex(query.province) }] },
    ];
  if (query.mode) filter.teaching_mode = { $in: [query.mode, 'both'] };
  if (query.priceMin) filter.rate_max = { $gte: query.priceMin };
  if (query.priceMax) filter.rate_min = { $lte: query.priceMax };
  if (query.gender) filter.gender = query.gender;
  if (query.minRating) {
    filter.rating_avg = { $gte: query.minRating };
    filter.rating_count = { $gt: 0 };
  }
  return filter;
}
async function publicTutor(id) {
  assert(await User.exists({ ...active, _id: id, role: 'tutor' }), 'Hồ sơ không khả dụng.');
  const profile = await TutorProfile.findOne({ user_id: id, verification_status: 'approved' });
  assert(profile, 'Hồ sơ không khả dụng.');
  return (await publicTutors([profile]))[0];
}
function scoreTutor(tutor, post) {
  const reasons = [];
  let score = 0;
  function add(points, label) {
    score += points;
    reasons.push(label);
  }
  const courses = tutor.subjects.filter(
    (course) => String(course.subjectId) === String(post.subject_id),
  );
  if (courses.length) add(30, 'Đúng môn');
  if (courses.some((course) => course.level.toLowerCase() === post.level.toLowerCase()))
    add(15, 'Cùng cấp học');
  if (
    [tutor.province, ...tutor.teachingAreas].some(
      (area) => area?.toLowerCase() === post.province.toLowerCase(),
    ) ||
    post.mode === 'online'
  )
    add(10, 'Phù hợp khu vực');
  if ([post.mode, 'both'].includes(tutor.teachingMode) || post.mode === 'both')
    add(10, 'Đúng hình thức');
  if (courses.some((course) => course.pricePerSession <= post.budget)) add(15, 'Trong ngân sách');
  const schedule = post.preferred_schedule || '';
  const time = schedule.match(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/)?.[0];
  if (
    tutor.availability.some(
      (slot) =>
        new RegExp(
          slot.dayOfWeek === 8 ? 'chủ nhật|cn' : '(?:thứ|t)\\s*' + slot.dayOfWeek + '\\b',
          'i',
        ).test(schedule) &&
        (!time || (time >= slot.startTime && time < slot.endTime)),
    )
  )
    add(10, 'Trùng lịch');
  if (tutor.ratingCount) add(Math.round(tutor.ratingAvg * 2), `${tutor.ratingAvg}/5 sao`);
  return { ...tutor, tutorId: tutor.id, score, reasons };
}
module.exports = {
  posts,
  targetType,
  postTitle,
  ownerId,
  visibleFilter,
  postView,
  publicPost,
  tutorFilter,
  publicTutor,
  scoreTutor,
};
