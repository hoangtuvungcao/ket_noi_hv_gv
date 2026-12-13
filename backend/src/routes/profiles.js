const router = require('express').Router();
const Joi = require('joi');
const jwt = require('jsonwebtoken');
const {
  Subject,
  TutorSubject,
  TutorAvailability,
  TutorDocument,
  User,
  RefreshToken,
} = require('../models');
const { verifyToken } = require('../middlewares/auth.middleware');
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
  audit,
} = require('../utils/http');
const { encrypt } = require('../utils/crypto.util');
const { getProfile, profiles, documents, pending } = require('../services/profiles');
const { upload, store, signedURL, download } = require('../services/files');
const basic = {
  fullName: required(80),
  dob: Joi.date().iso().max('now').allow(null, ''),
  gender: Joi.string().valid('male', 'female', 'other'),
  province: text(80),
};
const schemas = {
  student: {
    ...basic,
    gradeLevel: text(60),
    district: text(80),
    addressDetail: text(300),
    learningGoal: text(1000),
  },
  tutor: {
    ...basic,
    idCardNo: Joi.string()
      .pattern(/^\d{12}$/)
      .allow(''),
    university: text(),
    major: text(),
    degree: text(),
    occupation: text(),
    experienceYears: Joi.number().integer().min(0).max(80),
    bio: text(1500),
    teachingMode: mode,
    teachingAreas: Joi.array().items(required(80)).max(30),
    rateMin: money,
    rateMax: money,
  },
  center: {
    name: required(),
    businessLicenseNo: text(80),
    address: text(300),
    phone: Joi.string().pattern(/^0\d{9}$/),
    description: text(1500),
  },
};
for (const [role, Model] of Object.entries(profiles)) {
  const route = `/${role}s/me`;
  router.get(
    route,
    ...guard(role),
    endpoint((req) => getProfile(req.user)),
  );
  router.put(
    route,
    ...guard(role),
    endpoint(async (req) => {
      const body = validate(schemas[role], req.body);
      if (role === 'tutor') {
        checkPublic(
          body.fullName,
          body.bio,
          body.university,
          body.major,
          body.occupation,
          body.degree,
          body.province,
          body.teachingAreas || [],
        );
        if (!body.idCardNo) delete body.idCardNo;
      }
      if (role === 'center') checkPublic(body.name, body.description);
      for (const key of ['idCardNo', 'addressDetail', 'address'])
        if (key in body) body[key] = encrypt(body[key]);
      await transaction(async () => {
        const profile = await Model.findOne({ user_id: req.user.id });
        profile.set(snake(body));
        if (role === 'tutor')
          assert(
            profile.rate_min <= profile.rate_max,
            'Học phí tối đa phải lớn hơn hoặc bằng mức tối thiểu.',
            400,
          );
        const resubmit =
          role !== 'student' && (profile.isModified() || profile.verification_status === 'rejected');
        await profile.save();
        if (resubmit) await pending(req.user);
      });
      return getProfile(req.user);
    }),
  );
  router.post(
    `${route}/avatar`,
    ...guard(role),
    upload,
    endpoint(async (req) => {
      const { key } = await store(req.file, true);
      const avatar = '/avatars/' + key;
      await Model.updateOne(
        { user_id: req.user.id },
        { [role === 'center' ? 'logo' : 'avatar']: avatar },
      );
      return { avatar };
    }),
  );
  if (role === 'student') continue;
  const files = route + (role === 'center' ? '/license' : '/documents');
  router.get(
    files,
    ...guard(role),
    endpoint(async (req) =>
      (await documents(req.user.id)).map((row) => ({ ...row, url: signedURL(row.id, req.user) })),
    ),
  );
  router.post(
    files,
    ...guard(role),
    upload,
    endpoint(async (req) => {
      const type =
        role === 'center'
          ? 'license'
          : validate(
              Joi.string().valid('cccd', 'degree', 'certificate', 'student_card').required(),
              req.body.type,
            );
      const { key, mime } = await store(req.file);
      const record = await transaction(async () => {
        await pending(req.user);
        const filter = { tutor_id: req.user.id, type };
        await TutorDocument.updateMany({ ...filter, archived_at: null }, { archived_at: new Date() });
        return TutorDocument.create({ ...filter, file_key: key, mime });
      });
      return { id: record.id, type, status: record.status };
    }, 201),
  );
}
router.get(
  '/documents/:id',
  verifyToken,
  endpoint(async (req, res) => {
    let ticket;
    try {
      ticket = jwt.verify(req.query.ticket, process.env.JWT_SECRET, { audience: 'document' });
    } catch {}
    assert(
      ticket?.viewer === req.user.id &&
        ticket.id === req.params.id &&
        ticket.version === req.user.session_version,
      'Đường dẫn hết hạn, vui lòng tải lại trang.',
      403,
    );
    const doc = await TutorDocument.findOne({ _id: req.params.id, archived_at: null });
    assert(
      doc && (req.user.role === 'admin' || doc.tutor_id.equals(req.user.id)),
      'Tài liệu riêng tư.',
      403,
    );
    await audit(req, 'read_document', doc.type, doc.id);
    await download(res, doc.file_key);
  }),
);
const hour = Joi.string()
  .pattern(/^([01]\d|2[0-3]):[0-5]\d$/)
  .required();
const teaching = {
  subjects: [TutorSubject, { subjectId: oid, level: required(60), pricePerSession: money.required() }],
  availability: [
    TutorAvailability,
    { dayOfWeek: Joi.number().integer().min(2).max(8).required(), startTime: hour, endTime: hour },
  ],
};
for (const [name, [Model, schema]] of Object.entries(teaching)) {
  router.put(
    '/tutors/me/' + name,
    ...guard('tutor'),
    endpoint(async (req) => {
      const rows = validate(Joi.array().max(60).items(schema), req.body);
      if (name === 'availability') {
        rows.sort(
          (left, right) =>
            left.dayOfWeek - right.dayOfWeek || left.startTime.localeCompare(right.startTime),
        );
        rows.forEach((row, index) => {
          const prev = rows[index - 1];
          assert(
            row.startTime < row.endTime &&
              (row.dayOfWeek !== prev?.dayOfWeek || row.startTime >= prev.endTime),
            'Lịch trùng hoặc thời gian kết thúc không hợp lệ.',
            400,
          );
        });
      } else {
        const ids = [...new Set(rows.map((row) => row.subjectId))];
        assert(
          (await Subject.countDocuments({ _id: { $in: ids }, deleted_at: null })) === ids.length,
          'Môn học không còn khả dụng.',
          400,
        );
        rows.forEach((row) => checkPublic(row.level));
      }
      await transaction(async () => {
        await Model.deleteMany({ tutor_id: req.user.id });
        if (rows.length)
          await Model.insertMany(rows.map((row) => ({ ...snake(row), tutor_id: req.user.id })));
        if (name === 'subjects') {
          const prices = rows.map((row) => row.pricePerSession);
          await profiles.tutor.updateOne(
            { user_id: req.user.id },
            {
              rate_min: prices.length ? Math.min(...prices) : 0,
              rate_max: prices.length ? Math.max(...prices) : 0,
            },
          );
          if (!prices.length) await pending(req.user);
        }
      });
      return rows;
    }),
  );
}
router.delete(
  '/users/me',
  ...guard('student', 'tutor', 'center'),
  endpoint(async (req, res) => {
    const { password } = validate({ password: required(72) }, req.body);
    const user = await User.findById(req.user.id).select('+password_hash');
    assert(await user.comparePassword(password), 'Mật khẩu chưa đúng.', 400);
    await transaction(async () => {
      await User.updateOne(
        { _id: user.id },
        { deleted_at: new Date(), status: 'locked', $inc: { session_version: 1 } },
      );
      await RefreshToken.updateMany({ user_id: user.id }, { revoked: true });
      await audit(req, 'deactivate', 'user', user.id);
    });
    req.app.get('io')?.in(user.id).disconnectSockets(true);
    res.clearCookie('refreshToken');
  }),
);
module.exports = router;
