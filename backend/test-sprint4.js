// Real HTTP + MongoDB. Uses only an isolated random database; does not load .env.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');

async function main() {
  Object.assign(process.env, { NODE_ENV: 'test', JWT_SECRET: 'sprint4-test-access-secret',
    JWT_REFRESH_SECRET: 'sprint4-test-refresh-secret', ENCRYPTION_KEY: '12345678901234567890123456789012', CLIENT_URL: 'http://localhost:5173' });
  const mongoose = require('mongoose'); const jwt = require('jsonwebtoken');
  const app = require('./src/app');
  const { User, StudentProfile, TutorProfile, ClassRequest, Subject, AuditLog, Application } = require('./src/models');
  const dbName = `gia_su_sprint4_test_${randomUUID().replaceAll('-', '')}`;
  let server; let count = 0;
  const step = async (name, action) => { await action(); console.log(`  PASS ${++count}. ${name}`); };
  try {
    await mongoose.connect('mongodb://127.0.0.1:27017', { dbName, serverSelectionTimeoutMS: 5000 });
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}/api/v1`;
    const request = async (route, { method = 'GET', body, token, status = 200 } = {}) => {
      const response = await fetch(`${origin}${route}`, { method,
        headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
      });
      const data = await response.json(); assert.equal(response.status, status, `${method} ${route}: ${JSON.stringify(data)}`);
      return data.data;
    };
    let sequence = 0;
    const seed = async (role) => {
      const n = ++sequence;
      const user = await User.create({ email: `${role}${n}@example.com`, phone: `09${String(n).padStart(8, '0')}`, password_hash: 'Sprint4Password123!', role, email_verified: true, status: 'active' });
      return { id: user.id, token: jwt.sign({ id: user.id, role, version: 0 }, process.env.JWT_SECRET, { expiresIn: '15m' }) };
    };
    const student = await seed('student'); const other = await seed('student'); const tutor = await seed('tutor'); const admin = await seed('admin');
    await StudentProfile.create({ user_id: student.id, address_detail: 'private address' });
    await TutorProfile.create({ user_id: tutor.id, full_name: 'Gia sư An', university: 'Đại học Sư phạm', bio: 'Dạy toán. Email secret@example.com, 0912345678. Số nhà 12 phố Riêng;',
      verification_status: 'approved', teaching_areas: ['Hà Nội', 'Cầu Giấy'], teaching_mode: 'both', gender: 'female' });
    const math = await Subject.create({ name: 'Toán', level: 'THPT' }); const english = await Subject.create({ name: 'Tiếng Anh', level: 'THCS' });
    const body = { subjectId: math.id, level: 'Lớp 10', currentLevelDesc: 'Cần củng cố kiến thức cơ bản', mode: 'offline', province: 'Hà Nội', district: 'Cầu Giấy', budget: 200000,
      sessionsPerWeek: 3, preferredSchedule: 'Tối thứ 2, 4, 6', tutorGenderPref: 'any', description: 'Ôn tập môn Toán. Liên hệ private@example.com hoặc 0987654321. Số nhà 12 phố Riêng;' };
    let post;
    const own = () => request(`/class-requests/mine/${post.id}`, { token: student.token });
    const review = (action, version, reason, status = 200) => request(`/admin/posts/request/${post.id}`, { method: 'PATCH', token: admin.token, body: { action, version, ...(reason ? { reason } : {}) }, status });
    await step('Public subject catalogue and strict role enforcement', async () => {
      assert.equal((await request('/subjects')).length, 2);
      await request('/class-requests', { method: 'POST', body, status: 401 });
      await request('/class-requests', { method: 'POST', token: tutor.token, body, status: 403 });
      await request('/admin/posts', { token: student.token, status: 403 });
      await request('/class-requests/mine', { token: tutor.token, status: 403 });
    });
    await step('Validate every input, unknown fields, non-existing subjects and pagination', async () => {
      for (const patch of [{ budget: -1 }, { sessionsPerWeek: 0 }, { sessionsPerWeek: 1.5 }, { subjectId: 'bad' }, { status: 'open' }, { student_id: other.id }]) {
        await request('/class-requests', { method: 'POST', token: student.token, body: { ...body, ...patch }, status: 400 });
      }
      await request('/class-requests', { method: 'POST', token: student.token, body: { ...body, subjectId: new mongoose.Types.ObjectId().toString() }, status: 400 });
      for (const route of ['/tutors?limit=1000', '/tutors?page=0', '/tutors?sort=unknown', '/class-requests?subject[$ne]=null', '/tutors?priceMin=500&priceMax=100']) await request(route, { status: 400 });
      await request('/class-requests/not-an-id', { status: 404 });
    });
    await step('New requests are pending and invisible publicly', async () => {
      post = await request('/class-requests', { method: 'POST', token: student.token, body, status: 201 });
      assert.equal(post.status, 'pending_review'); assert.equal(post.version, 0); assert.ok(post.moderationFlags.includes('contact_or_markup'));
      assert.equal((await request('/class-requests')).total, 0);
      await request(`/class-requests/${post.id}`, { status: 404 });
      const mine = await request('/class-requests/mine', { token: student.token }); assert.equal(mine.total, 1); assert.equal(mine.items[0].applicationCount, 0);
    });
    await step('Owner controls prevent reading or mutating another student request', async () => {
      await request(`/class-requests/mine/${post.id}`, { token: other.token, status: 403 });
      await request(`/class-requests/${post.id}`, { method: 'PUT', token: other.token, body: { ...body, version: 0 }, status: 403 });
      await request(`/class-requests/${post.id}`, { method: 'DELETE', token: other.token, body: { version: 0 }, status: 403 });
      await request(`/admin/posts/request/${post.id}`, { token: student.token, status: 403 });
    });
    await step('Rejection requires a reason visible to the owner and retains history', async () => {
      assert.equal((await request('/admin/posts', { token: admin.token })).total, 1);
      await review('reject', 0, undefined, 400); await review('reject', 0, 'Bổ sung mục tiêu học tập.');
      const data = await own(); assert.equal(data.status, 'rejected'); assert.equal(data.rejectReason, 'Bổ sung mục tiêu học tập.'); assert.equal(data.history.length, 1);
    });
    await step('Editing sends a rejected request back to review and rejects stale versions', async () => {
      await request(`/class-requests/${post.id}`, { method: 'PUT', token: student.token, body: { ...body, version: 0 }, status: 409 });
      const saved = await request(`/class-requests/${post.id}`, { method: 'PUT', token: student.token, body: { ...body, version: 1 } });
      assert.equal(saved.status, 'pending_review'); assert.equal(saved.rejectReason, ''); assert.equal(saved.version, 2);
      await review('approve', 0, undefined, 409);
    });
    await step('Only one simultaneous admin decision succeeds', async () => {
      const results = await Promise.all(['approve', 'reject'].map((action) => fetch(`${origin}/admin/posts/request/${post.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` }, body: JSON.stringify({ action, version: 2, reason: 'Nội dung cần bổ sung.' }),
      })));
      assert.deepEqual(results.map((res) => res.status).sort(), [200, 409]);
      if ((await own()).status === 'rejected') {
        await request(`/class-requests/${post.id}`, { method: 'PUT', token: student.token, body: { ...body, version: 3 } }); await review('approve', 4);
      }
      assert.equal((await own()).status, 'open');
    });
    await step('Public list and detail redact free-text contacts and never expose owner/private metadata', async () => {
      const list = await request('/class-requests'); assert.equal(list.total, 1);
      const detail = await request(`/class-requests/${post.id}`); const json = JSON.stringify([detail, ...list.items]);
      for (const secret of ['private@example.com', '0987654321', '12 phố Riêng', 'student_id', 'studentId', 'moderationFlags', 'reviewed_by', 'review_history', 'address_detail', 'version']) assert.ok(!json.includes(secret), secret);
      assert.ok(json.includes('[đã ẩn')); assert.ok((await own()).description.includes('private@example.com'));
    });
    await step('Class filters, literal search, price ranges, sort and pagination use the real database', async () => {
      const p = await request('/class-requests', { method: 'POST', token: student.token, body: { ...body, budget: 500000, mode: 'online', province: 'Đà Nẵng', description: 'Học Toán nâng cao để ôn thi đại học.' }, status: 201 });
      await request(`/admin/posts/request/${p.id}`, { method: 'PATCH', token: admin.token, body: { action: 'approve', version: 0 } });
      assert.equal((await request(`/class-requests?subject=${math.id}&province=${encodeURIComponent('Hà Nội')}&mode=offline&budgetMin=100000&budgetMax=250000`)).total, 1);
      assert.equal((await request(`/class-requests?subject=${english.id}`)).total, 0);
      assert.equal((await request('/class-requests?q=%2E%2A')).total, 0);
      const first = await request('/class-requests?sort=-budget&limit=1'); assert.equal(first.total, 2); assert.equal(first.items[0].budget, 500000);
      assert.equal((await request('/class-requests?sort=-budget&limit=1&page=2')).items[0].budget, 200000);
    });
    await step('Editing a published request immediately removes it from public search', async () => {
      const current = await own();
      await request(`/class-requests/${post.id}`, { method: 'PUT', token: student.token, body: { ...body, version: current.version } });
      await request(`/class-requests/${post.id}`, { status: 404 });
      await review('approve', current.version + 1);
    });
    await step('Blocked keywords are flagged and cannot be approved', async () => {
      const flagged = await request('/class-requests', { method: 'POST', token: student.token, body: { ...body, description: 'Cần tìm người THI HỘ môn học này.' }, status: 201 });
      assert.ok(flagged.moderationFlags.includes('blocked_keyword'));
      await request(`/admin/posts/request/${flagged.id}`, { method: 'PATCH', token: admin.token, body: { action: 'approve', version: 0 }, status: 400 });
      assert.equal((await request(`/class-requests/mine/${flagged.id}`, { token: student.token })).status, 'pending_review');
    });
    await step('Tutor subjects save atomically, derive rate bounds and reject stale/duplicate/invalid entries', async () => {
      const subjects = [{ subjectId: math.id, level: 'Lớp 10', pricePerSession: 200000 }, { subjectId: english.id, level: 'Lớp 8', pricePerSession: 350000 }];
      const saved = await request('/tutors/me/subjects', { method: 'PUT', token: tutor.token, body: { version: 0, subjects } });
      assert.equal(saved.rateMin, 200000); assert.equal(saved.rateMax, 350000); assert.equal(saved.version, 1);
      await request('/tutors/me/subjects', { method: 'PUT', token: tutor.token, body: { version: 0, subjects: [] }, status: 409 });
      await request('/tutors/me/subjects', { method: 'PUT', token: tutor.token, body: { version: 1, subjects: [subjects[0], subjects[0]] }, status: 400 });
      await request('/tutors/me/subjects', { method: 'PUT', token: tutor.token, body: { version: 1, subjects: [{ ...subjects[0], subjectId: new mongoose.Types.ObjectId().toString() }] }, status: 400 });
      await request('/tutors/me/subjects', { method: 'PUT', token: student.token, body: { version: 1, subjects: [] }, status: 403 });
    });
    await step('Availability rejects overlaps and reversed intervals, accepts adjoining times', async () => {
      const slot = { dayOfWeek: 2, startTime: '18:00', endTime: '20:00' };
      for (const availability of [[slot, { ...slot, startTime: '19:00' }], [{ ...slot, startTime: '21:00' }], [{ ...slot, startTime: '25:00' }]]) {
        await request('/tutors/me/availability', { method: 'PUT', token: tutor.token, body: { version: 1, availability }, status: 400 });
      }
      const saved = await request('/tutors/me/availability', { method: 'PUT', token: tutor.token, body: { version: 1, availability: [slot, { ...slot, startTime: '20:00', endTime: '21:00' }] } });
      assert.equal(saved.version, 2); assert.equal(saved.availability.length, 2);
    });
    await step('Public tutor search and detail are accessible without authentication and have no secrets', async () => {
      const list = await request('/tutors'); assert.equal(list.total, 1);
      const detail = await request(`/tutors/${tutor.id}`); assert.equal(detail.subjects.length, 2); assert.equal(detail.availability.length, 2);
      const json = JSON.stringify([detail, ...list.items]);
      for (const secret of ['secret@example.com', '0912345678', '12 phố Riêng']) assert.ok(!json.includes(secret), secret);
      for (const key of ['email', 'phone', 'id_card_no', 'dob', 'mutation_token', 'submitted_at', 'password_hash']) assert.ok(!json.includes(`"${key}"`), key);
      assert.equal(detail.id, tutor.id);
    });
    await step('Tutor filters require subject and level on the same offering and use range overlap', async () => {
      assert.equal((await request(`/tutors?subject=${math.id}&level=${encodeURIComponent('Lớp 8')}`)).total, 0);
      assert.equal((await request(`/tutors?subject=${math.id}&level=${encodeURIComponent('Lớp 10')}&province=${encodeURIComponent('Hà Nội')}&mode=online&priceMin=250000&priceMax=300000&gender=female`)).total, 1);
      assert.equal((await request('/tutors?priceMin=400000')).total, 0);
      assert.equal((await request('/tutors?minRating=4')).total, 0, 'Unrated tutors must not satisfy minimum rating');
      assert.equal((await request('/tutors?q=%2E%2A')).total, 0);
    });
    await step('Unapproved, locked, deleted and role-changed tutors are excluded from public results', async () => {
      for (const verification_status of ['pending', 'rejected']) {
        await TutorProfile.updateOne({ user_id: tutor.id }, { verification_status }); assert.equal((await request('/tutors')).total, 0); await request(`/tutors/${tutor.id}`, { status: 404 });
      }
      await TutorProfile.updateOne({ user_id: tutor.id }, { verification_status: 'approved' });
      for (const patch of [{ status: 'locked' }, { deleted_at: new Date() }, { role: 'student' }]) {
        await User.updateOne({ _id: tutor.id }, patch); assert.equal((await request('/tutors')).total, 0);
        await request(`/tutors/${tutor.id}`, { status: 404 }); await User.updateOne({ _id: tutor.id }, { status: 'active', deleted_at: null, role: 'tutor' });
      }
    });
    await step('Locked request owners are excluded, and cannot have new posts approved', async () => {
      const pending = await request('/class-requests', { method: 'POST', token: student.token, body, status: 201 });
      await User.updateOne({ _id: student.id }, { status: 'locked' }); assert.equal((await request('/class-requests')).total, 0);
      await request(`/class-requests/${post.id}`, { status: 404 });
      await request(`/admin/posts/request/${pending.id}`, { method: 'PATCH', token: admin.token, body: { action: 'approve', version: 0 }, status: 409 });
      await User.updateOne({ _id: student.id }, { status: 'active' });
    });
    await step('Owner list reports application counts with the existing model type', async () => {
      await Application.create({ tutor_id: tutor.id, target_type: 'class_request', target_id: post.id });
      const mine = await request('/class-requests/mine', { token: student.token }); assert.equal(mine.items.find((item) => item.id === post.id).applicationCount, 1);
    });
    await step('Audit failure hides publication in progress, prevents concurrent edits and allows retry', async () => {
      const pending = await request('/class-requests', { method: 'POST', token: student.token, body, status: 201 });
      const original = AuditLog.create;
      let entered; let release;
      const auditEntered = new Promise((resolve) => { entered = resolve; });
      const auditRelease = new Promise((resolve) => { release = resolve; });
      AuditLog.create = async () => { entered(); await auditRelease; const error = new Error('Simulated audit failure'); error.statusCode = 503; throw error; };
      const decision = request(`/admin/posts/request/${pending.id}`, { method: 'PATCH', token: admin.token, body: { action: 'approve', version: 0 }, status: 503 });
      try {
        await auditEntered;
        await request(`/class-requests/${pending.id}`, { status: 404 });
        assert.ok(!(await request('/class-requests')).items.some((item) => item.id === pending.id));
        await request(`/class-requests/${pending.id}`, { method: 'PUT', token: student.token, body: { ...body, version: 1 }, status: 409 });
      } finally { release(); await decision; AuditLog.create = original; }
      const restored = await ClassRequest.findById(pending.id); assert.equal(restored.status, 'pending_review'); assert.equal(restored.revision, 0); assert.equal(restored.review_history.length, 0);
      await request(`/admin/posts/request/${pending.id}`, { method: 'PATCH', token: admin.token, body: { action: 'approve', version: 0 } });
    });
    await step('Soft deletion requires latest version and removes all public/owner detail access', async () => {
      const current = await own();
      await request(`/class-requests/${post.id}`, { method: 'DELETE', token: student.token, body: { version: 0 }, status: 409 });
      await request(`/class-requests/${post.id}`, { method: 'DELETE', token: student.token, body: { version: current.version } });
      const stored = await ClassRequest.findById(post.id); assert.ok(stored.deleted_at); assert.equal(stored.status, 'cancelled');
      await request(`/class-requests/${post.id}`, { status: 404 }); await request(`/class-requests/mine/${post.id}`, { token: student.token, status: 404 });
      assert.ok(await AuditLog.exists({ target_id: post.id, action: 'DELETE_CLASS_REQUEST' }));
    });
    await step('Supporting catalogue and search indexes exist', async () => {
      assert.ok((await ClassRequest.collection.indexes()).some((idx) => idx.key.status && idx.key.subject_id));
      assert.ok((await TutorProfile.collection.indexes()).some((idx) => idx.key['teaching_subjects.subject_id']));
    });
    console.log(`PASS: ${count} Sprint 4 integration scenarios.`);
  } finally {
    if (server) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName && /^gia_su_sprint4_test_[a-f0-9]{32}$/.test(dbName)) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}
main().catch((error) => { console.error(error.stack); process.exitCode = 1; });
