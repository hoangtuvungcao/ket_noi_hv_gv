const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { once } = require('node:events');
const mongoose = require('mongoose');
const { io: client } = require('socket.io-client');
const sharp = require('sharp');
const id = crypto.randomBytes(8).toString('hex');
const dbName = 'gsv_test_' + id;
process.env.CONNECTION_FEE = '10000';
process.env.PRIVATE_S3_BUCKET = '';
process.env.TRANSFER_INSTRUCTIONS = 'Chỉ thử nghiệm, không chuyển tiền.';
Object.assign(process.env, {
  NODE_ENV: 'test',
  DB_URI: `mongodb://127.0.0.1:${Number(process.env.TEST_MONGO_PORT) || 27017}/${dbName}?replicaSet=gsv`,
  DATA_DIR: path.join(os.tmpdir(), dbName),
  SMTP_USER: '',
  SMTP_PASS: '',
  JWT_SECRET: crypto.randomBytes(32).toString('hex'),
  JWT_REFRESH_SECRET: crypto.randomBytes(32).toString('hex'),
  ENCRYPTION_KEY: crypto.randomBytes(16).toString('hex'),
});
const { connect, dataDir } = require('../src/config');
const app = require('../src/app');
const {
  User,
  OtpCode,
  Match,
  Conversation,
  Application,
  ClassRequest,
  Payment,
} = require('../src/models');
const { sockets } = require('../src/services/chat');
const mail = require('../src/utils/email.util');
const { encrypt, decrypt, maskIdCard } = require('../src/utils/crypto.util');
const codes = new Map();
mail.sendOtpEmail = async (email, code) => {
  codes.set(email, code);
  return true;
};
const server = require('node:http').createServer(app);
const io = sockets(server, app);
const password = crypto.randomBytes(12).toString('hex');
let url;
before(async () => {
  await connect();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  io.close();
  server.close();
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName)
    await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await fs.rm(dataDir, { recursive: true, force: true });
});
function account(role, index) {
  const person = { email: `${role}${index}@example.test`, phone: `090100000${index}`, role };
  const call = async (method, route, body, expected = 200) => {
    const multi = body instanceof FormData;
    const response = await fetch(url + '/api/v1' + route, {
      method,
      headers: {
        ...(!multi && body ? { 'Content-Type': 'application/json' } : {}),
        ...(person.token ? { Authorization: 'Bearer ' + person.token } : {}),
        ...(person.cookie ? { Cookie: person.cookie } : {}),
      },
      body: multi ? body : JSON.stringify(body),
    });
    if (response.headers.get('set-cookie'))
      person.cookie = response.headers.get('set-cookie').split(';')[0];
    if (response.headers.get('content-disposition')) {
      assert.equal(response.status, expected);
      return response.arrayBuffer();
    }
    const result = await response.json();
    assert.equal(
      response.status,
      expected,
      `${method} ${route.split('?')[0]}: ${result.error?.message || 'trạng thái không đúng'}`,
    );
    assert.equal(result.success, expected < 400);
    return result.data;
  };
  person.get = (route, expected) => call('GET', route, undefined, expected);
  person.post = (route, body, expected) => call('POST', route, body, expected);
  person.put = (route, body, expected) => call('PUT', route, body, expected);
  person.patch = (route, body, expected) => call('PATCH', route, body, expected);
  person.delete = (route, body) => call('DELETE', route, body);
  person.login = async () => {
    const result = await person.post('/auth/login', { email: person.email, password });
    person.token = result.accessToken;
    person.id = result.user.id;
  };
  person.register = async () => {
    const { role, email, phone } = person;
    await person.post('/auth/register', { email, password, role, phone, agreeTerms: true }, 201);
    assert.notEqual((await OtpCode.findOne({ email })).otp_hash, codes.get(email));
    await person.post('/auth/verify-otp', { email, otp: codes.get(email) });
    await person.login();
  };
  return person;
}
const student = account('student', 1),
  tutor = account('tutor', 2),
  center = account('center', 3),
  admin = account('admin', 4),
  guest = account('guest', 5);
async function document(type) {
  const image = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#1777ac' } })
    .png()
    .toBuffer();
  const data = new FormData();
  if (type) data.append('type', type);
  data.append('file', new Blob([image], { type: 'image/png' }), 'fixture.png');
  return data;
}
let subjectId, post, application, matchId, room;
test('01 · Mã hóa, giải mã và che số căn cước', () => {
  const value = '000000000001';
  const encrypted = encrypt(value);
  assert.notEqual(encrypted, value);
  assert.equal(decrypt(encrypted), value);
  assert.equal(maskIdCard(value), '******0001');
});
test('02 · Đăng ký và xác thực ba vai trò, làm mới phiên', async () => {
  await student.register();
  await tutor.register();
  await center.register();
  await User.create({
    email: admin.email,
    password_hash: password,
    role: 'admin',
    super_admin: true,
    status: 'active',
    email_verified: true,
  });
  await admin.login();
  assert.ok((await student.post('/auth/refresh', {})).accessToken);
  assert.equal((await tutor.get('/users/me')).status, 'pending');
});
test('03 · Danh mục và hồ sơ học viên', async () => {
  const subject = await admin.post('/admin/subjects', { name: 'Toán', level: 'THPT' }, 201);
  subjectId = subject.id;
  assert.equal((await guest.get('/subjects')).length, 1);
  const profile = await student.put('/students/me', {
    fullName: 'Học viên thử',
    addressDetail: 'Địa chỉ mẫu',
    province: 'Hà Nội',
  });
  assert.equal(profile.addressDetail, 'Địa chỉ mẫu');
});
const teacher = {
  fullName: 'Gia sư thử',
  idCardNo: '000000000001',
  degree: 'Cử nhân',
  teachingMode: 'both',
  province: 'Hà Nội',
};
test('04 · Hồ sơ gia sư, học phí, kiểm tra trùng giờ và tài liệu', async () => {
  assert.equal((await tutor.put('/tutors/me', teacher)).idCardNo, '******0001');
  await tutor.put('/tutors/me/subjects', [{ subjectId, level: 'THPT', pricePerSession: 180000 }]);
  const slot = { dayOfWeek: 2, startTime: '18:00', endTime: '21:00' };
  await tutor.put('/tutors/me/availability', [slot, slot], 400);
  await tutor.put('/tutors/me/availability', [slot]);
  for (const type of ['cccd', 'degree'])
    await tutor.post('/tutors/me/documents', await document(type), 201);
  assert.equal((await guest.get('/tutors')).total, 0);
  const entry = await admin.get('/admin/verifications/' + tutor.id);
  assert.equal(entry.documents.length, 2);
  assert.ok((await admin.get(entry.documents[0].url)).byteLength);
  await admin.patch('/admin/verifications/' + tutor.id, { action: 'approve' });
});
test('05 · Tìm theo môn, giá và địa điểm; dữ liệu công khai', async () => {
  const results = await guest.get(
    `/tutors?subject=${subjectId}&priceMax=190000&province=H%C3%A0%20N%E1%BB%99i`,
  );
  assert.equal(results.total, 1);
  assert.equal(results.items[0].subjects.length, 1);
  const detail = await guest.get('/tutors/' + tutor.id);
  for (const field of ['email', 'idCardNo', 'phone', 'addressDetail', 'fileKey'])
    assert.equal(field in detail, false);
});
test('06 · Tin chờ duyệt, từ chối, chỉnh sửa và mở tin', async () => {
  const body = {
    subjectId,
    level: 'THPT',
    mode: 'online',
    province: 'Hà Nội',
    district: 'Cầu Giấy',
    budget: 200000,
    sessionsPerWeek: 2,
    preferredSchedule: 'Thứ 2 19:00',
    description: 'Ôn tập hàm số',
  };
  post = await student.post('/class-requests', body, 201);
  assert.equal((await guest.get('/class-requests')).total, 0);
  const route = '/admin/posts/request/' + post.id;
  await admin.patch(route, { action: 'reject', reason: 'Bổ sung lịch' });
  await student.put('/class-requests/' + post.id, { ...body, description: 'Ôn tập mỗi tuần' });
  await admin.patch(route, { action: 'approve' });
  assert.equal((await guest.get('/class-requests')).total, 1);
});
test('07 · Điểm phù hợp có lý do và lịch trùng', async () => {
  const [suggestion] = await student.get('/class-requests/' + post.id + '/suggestions');
  assert.equal(suggestion.score, 90);
  assert.ok(suggestion.reasons.includes('Trùng lịch'));
});
test('08 · Ứng tuyển một lần và quản lý danh sách ứng viên', async () => {
  const policy = await guest.get('/payments/policy');
  const body = {
    targetType: 'request',
    targetId: post.id,
    message: 'Dạy thử tối thứ hai',
    agreedFee: policy.fee,
  };
  application = await tutor.post('/applications', body, 201);
  await tutor.post('/applications', body, 409);
  assert.equal((await student.get('/class-requests/' + post.id + '/applications')).length, 1);
});
test('09 · Giao dịch chấp nhận tạo một lớp, một phòng và đóng tin', async () => {
  const data = await student.patch('/applications/' + application.id, { action: 'accept' });
  matchId = data.matchId;
  assert.equal(await Match.countDocuments(), 1);
  assert.equal(await Conversation.countDocuments(), 1);
  assert.equal((await guest.get('/class-requests')).total, 0);
  const detail = await tutor.get('/matches/' + matchId);
  assert.equal(detail.contact.email, student.email);
  assert.equal(detail.contact.address, 'Địa chỉ mẫu');
  room = detail.conversationId;
});
test('10 · Hai trình khách Socket.IO nhận và lưu tin nhắn', { timeout: 12000 }, async () => {
  const clients = [student, tutor].map((person) =>
    client(url, { auth: { token: person.token }, transports: ['websocket'], forceNew: true }),
  );
  try {
    await Promise.all(clients.map((socket) => once(socket, 'connect')));
    const receive = once(clients[1], 'new_message');
    const response = await clients[0]
      .timeout(5000)
      .emitWithAck('send_message', { conversationId: room, content: 'Hẹn học lúc 19 giờ.' });
    assert.equal(response.success, true);
    assert.equal((await receive)[0].id, response.data.id);
    assert.equal((await tutor.get(`/conversations/${room}/messages`)).length, 1);
  } finally {
    clients.forEach((socket) => socket.disconnect());
  }
});
test('11 · Gửi tệp trong phòng và đọc thông báo', async () => {
  const record = await student.post(`/conversations/${room}/messages`, await document(), 201);
  assert.ok((await tutor.get(`/conversations/${room}/files/${record.id}`)).byteLength);
  const notices = await tutor.get('/notifications');
  assert.ok(notices.unread > 0);
  await tutor.patch(`/notifications/${notices.items[0].id}/read`, {});
});
test('12 · Đặt lịch, xác nhận học thử, kết thúc và đánh giá duy nhất', async () => {
  for (const action of ['schedule_trial', 'confirm_trial', 'finish'])
    await student.patch('/matches/' + matchId, { action, trialDate: new Date(Date.now() + 86400000) });
  const review = { matchId, rating: 4, comment: 'Giải thích dễ hiểu' };
  await student.post('/reviews', review, 201);
  await student.post('/reviews', review, 409);
  assert.equal((await guest.get('/tutors/' + tutor.id)).ratingAvg, 4);
});
test('13 · Xác minh trung tâm, duyệt tuyển dụng và nhận ứng viên', async () => {
  await center.put('/centers/me', {
    name: 'Trung tâm mẫu',
    address: 'Địa chỉ mẫu',
    businessLicenseNo: 'DEMO',
  });
  await center.post('/centers/me/license', await document(), 201);
  await admin.patch('/admin/verifications/' + center.id, { action: 'approve' });
  const job = await center.post(
    '/center-jobs',
    {
      subjectId,
      level: 'THPT',
      location: 'Hà Nội',
      salary: 190000,
      requirements: 'Dạy nhóm nhỏ',
      schedule: 'Thứ 2',
      quantity: 1,
      deadline: new Date(Date.now() + 86400000),
    },
    201,
  );
  await admin.patch('/admin/posts/job/' + job.id, { action: 'approve' });
  assert.equal((await guest.get('/center-jobs?salaryMin=150000')).total, 1);
  const row = await tutor.post(
    '/applications',
    { targetType: 'job', targetId: job.id, agreedFee: 10000 },
    201,
  );
  const chosen = await center.patch('/applications/' + row.id, { action: 'accept' });
  assert.ok(chosen.matchId);
  assert.equal((await guest.get('/center-jobs')).total, 0);
});
test('14 · Yêu thích, báo cáo, phản hồi, thống kê và nhật ký', async () => {
  const bookmark = { targetType: 'tutor', targetId: tutor.id };
  await student.post('/favorites', bookmark, 201);
  assert.equal((await student.get('/favorites')).length, 1);
  await student.delete('/favorites', bookmark);
  const report = await student.post(
    '/reports',
    { targetType: 'user', targetId: tutor.id, reason: 'Kiểm tra thông tin hồ sơ' },
    201,
  );
  await admin.patch('/admin/reports/' + report.id, {
    status: 'resolved',
    resolution: 'Đã đối chiếu hồ sơ',
  });
  assert.equal((await admin.get('/admin/stats')).matches, 2);
  assert.ok((await admin.get('/admin/audit-logs')).total > 0);
});
test('15 · Sửa bằng cấp chuyển lại chờ duyệt; quản lý trạng thái người dùng', async () => {
  const profile = await tutor.put('/tutors/me', { ...teacher, degree: 'Thạc sĩ' });
  assert.equal(profile.verificationStatus, 'pending');
  assert.equal((await guest.get('/tutors')).total, 0);
  await admin.patch('/admin/users/' + tutor.id, { status: 'locked', reason: 'Xem xét hồ sơ' });
  await admin.patch('/admin/users/' + tutor.id, { status: 'active', reason: 'Hoàn tất' });
  assert.equal((await admin.get('/admin/users?role=tutor')).items[0].status, 'pending');
});
test('16 · Đặt lại và thay mật khẩu, kết thúc phiên', async () => {
  const email = student.email,
    newPassword = crypto.randomBytes(12).toString('hex');
  await student.post('/auth/forgot-password', { email });
  await student.post('/auth/reset-password', { email, otp: codes.get(email), newPassword });
  const result = await student.post('/auth/login', { email, password: newPassword });
  student.token = result.accessToken;
  await student.put('/auth/change-password', { oldPassword: newPassword, newPassword: password });
  await student.login();
  await student.post('/auth/logout', {});
  assert.equal(await OtpCode.countDocuments(), 0);
});
test('17 · Phí tùy chọn chỉ tính vào doanh thu sau khi đối soát', async () => {
  await tutor.login();
  const { items } = await tutor.get('/payments/mine');
  assert.equal(items.length, 2);
  await tutor.patch(`/payments/${items[0].id}/submit`, { transactionId: 'FIXTURE-001' });
  assert.equal((await admin.get('/admin/stats')).revenue, 0);
  await admin.patch('/admin/payments/' + items[0].id, { action: 'confirm' });
  assert.equal((await admin.get('/admin/stats')).revenue, 10000);
});
test('18 · Hai lệnh nhận đồng thời cho một chỗ: chỉ tạo một lớp', async (context) => {
  const otherTutor = account('tutor', 6);
  await otherTutor.register();
  await otherTutor.put('/tutors/me', { ...teacher, idCardNo: '000000000006' });
  await otherTutor.put('/tutors/me/subjects', [{ subjectId, level: 'THPT', pricePerSession: 180000 }]);
  for (const type of ['cccd', 'degree'])
    await otherTutor.post('/tutors/me/documents', await document(type), 201);
  for (const person of [tutor, otherTutor])
    await admin.patch('/admin/verifications/' + person.id, { action: 'approve' });
  await student.login();

  const accept = async (applicationId) => {
    const response = await fetch(`${url}/api/v1/applications/${applicationId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
      body: JSON.stringify({ action: 'accept' }),
    });
    const result = await response.json();
    return { status: response.status, matchId: result.data?.matchId, applicationId };
  };
  for (let round = 1; round <= 10; round++) {
    const request = await student.post(
      '/class-requests',
      {
        subjectId,
        level: 'THPT',
        mode: 'online',
        province: 'Đắk Lắk',
        district: 'Buôn Ma Thuột',
        budget: 200000,
        sessionsPerWeek: 2,
        preferredSchedule: 'Thứ 2 19:00',
        description: 'Ôn tập hàm số',
      },
      201,
    );
    await admin.patch('/admin/posts/request/' + request.id, { action: 'approve' });
    const offer = { targetType: 'request', targetId: request.id, agreedFee: 10000 };
    const first = await tutor.post('/applications', offer, 201);
    const second = await otherTutor.post('/applications', offer, 201);
    const results = await Promise.all([accept(first.id), accept(second.id)]);
    const [winner, other] = [...results].sort((left, right) => left.status - right.status);
    assert.deepEqual([winner.status, other.status], [200, 409]);
    assert.equal((await ClassRequest.findById(request.id)).status, 'closed');
    const matches = await Match.find({ source_id: request.id });
    assert.equal(matches.length, 1);
    assert.equal(matches[0].id, winner.matchId);
    const chosen = await Application.findById(winner.applicationId);
    assert.equal(chosen.status, 'accepted');
    assert.equal(String(chosen.match_id), winner.matchId);
    assert.ok(chosen.tutor_id.equals(matches[0].tutor_id));
    assert.equal((await Application.findById(other.applicationId)).status, 'rejected');
    assert.equal(await Conversation.countDocuments({ match_id: winner.matchId }), 1);
    assert.equal(await Payment.countDocuments({ match_id: winner.matchId }), 1);
    context.diagnostic(
      `Lượt ${round}: HTTP ${results.map((item) => item.status).join('/')}, 1 lớp, 1 phòng, 1 phiếu, tin đóng.`,
    );
  }
});
