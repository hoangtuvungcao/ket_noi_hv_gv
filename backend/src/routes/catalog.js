const router = require('express').Router();
const Joi = require('joi');
const { Subject, TutorProfile, Application, Review, StudentProfile, Center } = require('../models');
const {
  endpoint,
  validate,
  guard,
  assert,
  money,
  mode,
  text,
  required,
  oid,
  snake,
  transaction,
  checkPublic,
  paging,
  paginate,
  regex,
  present,
} = require('../utils/http');
const { publicTutors, approved } = require('../services/profiles');
const {
  posts,
  visibleFilter,
  postView,
  publicPost,
  tutorFilter,
  publicTutor,
  scoreTutor,
} = require('../services/catalog');
const search = {
  ...paging,
  q: text(80),
  subject: oid.optional(),
  level: text(60),
  province: text(80),
  mode,
  sort: Joi.string().valid('-createdAt', 'price', '-price', '-rating', '-created_at'),
};
const order = (sort, field) =>
  ({
    price: { [field]: 1 },
    '-price': { [field]: -1 },
    '-rating': { rating_avg: -1, rating_count: -1 },
  })[sort];
router.get(
  '/subjects',
  endpoint(async () =>
    (await Subject.find({ deleted_at: null }).sort({ created_at: 1, _id: 1 })).map(present),
  ),
);
router.get(
  '/tutors',
  endpoint(async (req) => {
    const query = validate(
      {
        ...search,
        gender: Joi.string().valid('male', 'female', 'other'),
        priceMin: money,
        priceMax: money,
        minRating: Joi.number().min(0).max(5),
      },
      req.query,
    );
    const page = await paginate(
      TutorProfile,
      await tutorFilter(query),
      query,
      order(query.sort, 'rate_min'),
    );
    return { ...page, items: await publicTutors(page.items) };
  }),
);
async function reviews(id, query) {
  const page = await paginate(Review, { reviewee_id: id, status: 'visible' }, query);
  const ids = page.items.map((row) => row.reviewer_id);
  const people = [
    ...(await StudentProfile.find({ user_id: { $in: ids } })),
    ...(await Center.find({ user_id: { $in: ids } })),
  ];
  const names = new Map(people.map((row) => [String(row.user_id), row.name || row.full_name]));
  return {
    ...page,
    items: page.items.map((row) => ({
      id: row._id,
      comment: row.comment,
      rating: row.rating,
      createdAt: row.created_at,
      reviewerName: (names.get(String(row.reviewer_id)) || 'Học viên').split(' ').at(-1)[0] + '***',
    })),
  };
}
router.get(
  '/tutors/:id/reviews',
  endpoint(async (req) => {
    await publicTutor(req.params.id);
    return reviews(req.params.id, validate(paging, req.query));
  }),
);
router.get(
  '/tutors/:id',
  endpoint(async (req) => ({
    ...(await publicTutor(req.params.id)),
    reviews: await reviews(req.params.id, { page: 1, limit: 6 }),
  })),
);
const common = { subjectId: oid, level: required(60), province: required(80) };
const schemas = {
  request: {
    ...common,
    currentLevelDesc: text(500),
    mode: mode.required(),
    district: required(80),
    budget: money.required(),
    sessionsPerWeek: Joi.number().integer().min(1).max(14).required(),
    preferredSchedule: required(180),
    tutorGenderPref: Joi.string().valid('male', 'female', 'any'),
    description: required(1200),
  },
  job: {
    ...common,
    province: text(80),
    salary: money.required(),
    requirements: required(1200),
    location: required(),
    schedule: required(),
    quantity: Joi.number().integer().min(1).max(100).required(),
    deadline: Joi.date().iso().greater('now').required(),
  },
};
for (const [type, { Model, owner, role, route }] of Object.entries(posts)) {
  const base = '/' + route;
  router.get(
    base,
    endpoint(async (req) => {
      const query = validate(
        { ...search, budgetMin: money, salaryMin: money, priceMax: money },
        req.query,
      );
      const filter = await visibleFilter(type);
      const price = type === 'job' ? 'salary' : 'budget';
      if (query.subject) filter.subject_id = query.subject;
      if (query.level) filter.level = query.level;
      if (query.province) filter.province = regex(query.province);
      if (query.mode && type === 'request') filter.mode = { $in: [query.mode, 'both'] };
      if (query.q) {
        const term = regex(query.q);
        filter.$or = [
          { subject_id: { $in: await Subject.distinct('_id', { name: term }) } },
          { level: term },
          { [type === 'job' ? 'requirements' : 'description']: term },
        ];
      }
      const min = query.salaryMin || query.budgetMin;
      if (min || query.priceMax)
        filter[price] = {
          ...(min ? { $gte: min } : {}),
          ...(query.priceMax ? { $lte: query.priceMax } : {}),
        };
      const page = await paginate(Model, filter, query, order(query.sort, price), 'subject_id');
      return { ...page, items: page.items.map((row) => postView(row)) };
    }),
  );
  router.get(
    base + '/mine',
    ...guard(role),
    endpoint(async (req) => {
      const query = validate({ ...paging, status: text(30) }, req.query);
      const page = await paginate(
        Model,
        { [owner]: req.user.id, deleted_at: null, ...(query.status ? { status: query.status } : {}) },
        query,
        undefined,
        'subject_id',
      );
      const counts = await Application.aggregate([
        { $match: { target_id: { $in: page.items.map((row) => row._id) } } },
        { $group: { _id: '$target_id', count: { $sum: 1 } } },
      ]);
      return {
        ...page,
        items: page.items.map((row) => ({
          ...postView(row, true),
          applicationCount: counts.find((count) => count._id.equals(row._id))?.count || 0,
        })),
      };
    }),
  );
  const own = async (req) => {
    const post = await Model.findOne({ _id: req.params.id, [owner]: req.user.id, deleted_at: null });
    assert(post, 'Chỉ chủ tin được truy cập.', 403);
    return post;
  };
  router.get(
    base + '/:id/manage',
    ...guard(role),
    endpoint(async (req) => postView(await (await own(req)).populate('subject_id'), true)),
  );
  router.get(
    base + '/:id',
    endpoint((req) => publicPost(type, req.params.id)),
  );
  const save = async (req) => {
    const data = validate(schemas[type], req.body);
    checkPublic(
      ...Object.entries(data)
        .filter(([key, value]) => key !== 'subjectId' && typeof value === 'string')
        .map(([, value]) => value),
    );
    if (role === 'center') await approved(req.user.id, role);
    assert(
      await Subject.exists({ _id: data.subjectId, deleted_at: null }),
      'Môn học không còn khả dụng.',
      400,
    );
    const fields = {
      ...snake(data),
      [owner]: req.user.id,
      status: 'pending_review',
      reject_reason: '',
      reviewed_by: null,
      reviewed_at: null,
    };
    if (type === 'job' && !fields.province) fields.province = fields.location;
    if (!req.params.id) return present(await Model.create(fields));
    const record = await Model.findOneAndUpdate(
      {
        _id: req.params.id,
        [owner]: req.user.id,
        deleted_at: null,
        status: { $in: ['open', 'pending_review', 'rejected'] },
        ...(type === 'job' ? { filled: 0 } : {}),
      },
      fields,
      { new: true },
    );
    assert(record, 'Tin không thể chỉnh sửa.', 409);
    return present(record);
  };
  router.post(base, ...guard(role), endpoint(save, 201));
  router.put(base + '/:id', ...guard(role), endpoint(save));
  router.delete(
    base + '/:id',
    ...guard(role),
    endpoint((req) =>
      transaction(async () => {
        const record = await Model.findOneAndUpdate(
          { _id: req.params.id, [owner]: req.user.id, deleted_at: null, status: { $ne: 'closed' } },
          { deleted_at: new Date(), status: 'cancelled' },
        );
        assert(record, 'Không thể rút tin.', 409);
        await Application.updateMany(
          { target_id: record.id, status: 'pending' },
          { status: 'rejected', reason: 'Chủ tin đã rút tin.' },
        );
      }),
    ),
  );
  router.get(
    base + '/:id/applications',
    ...guard(role),
    endpoint(async (req) => {
      const post = await own(req);
      const rows = await Application.find({ target_id: post.id }).sort({ created_at: -1 });
      const filter = await tutorFilter();
      const profiles = await publicTutors(
        await TutorProfile.find({
          ...filter,
          $and: [{ user_id: { $in: rows.map((row) => row.tutor_id) } }],
        }),
      );
      return rows.map((row) => ({
        ...present(row),
        applicationId: row.id,
        tutor: profiles.find((profile) => row.tutor_id.equals(profile.id)),
      }));
    }),
  );
  if (type === 'request')
    router.get(
      base + '/:id/suggestions',
      ...guard(role),
      endpoint(async (req) => {
        const post = await own(req);
        const filter = await tutorFilter({ subject: post.subject_id });
        const tutors = await publicTutors(
          await TutorProfile.find(filter).sort({ rating_count: -1 }).limit(300),
        );
        return tutors
          .map((tutor) => scoreTutor(tutor, post))
          .sort((left, right) => right.score - left.score)
          .slice(0, 10);
      }),
    );
}
module.exports = router;
