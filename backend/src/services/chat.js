const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { origin } = require('../config');
const { Conversation, Message, Match } = require('../models');
const { authenticate } = require('../middlewares/auth.middleware');
const { assert, oid, required, validate, transaction, notify, present } = require('../utils/http');
async function conversation(id, user) {
  const room = await Conversation.findOne({ _id: id, participants: user.id });
  assert(room, 'Bạn không thuộc cuộc trò chuyện này.', 403);
  return room;
}
function messageView(record) {
  const { attachments, ...row } = present(record);
  return { ...row, hasAttachment: !!attachments?.length };
}
async function send(app, user, body, attachment) {
  const { conversationId, content } = validate({ conversationId: oid, content: required(2000) }, body);
  const room = await conversation(conversationId, user);
  assert(await Match.exists({ _id: room.match_id, status: { $ne: 'cancelled' } }), 'Lớp đã hủy.', 409);
  const message = await transaction(async () => {
    const message = await Message.create({
      conversation_id: room.id,
      sender_id: user.id,
      content,
      attachments: attachment ? [attachment] : [],
    });
    await Conversation.updateOne(
      { _id: room.id },
      { last_message: content, last_message_at: new Date() },
    );
    return messageView(message);
  });
  app.get('io')?.to(room.participants.map(String)).emit('new_message', message);
  await notify(
    { app },
    room.participants.find((id) => !id.equals(user.id)),
    'message',
    'Bạn có tin nhắn mới.',
    `/dashboard/messages/${room.id}`,
  );
  return message;
}
function sockets(server, app) {
  const io = new Server(server, { cors: { origin, credentials: true }, maxHttpBufferSize: 16384 });
  app.set('io', io);
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      const user = await authenticate(token);
      if (!user) return next(new Error('UNAUTHORIZED'));
      socket.data = { userId: user.id, claims: jwt.decode(token) };
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });
  io.on('connection', (socket) => {
    const { userId, claims } = socket.data;
    socket.join([userId, `session:${claims.sid}`]);
    const timeout = setTimeout(() => socket.disconnect(true), claims.exp * 1000 - Date.now());
    socket.on('disconnect', () => clearTimeout(timeout));
    let sent = [];
    socket.on('send_message', async (body, ack) => {
      if (typeof ack !== 'function')
        ack = (response) => {
          if (!response.success) socket.emit('message_error', response);
        };
      try {
        sent = sent.filter((time) => Date.now() - time < 10000);
        assert(sent.length < 15, 'Vui lòng gửi chậm hơn.', 429);
        sent.push(Date.now());
        const user = await authenticate(socket.handshake.auth.token);
        assert(user, 'Phiên đã hết hạn.', 401);
        ack({ success: true, data: await send(app, user, body) });
      } catch (error) {
        ack({ success: false, message: error.statusCode ? error.message : 'Gửi tin thất bại.' });
      }
    });
  });
  return io;
}
module.exports = { conversation, messageView, send, sockets };
