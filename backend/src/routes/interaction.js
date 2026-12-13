const router = require('express').Router();
const Joi = require('joi');
const {
  User,
  Review,
  ClassRequest,
  CenterJob,
  Conversation,
  Message,
  Notification,
  Report,
  Favorite,
} = require('../models');
const {
  endpoint,
  assert,
  oid,
  validate,
  present,
  required,
  text,
  snake,
  paging,
  paginate,
} = require('../utils/http');
const { verifyToken } = require('../middlewares/auth.middleware');
const { profiles } = require('../services/profiles');
const { publicTutor, publicPost, targetType } = require('../services/catalog');
const { send, conversation, messageView } = require('../services/chat');
const { upload, download, store } = require('../services/files');
router.use(['/conversations', '/notifications', '/reports', '/favorites'], verifyToken);
router.get(
  '/conversations',
  endpoint(async (req) => {
    const rooms = await Conversation.find({ participants: req.user.id }).sort({ last_message_at: -1 });
    return Promise.all(
      rooms.map(async (room) => {
        const partner = await User.findById(room.participants.find((id) => !id.equals(req.user.id)));
        const profile =
          partner &&
          !partner.deleted_at &&
          (await profiles[partner.role].findOne({ user_id: partner.id }));
        const unread = await Message.countDocuments({
          conversation_id: room.id,
          sender_id: { $ne: req.user.id },
          is_read: false,
        });
        return {
          ...present(room),
          unread,
          partner: {
            id: partner?.id,
            name: profile?.name || profile?.full_name || 'Thành viên',
            avatar: profile?.avatar || profile?.logo,
          },
        };
      }),
    );
  }),
);
router.get(
  '/conversations/:id/messages',
  endpoint(async (req) => {
    const room = await conversation(req.params.id, req.user);
    const { before, limit } = validate(
      { before: oid.optional(), limit: paging.limit.default(40) },
      req.query,
    );
    const rows = await Message.find({
      conversation_id: room.id,
      ...(before ? { _id: { $lt: before } } : {}),
    })
      .sort({ _id: -1 })
      .limit(limit);
    await Message.updateMany(
      { _id: { $in: rows.map((row) => row.id) }, sender_id: { $ne: req.user.id } },
      { is_read: true },
    );
    return rows.reverse().map(messageView);
  }),
);
router.post(
  '/conversations/:id/messages',
  upload,
  endpoint(async (req) => {
    await conversation(req.params.id, req.user);
    const file = req.file && (await store(req.file));
    return send(
      req.app,
      req.user,
      { conversationId: req.params.id, content: req.body.content || (file ? 'Tài liệu đính kèm' : '') },
      file?.key,
    );
  }, 201),
);
router.get(
  '/conversations/:id/files/:message',
  endpoint(async (req, res) => {
    await conversation(req.params.id, req.user);
    const message = await Message.findOne({
      _id: validate(oid, req.params.message),
      conversation_id: req.params.id,
    });
    assert(message?.attachments.length);
    await download(res, message.attachments[0]);
  }),
);
router.get(
  '/notifications',
  endpoint(async (req) => {
    const filter = { user_id: req.user.id };
    const page = await paginate(Notification, filter, validate(paging, req.query));
    return {
      ...page,
      items: page.items.map(present),
      unread: await Notification.countDocuments({ ...filter, is_read: false }),
    };
  }),
);
router.patch(
  '/notifications/read-all',
  endpoint((req) => Notification.updateMany({ user_id: req.user.id }, { is_read: true })),
);
router.patch(
  '/notifications/:id/read',
  endpoint(async (req) => {
    const note = await Notification.findOneAndUpdate(
      { _id: req.params.id, user_id: req.user.id },
      { is_read: true },
      { new: true },
    );
    assert(note);
    return present(note);
  }),
);
router.post(
  '/reports',
  endpoint(async (req) => {
    const targets = { user: User, class_request: ClassRequest, center_job: CenterJob, review: Review };
    const data = validate(
      {
        targetType: Joi.string()
          .valid(...Object.keys(targets))
          .required(),
        targetId: oid,
        reason: required(1000),
        evidence: text(1000),
      },
      req.body,
    );
    assert(await targets[data.targetType].exists({ _id: data.targetId }));
    return present(await Report.create({ ...snake(data), reporter_id: req.user.id }));
  }, 201),
);
const favorite = {
  targetType: Joi.string().valid('tutor', 'class_request', 'center_job').required(),
  targetId: oid,
};
const lookup = ({ targetType: type, targetId }) =>
  type === 'tutor' ? publicTutor(targetId) : publicPost(targetType(type), targetId);
router.post(
  '/favorites',
  endpoint(async (req) => {
    const data = validate(favorite, req.body);
    await lookup(data);
    return present(await Favorite.create({ ...snake(data), user_id: req.user.id }));
  }, 201),
);
router.delete(
  '/favorites',
  endpoint((req) =>
    Favorite.deleteOne({ ...snake(validate(favorite, req.body)), user_id: req.user.id }),
  ),
);
router.get(
  '/favorites',
  endpoint(async (req) => {
    const rows = await Favorite.find({ user_id: req.user.id }).sort({ created_at: -1 });
    if (req.query.compact === '1') return rows.map(present);
    return Promise.all(
      rows.map(async (record) => {
        const row = present(record);
        try {
          return { ...row, item: await lookup(row) };
        } catch (error) {
          if (error.statusCode === 404) return row;
          throw error;
        }
      }),
    );
  }),
);
module.exports = router;
