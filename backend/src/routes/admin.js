const router = require('express').Router();
const Joi = require('joi');
const {
  User,
  RefreshToken,
  Subject,
  TutorSubject,
  TutorDocument,
  Report,
  AuditLog,
  Match,
  ClassRequest,
  CenterJob,
  Review,
} = require('../models');
const {
  endpoint,
  validate,
  assert,
  oid,
  text,
  required,
  transaction,
  present,
  paging,
  paginate,
  regex,
  notify,
  audit,
} = require('../utils/http');
const { maskPhone, maskEmail } = require('../utils/crypto.util');
const { profiles, documents, getProfile } = require('../services/profiles');
const { signedURL } = require('../services/files');
const { posts, postView, ownerId } = require('../services/catalog');
const { refreshRating } = require('./classes');
const decision = {
  action: Joi.string().valid('approve', 'reject').required(),
  reason: Joi.when('action', { is: 'reject', then: required(500), otherwise: text(500) }),
};
const typeOfPost = Joi.string().valid('request', 'job');
const typeOfProfile = Joi.string().valid('tutor', 'center');
const dates = { from: Joi.date().iso(), to: Joi.date().iso() };
function period(query) {
  const range = {};
  if (query.from) range.$gte = query.from;
  if (query.to) range.$lt = new Date(query.to.getTime() + 86400000);
  assert(!range.$gte || !range.$lt || range.$gte < range.$lt, 'Khoảng ngày không hợp lệ.', 400);
  return Object.keys(range).length ? { created_at: range } : {};
}
async function combined(query, types, load) {
  const groups = await Promise.all((query.type ? [query.type] : types).map(load));
  const items = groups
    .flatMap((group) => group.items)
    .sort((left, right) => right.createdAt - left.createdAt);
  const { page, limit } = query;
  return {
    page,
    limit,
    total: groups.reduce((total, group) => total + group.total, 0),
    items: items.slice((page - 1) * limit, page * limit),
  };
}
router.get(
  '/verifications',
  endpoint(async (req) => {
    const query = validate(
      {
        ...paging,
        type: typeOfProfile,
        status: Joi.string().valid('pending', 'approved', 'rejected').default('pending'),
      },
      req.query,
    );
    return combined(query, ['tutor', 'center'], async (type) => {
      const ids = await User.distinct('_id', {
        role: type,
        email_verified: true,
        deleted_at: null,
        status: { $ne: 'locked' },
      });
      const page = await paginate(
        profiles[type],
        { verification_status: query.status, user_id: { $in: ids } },
        { page: 1, limit: query.page * query.limit },
      );
      return {
        ...page,
        items: page.items.map((row) => ({
          id: row.user_id,
          type,
          name: row.full_name || row.name || 'Chưa cập nhật',
          status: row.verification_status,
          createdAt: row.created_at,
        })),
      };
    });
  }),
);
async function candidate(id) {
  const user = await User.findOne({
    _id: id,
    role: { $in: ['tutor', 'center'] },
    email_verified: true,
    status: { $ne: 'locked' },
    deleted_at: null,
  });
  assert(user);
  return user;
}
router.get(
  '/verifications/:id',
  endpoint(async (req) => {
    const user = await candidate(req.params.id);
    await audit(req, 'read_profile', user.role, user.id);
    const files = await documents(user.id);
    return {
      id: user.id,
      role: user.role,
      profile: await getProfile(user, true),
      documents: files.map((row) => ({ ...row, url: signedURL(row.id, req.user) })),
    };
  }),
);
router.patch(
  '/verifications/:id',
  endpoint(async (req) => {
    const { action, reason } = validate(decision, req.body);
    const approve = action === 'approve';
    const status = approve ? 'approved' : 'rejected';
    const user = await transaction(async () => {
      const user = await candidate(req.params.id);
      const profile = await getProfile(user);
      const types = (await documents(user.id)).map((row) => row.type);
      if (approve) {
        const complete =
          user.role === 'tutor'
            ? profile.fullName &&
              profile.idCardNo &&
              profile.subjects.length &&
              types.includes('cccd') &&
              types.some((type) => ['degree', 'student_card'].includes(type))
            : profile.businessLicenseNo && profile.address && types.includes('license');
        assert(complete, 'Thiếu thông tin, môn học hoặc giấy tờ bắt buộc.', 400);
      }
      const fields = { reviewed_by: req.user.id, reviewed_at: new Date(), reject_reason: reason || '' };
      const changed = await profiles[user.role].updateOne(
        { user_id: user.id, verification_status: 'pending' },
        { ...fields, verification_status: status },
      );
      assert(changed.modifiedCount, 'Hồ sơ đã xử lý.', 409);
      await TutorDocument.updateMany({ tutor_id: user.id, archived_at: null }, { ...fields, status });
      await User.updateOne({ _id: user.id }, { status: approve ? 'active' : 'pending' });
      await audit(req, action, user.role, user.id, reason);
      return user;
    });
    await notify(
      req,
      user.id,
      'verification',
      approve ? 'Hồ sơ của bạn đã được xác minh.' : `Cần bổ sung hồ sơ: ${reason}`,
      '/dashboard/profile',
    );
    return { verificationStatus: status };
  }),
);
router.get(
  '/posts',
  endpoint(async (req) => {
    const query = validate(
      { ...paging, type: typeOfPost, status: text(30).default('pending_review') },
      req.query,
    );
    return combined(query, ['request', 'job'], async (type) => {
      const page = await paginate(
        posts[type].Model,
        { status: query.status, deleted_at: null },
        { page: 1, limit: query.page * query.limit },
        undefined,
        'subject_id',
      );
      return { ...page, items: page.items.map((row) => postView(row, true)) };
    });
  }),
);
router.patch(
  '/posts/:type/:id',
  endpoint(async (req) => {
    const type = validate(typeOfPost, req.params.type);
    const { action, reason } = validate(decision, req.body);
    const status = action === 'approve' ? 'open' : 'rejected';
    const post = await transaction(async () => {
      const row = await posts[type].Model.findOneAndUpdate(
        { _id: req.params.id, status: 'pending_review', deleted_at: null },
        { status, reviewed_at: new Date(), reviewed_by: req.user.id, reject_reason: reason || '' },
      );
      assert(row, 'Tin đã được xử lý.', 409);
      if (status === 'open') assert(!row.deadline || row.deadline > new Date(), 'Tin đã hết hạn.', 409);
      await audit(req, action, type, row.id, reason);
      return row;
    });
    await notify(
      req,
      ownerId(post),
      'post',
      status === 'open' ? 'Tin của bạn đã được đăng.' : `Tin cần chỉnh sửa: ${reason}`,
      '/dashboard/posts',
    );
    return { status };
  }),
);
router.get(
  '/users',
  endpoint(async (req) => {
    const {
      role,
      status,
      q: keyword,
      ...query
    } = validate({ ...paging, role: text(20), status: text(20), q: text(100) }, req.query);
    const filter = { deleted_at: null, ...(role ? { role } : {}), ...(status ? { status } : {}) };
    if (keyword) {
      const term = regex(keyword);
      const ids = await Promise.all(
        Object.entries(profiles).map(([role, Model]) =>
          Model.distinct('user_id', { [role === 'center' ? 'name' : 'full_name']: term }),
        ),
      );
      filter.$or = [{ email: term }, { phone: term }, { _id: { $in: ids.flat() } }];
    }
    const page = await paginate(User, filter, query);
    return {
      ...page,
      items: page.items.map((row) => ({
        id: row._id,
        email: maskEmail(row.email),
        phone: maskPhone(row.phone),
        role: row.role,
        status: row.status,
        createdAt: row.created_at,
      })),
    };
  }),
);
router.patch(
  '/users/:id',
  endpoint(async (req) => {
    const { status, reason } = validate(
      { status: Joi.string().valid('active', 'locked').required(), reason: required(500) },
      req.body,
    );
    const user = await transaction(async () => {
      const user = await User.findOne({ _id: req.params.id, role: { $ne: 'admin' }, deleted_at: null });
      assert(user, 'Tài khoản không khả dụng.', 403);
      const verified =
        user.role === 'student' ||
        (await profiles[user.role].exists({ user_id: user.id, verification_status: 'approved' }));
      user.status =
        status === 'locked' ? 'locked' : user.email_verified && verified ? 'active' : 'pending';
      user.session_version++;
      await user.save();
      await RefreshToken.updateMany({ user_id: user.id }, { revoked: true });
      await audit(req, status, 'user', user.id, reason);
      return user;
    });
    req.app.get('io')?.in(user.id).disconnectSockets(true);
    return { status: user.status };
  }),
);
router.get(
  '/reports',
  endpoint(async (req) => {
    const query = validate({ ...paging, status: text(30) }, req.query);
    const page = await paginate(Report, query.status ? { status: query.status } : {}, query);
    return { ...page, items: page.items.map(present) };
  }),
);
router.patch(
  '/reports/:id',
  endpoint((req) =>
    transaction(async () => {
      const { status, resolution } = validate(
        { status: Joi.string().valid('resolved', 'rejected').required(), resolution: required(900) },
        req.body,
      );
      const row = await Report.findOneAndUpdate(
        { _id: req.params.id, status: 'pending' },
        { status, resolution, handled_by: req.user.id },
        { new: true },
      );
      assert(row, 'Báo cáo đã được xử lý.', 409);
      if (status === 'resolved') {
        if (row.target_type === 'review') {
          const review = await Review.findByIdAndUpdate(row.target_id, { status: 'hidden' });
          if (review) await refreshRating(review.reviewee_id);
        }
        const Model = { class_request: ClassRequest, center_job: CenterJob }[row.target_type];
        if (Model)
          await Model.updateOne(
            { _id: row.target_id, status: 'open' },
            { status: 'rejected', reject_reason: resolution },
          );
      }
      await audit(req, status, 'report', row.id, resolution);
      await notify(
        req,
        row.reporter_id,
        'report',
        `Kết quả báo cáo: ${resolution}`,
        '/dashboard/notifications',
      );
      return present(row);
    }),
  ),
);
router.get(
  '/subjects',
  endpoint(async () => (await Subject.find({ deleted_at: null })).map(present)),
);
async function saveSubject(req) {
  const data = validate({ name: required(80), level: required(60) }, req.body);
  const row = req.params.id
    ? await Subject.findOneAndUpdate({ _id: req.params.id, deleted_at: null }, data, { new: true })
    : await Subject.create(data);
  assert(row);
  await audit(req, 'save', 'subject', row.id);
  return present(row);
}
router.post('/subjects', endpoint(saveSubject, 201));
router.put('/subjects/:id', endpoint(saveSubject));
router.delete(
  '/subjects/:id',
  endpoint(async (req) => {
    const id = req.params.id;
    assert(
      !(await TutorSubject.exists({ subject_id: id })) &&
        !(await ClassRequest.exists({ subject_id: id, deleted_at: null })) &&
        !(await CenterJob.exists({ subject_id: id, deleted_at: null })),
      'Môn đã được sử dụng.',
      409,
    );
    assert(await Subject.findByIdAndUpdate(id, { deleted_at: new Date() }));
    await audit(req, 'delete', 'subject', id);
  }),
);
router.get(
  '/audit-logs',
  endpoint(async (req) => {
    assert(req.user.super_admin, 'Chỉ quản trị viên cấp cao được xem nhật ký.', 403);
    const query = validate({ ...paging, ...dates, actor: oid.optional(), action: text(60) }, req.query);
    const filter = period(query);
    if (query.actor) filter.actor_id = query.actor;
    if (query.action) filter.action = regex(query.action);
    const page = await paginate(AuditLog, filter, query);
    return { ...page, items: page.items.map(present) };
  }),
);
router.get(
  '/stats',
  endpoint(async (req) => {
    const range = period(validate(dates, req.query));
    const count = async (Model, filter = {}) => Model.countDocuments({ ...range, ...filter });
    const [users, matches, requests, jobs, approved, reviewed, roles, series] = await Promise.all([
      count(User, { deleted_at: null }),
      count(Match),
      count(ClassRequest),
      count(CenterJob),
      count(AuditLog, { action: 'approve' }),
      count(AuditLog, { action: { $in: ['approve', 'reject'] }, target_type: { $ne: 'application' } }),
      User.aggregate([
        { $match: { ...range, deleted_at: null } },
        { $group: { _id: '$role', count: { $sum: 1 } } },
      ]),
      Promise.all(
        [ClassRequest, CenterJob, Match, User].map((Model) =>
          Model.aggregate([
            { $match: range },
            {
              $group: {
                _id: {
                  $dateToString: {
                    format: '%Y-%m-%d',
                    date: '$created_at',
                    timezone: 'Asia/Ho_Chi_Minh',
                  },
                },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ]),
        ),
      ),
    ]);
    const totals = new Map();
    series.forEach((rows, index) =>
      rows.forEach((row) => {
        if (!totals.has(row._id)) totals.set(row._id, { date: row._id, posts: 0, matches: 0, users: 0 });
        totals.get(row._id)[['posts', 'posts', 'matches', 'users'][index]] += row.count;
      }),
    );
    const [income] = await require('../models').Payment.aggregate([
      { $match: { status: 'paid', ...(range.created_at ? { paid_at: range.created_at } : {}) } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
    return {
      users,
      matches,
      requests,
      jobs,
      revenue: income?.total || 0,
      posts: requests + jobs,
      roles,
      approvalRate: reviewed ? Math.round((approved * 100) / reviewed) : null,
      series: [...totals.values()].sort((left, right) => left.date.localeCompare(right.date)),
    };
  }),
);
module.exports = router;
