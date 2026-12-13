const router = require('express').Router();
const Joi = require('joi');
const { User, TutorProfile, Application, Match, Conversation, Review } = require('../models');
const {
  endpoint,
  guard,
  assert,
  validate,
  oid,
  text,
  transaction,
  present,
  paging,
  paginate,
  checkPublic,
  notify,
  audit,
} = require('../utils/http');
const { decrypt } = require('../utils/crypto.util');
const { approved, profiles } = require('../services/profiles');
const { fee, createFee } = require('./payments');
const { posts, targetType, ownerId, postTitle, visibleFilter } = require('../services/catalog');
const members = guard('student', 'tutor', 'center');
const queryFor = (req) => validate({ ...paging, status: text(30) }, req.query);
const state = (query) => (query.status ? { status: query.status } : {});
router.post(
  '/applications',
  ...guard('tutor'),
  endpoint(async (req) => {
    const {
      targetType: type,
      targetId,
      message,
      agreedFee,
    } = validate(
      {
        targetType: Joi.string().valid('request', 'job').required(),
        targetId: oid,
        message: text(700),
        agreedFee: Joi.number().integer().min(0).default(0),
      },
      req.body,
    );
    checkPublic(message);
    assert(agreedFee === fee(), 'Phí kết nối đã thay đổi. Tải lại trang để xác nhận mức phí.', 409);
    const { Model, target } = posts[type];
    const { post, application } = await transaction(async () => {
      await approved(req.user.id);
      const post = await Model.findOneAndUpdate(
        { _id: targetId, ...(await visibleFilter(type)) },
        { $currentDate: { updated_at: true } },
      );
      assert(post, 'Tin đã đóng hoặc không khả dụng.', 409);
      const application = await Application.create({
        target_type: target,
        connection_fee: agreedFee,
        target_id: targetId,
        tutor_id: req.user.id,
        message,
      });
      return { post, application };
    });
    await notify(
      req,
      ownerId(post),
      'application',
      'Có gia sư mới ứng tuyển vào tin của bạn.',
      `/dashboard/posts/${type}/${post.id}`,
    );
    return present(application);
  }, 201),
);
router.get(
  '/applications/mine',
  ...guard('tutor'),
  endpoint(async (req) => {
    const query = queryFor(req);
    const page = await paginate(Application, { tutor_id: req.user.id, ...state(query) }, query);
    const items = await Promise.all(
      page.items.map(async (row) => {
        const type = targetType(row.target_type);
        const post = await posts[type].Model.findById(row.target_id).populate('subject_id');
        return {
          ...present(row),
          type,
          title: post ? postTitle(post) : 'Tin đã rút',
          open: post?.status === 'open',
        };
      }),
    );
    return { ...page, items };
  }),
);
router.patch(
  '/applications/:id',
  ...guard('student', 'center'),
  endpoint(async (req) => {
    const { action, reason } = validate(
      { action: Joi.string().valid('accept', 'reject').required(), reason: text(500) },
      req.body,
    );
    const accepted = action === 'accept';
    const application = await transaction(async () => {
      const row = await Application.findOne({ _id: req.params.id, status: 'pending' });
      assert(row, 'Đơn đã được xử lý.', 409);
      const type = targetType(row.target_type);
      const { Model, owner } = posts[type];
      const post = await Model.findOne({ _id: row.target_id, [owner]: req.user.id, deleted_at: null });
      assert(post, 'Chỉ chủ tin mới được xử lý đơn.', 403);
      assert(
        post.status === 'open' && (!post.deadline || post.deadline > new Date()),
        'Tin không còn mở.',
        409,
      );
      if (type === 'job') await approved(req.user.id, 'center');
      row.reason = reason;
      row.status = accepted ? 'accepted' : 'rejected';
      if (accepted) {
        await approved(row.tutor_id);
        const match = await Match.create({
          [owner]: req.user.id,
          tutor_id: row.tutor_id,
          source_id: post.id,
          fee: post.budget || post.salary,
        });
        await Conversation.create({ match_id: match.id, participants: [req.user.id, row.tutor_id] });
        await createFee(match, row.connection_fee);
        row.match_id = match.id;
        if (type === 'job') post.filled++;
        if (type === 'request' || post.filled >= post.quantity) {
          post.status = 'closed';
          await Application.updateMany(
            { target_id: post.id, _id: { $ne: row.id }, status: 'pending' },
            { status: 'rejected', reason: 'Tin đã nhận đủ gia sư.' },
          );
        }
        await post.save();
      }
      await row.save();
      await audit(req, action, 'application', row.id, reason);
      return row;
    });
    await notify(
      req,
      application.tutor_id,
      'application',
      accepted ? 'Bạn đã được nhận lớp.' : 'Đơn ứng tuyển không được chọn.',
      accepted ? `/dashboard/classes/${application.match_id}` : '/dashboard/applications',
    );
    return present(application);
  }),
);
const memberQuery = (id) => ({ $or: [{ student_id: id }, { center_id: id }, { tutor_id: id }] });
const partnerId = (match, id) => (String(match.tutor_id) === id ? ownerId(match) : match.tutor_id);
async function matchView(match, user, details = false) {
  const partner = await User.findOne({
    _id: partnerId(match, user.id),
    deleted_at: null,
    status: { $ne: 'locked' },
  });
  const profile = partner && (await profiles[partner.role].findOne({ user_id: partner.id }));
  const post = await posts[match.center_id ? 'job' : 'request'].Model.findById(match.source_id).populate(
    'subject_id',
  );
  const view = {
    ...present(match),
    title: postTitle(post),
    schedule: post.schedule || post.preferred_schedule,
    partner: {
      id: partner?.id,
      name: profile?.full_name || profile?.name || 'Thành viên',
      avatar: profile?.avatar || profile?.logo,
    },
  };
  if (details) {
    view.conversationId = (await Conversation.findOne({ match_id: match._id }))?.id;
    view.review = present(await Review.findOne({ match_id: match._id }));
    if (partner && match.status !== 'cancelled')
      view.contact = {
        phone: profile?.phone || partner.phone,
        email: partner.email,
        address: decrypt(profile?.address_detail || profile?.address),
      };
  }
  return view;
}
router.get(
  '/matches/mine',
  ...members,
  endpoint(async (req) => {
    const query = queryFor(req);
    const page = await paginate(Match, { ...memberQuery(req.user.id), ...state(query) }, query);
    return { ...page, items: await Promise.all(page.items.map((row) => matchView(row, req.user))) };
  }),
);
router.get(
  '/matches/:id',
  ...members,
  endpoint(async (req) => {
    const match = await Match.findOne({ _id: req.params.id, ...memberQuery(req.user.id) });
    assert(match, 'Bạn không thuộc lớp này.', 403);
    return matchView(match, req.user, true);
  }),
);
router.patch(
  '/matches/:id',
  ...members,
  endpoint(async (req) => {
    const { action, reason, trialDate } = validate(
      {
        action: Joi.string().valid('schedule_trial', 'confirm_trial', 'finish', 'cancel').required(),
        reason: text(500),
        trialDate: Joi.date().iso(),
      },
      req.body,
    );
    const transitions = {
      schedule_trial: ['trial', 'trial'],
      confirm_trial: ['trial', 'active'],
      finish: ['active', 'finished'],
      cancel: [{ $in: ['trial', 'active'] }, 'cancelled'],
    };
    const [previous, status] = transitions[action];
    if (action === 'schedule_trial')
      assert(trialDate && trialDate > new Date(), 'Hãy chọn thời gian trong tương lai.', 400);
    if (action === 'cancel') assert(reason, 'Vui lòng nhập lý do hủy.', 400);
    const change = {
      status,
      ...(action === 'schedule_trial' ? { trial_date: trialDate } : {}),
      ...(action === 'confirm_trial' ? { start_date: new Date() } : {}),
      ...(action === 'cancel' ? { cancel_reason: reason } : {}),
    };
    const match = await Match.findOneAndUpdate(
      { _id: req.params.id, ...memberQuery(req.user.id), status: previous },
      change,
      { new: true },
    );
    assert(match, 'Không thể thực hiện ở trạng thái này.', 409);
    await audit(req, action, 'match', match.id, reason);
    await notify(
      req,
      partnerId(match, req.user.id),
      'class',
      'Lịch học hoặc trạng thái lớp vừa thay đổi.',
      `/dashboard/classes/${match.id}`,
    );
    return present(match);
  }),
);
router.post(
  '/reviews',
  ...guard('student', 'center'),
  endpoint(async (req) => {
    const { matchId, rating, comment } = validate(
      { matchId: oid, rating: Joi.number().integer().min(1).max(5).required(), comment: text(900) },
      req.body,
    );
    checkPublic(comment);
    return transaction(async () => {
      const match = await Match.findOne({
        _id: matchId,
        ...memberQuery(req.user.id),
        status: { $in: ['active', 'finished'] },
      });
      assert(match, 'Chỉ đánh giá sau khi xác nhận học thử.', 403);
      const review = await Review.create({
        match_id: matchId,
        reviewer_id: req.user.id,
        reviewee_id: match.tutor_id,
        rating,
        comment,
      });
      await refreshRating(match.tutor_id);
      return present(review);
    });
  }, 201),
);
async function refreshRating(tutorId) {
  const [stats] = await Review.aggregate([
    { $match: { reviewee_id: tutorId, status: 'visible' } },
    { $group: { _id: null, avg: { $avg: '$rating' }, total: { $sum: 1 } } },
  ]);
  await TutorProfile.updateOne(
    { user_id: tutorId },
    { rating_count: stats?.total || 0, rating_avg: Math.round((stats?.avg || 0) * 10) / 10 },
  );
}
module.exports = { router, refreshRating };
