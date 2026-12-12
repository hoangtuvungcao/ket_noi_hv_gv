/**
 * Sprint 3 integration tests: real HTTP and MongoDB, isolated database/files.
 * Never loads .env, sends email, or reads/writes the application's database.
 */
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

async function runSuite() {
  process.env.NODE_ENV = 'test';
  process.env.CLIENT_URL = 'http://localhost:5173';
  process.env.JWT_SECRET = 'sprint3-test-access-secret';
  process.env.JWT_REFRESH_SECRET = 'sprint3-test-refresh-secret';
  process.env.DOCUMENT_URL_SECRET = 'sprint3-test-document-secret';
  process.env.ENCRYPTION_KEY = '12345678901234567890123456789012';
  const testRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'gia-su-sprint3-'));
  process.env.PRIVATE_UPLOAD_DIR = path.join(testRoot, 'private');
  process.env.AVATAR_UPLOAD_DIR = path.join(testRoot, 'avatars');

  const emailModule = require.resolve('./src/utils/email.util');
  require.cache[emailModule] = {
    id: emailModule, filename: emailModule, loaded: true,
    exports: { sendOtpEmail: async () => true, sendPasswordResetEmail: async () => true },
  };
  const mongoose = require('mongoose');
  const jwt = require('jsonwebtoken');
  const app = require('./src/app');
  const { User, StudentProfile, TutorProfile, TutorDocument, AuditLog } = require('./src/models');
  const { encrypt, decrypt, encryptBuffer, decryptBuffer } = require('./src/utils/crypto.util');
  const testDbName = `gia_su_sprint3_test_${randomUUID().replaceAll('-', '')}`;
  let server;
  let completed = 0;
  const step = async (name, action) => {
    try { await action(); console.log(`  PASS ${++completed}. ${name}`); }
    catch (error) { error.message = `${name}: ${error.message}`; throw error; }
  };
  const noSecrets = (value) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, nested] of Object.entries(value)) {
      assert.ok(!['idCardNo', 'id_card_no', 'fileKey', 'file_key', 'password_hash'].includes(key), `API exposed ${key}`);
      noSecrets(nested);
    }
  };
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0n8AAAAASUVORK5CYII=', 'base64');
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');

  try {
    await mongoose.connect('mongodb://127.0.0.1:27017', { dbName: testDbName, serverSelectionTimeoutMS: 5000 });
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    const request = async (route, { method = 'GET', body, form, token, status = 200 } = {}) => {
      const response = await fetch(new URL(route.startsWith('/api/') ? route : `/api/v1${route}`, origin), {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: form || (body !== undefined ? JSON.stringify(body) : undefined),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      assert.equal(response.status, status, `${method} ${route}: ${JSON.stringify(data)}`);
      assert.equal(data.success, status < 400, JSON.stringify(data));
      if (data.success) noSecrets(data);
      return { response, data: data.data, envelope: data };
    };
    let seedNumber = 0;
    const seed = async (role, suffix) => {
      const user = await User.create({
        email: `${suffix}@example.com`, phone: `09${String(++seedNumber).padStart(8, '0')}`,
        password_hash: 'Sprint3Password123!', role,
        email_verified: true, status: role === 'tutor' ? 'pending' : 'active',
      });
      if (role === 'student') await StudentProfile.create({ user_id: user._id });
      if (role === 'tutor') await TutorProfile.create({ user_id: user._id });
      return {
        id: user.id,
        token: jwt.sign({ id: user.id, role, version: 0 }, process.env.JWT_SECRET, { expiresIn: '15m' }),
      };
    };
    const student = await seed('student', 'student');
    const tutor = await seed('tutor', 'tutor');
    const otherTutor = await seed('tutor', 'other-tutor');
    const admin = await seed('admin', 'admin');
    const tutorProfile = async (account = tutor) => (await request('/tutors/me', { token: account.token })).data;
    const upload = async (account, type, { bytes = pdf, mime = 'application/pdf', filename = 'document.pdf', version, status = 201 } = {}) => {
      const form = new FormData();
      form.set('type', type);
      form.set('version', String(version ?? (await tutorProfile(account)).version));
      form.set('file', new Blob([bytes], { type: mime }), filename);
      return request('/tutors/me/documents', { method: 'POST', form, token: account.token, status });
    };
    const updateTutor = async (fields, account = tutor) => request('/tutors/me', {
      method: 'PUT', token: account.token, body: { version: (await tutorProfile(account)).version, ...fields },
    });
    const completeProfile = {
      fullName: 'Nguyễn Gia Sư', dob: '1995-02-20', gender: 'female', university: 'Đại học Sư phạm',
      major: 'Toán học', degree: 'Cử nhân', occupation: 'teacher', experienceYears: 4,
      bio: 'Dạy toán theo năng lực học viên.', teachingMode: 'both', teachingAreas: ['Hà Nội'],
      rateMin: 150000, rateMax: 250000,
    };
    const submit = async (account = tutor, status = 200) => request('/tutors/me/submit', {
      method: 'POST', token: account.token, body: { version: (await tutorProfile(account)).version }, status,
    });
    const review = async (action, reason, { version, status = 200, account = tutor } = {}) => request(`/admin/verifications/${account.id}`, {
      method: 'PATCH', token: admin.token,
      body: { action, reason, version: version ?? (await tutorProfile(account)).version }, status,
    });
    const binary = async (url, token, status = 200) => {
      const response = await fetch(new URL(url, origin), {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(15000),
      });
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(response.status, status, `GET binary ${url}: ${bytes.toString().slice(0, 300)}`);
      return { response, bytes };
    };

    console.log(`Running Sprint 3 tests in isolated database ${testDbName}`);
    await step('Profile, document and admin APIs require authentication and correct roles', async () => {
      await request('/students/me', { status: 401 });
      await request('/tutors/me', { token: student.token, status: 403 });
      await request('/students/me', { token: tutor.token, status: 403 });
      await request('/tutors/me/documents', { token: student.token, status: 403 });
      await request('/admin/verifications', { token: tutor.token, status: 403 });
      await request(`/admin/verifications/${tutor.id}`, { token: student.token, status: 403 });
    });
    await step('Student profile round-trips while the database stores the private address encrypted', async () => {
      const fields = {
        fullName: 'Trần Học Viên', dob: '2010-06-12', gender: 'male', gradeLevel: 'Lớp 10',
        province: 'Hà Nội', district: 'Cầu Giấy', addressDetail: 'Số 12 ngõ 34 phố Học Tập',
        learningGoal: 'Ôn tập môn toán',
      };
      await request('/students/me', { method: 'PUT', token: student.token, body: fields });
      const saved = (await request('/students/me', { token: student.token })).data;
      assert.equal(saved.fullName, fields.fullName);
      assert.equal(saved.addressDetail, fields.addressDetail);
      const stored = await StudentProfile.findOne({ user_id: student.id });
      assert.notEqual(stored.address_detail, fields.addressDetail);
      assert.equal(decrypt(stored.address_detail), fields.addressDetail);
      assert.ok(!JSON.stringify(stored).includes(fields.addressDetail));
    });
    await step('Invalid profile fields are rejected without changing the saved data', async () => {
      const result = await request('/students/me', {
        method: 'PUT', token: student.token, body: { dob: '2999-01-01', gender: 'invalid' }, status: 400,
      });
      assert.ok(Array.isArray(result.envelope.error.details));
      assert.equal((await request('/students/me', { token: student.token })).data.fullName, 'Trần Học Viên');
      await request('/tutors/me', {
        method: 'PUT', token: tutor.token,
        body: { version: 0, experienceYears: -1, rateMin: 300000, rateMax: 100000 }, status: 400,
      });
    });
    await step('Tutor starts as a draft and can save a complete profile with a version', async () => {
      const initial = await tutorProfile();
      assert.equal(initial.verificationStatus, 'draft');
      assert.equal(initial.version, 0);
      const { data } = await updateTutor(completeProfile);
      assert.equal(data.fullName, completeProfile.fullName);
      assert.equal(data.verificationStatus, 'draft');
      assert.equal(data.version, 1);
    });
    await step('A stale profile save cannot overwrite a newer revision', async () => {
      const current = await tutorProfile();
      await request('/tutors/me', {
        method: 'PUT', token: tutor.token, body: { version: current.version - 1, fullName: 'Stale editor' }, status: 409,
      });
      assert.equal((await tutorProfile()).fullName, completeProfile.fullName);
    });
    await step('Clients cannot assign another owner or approve their own profile through form fields', async () => {
      await request('/students/me', {
        method: 'PUT', token: student.token, body: { userId: otherTutor.id, fullName: 'Injected owner' }, status: 400,
      });
      await request('/tutors/me', {
        method: 'PUT', token: tutor.token,
        body: { version: (await tutorProfile()).version, verificationStatus: 'approved', idCardNo: '012345678901' }, status: 400,
      });
      assert.equal((await tutorProfile()).verificationStatus, 'draft');
      assert.equal((await tutorProfile(otherTutor)).fullName, '');
    });
    await step('Tutor endpoints and /users/me never reveal even a legacy identity-card number', async () => {
      await TutorProfile.collection.updateOne({ user_id: new mongoose.Types.ObjectId(tutor.id) }, { $set: { id_card_no: '012345678901' } });
      const profile = await tutorProfile();
      const me = (await request('/users/me', { token: tutor.token })).data;
      assert.ok(!JSON.stringify({ profile, me }).includes('012345678901'));
    });
    await step('Drafts stay out of the review queue and submission requires the mandatory documents', async () => {
      assert.equal((await request('/admin/verifications', { token: admin.token })).data.total, 0);
      await submit(tutor, 400);
      await submit(otherTutor, 400);
      assert.equal((await request('/admin/verifications', { token: admin.token })).data.total, 0);
    });
    await step('Upload rejects MIME spoofing, unsupported document types and files exceeding 5 MB', async () => {
      const initial = await TutorDocument.countDocuments({ tutor_id: tutor.id });
      await upload(tutor, 'cccd', { bytes: Buffer.from('<html>not an image</html>'), mime: 'image/png', filename: 'fake.png', status: 400 });
      await upload(tutor, 'unrecognized', { status: 400 });
      await upload(tutor, 'cccd', { bytes: Buffer.alloc(5 * 1024 * 1024 + 1, 65), status: 413 });
      assert.equal(await TutorDocument.countDocuments({ tutor_id: tutor.id }), initial);
    });
    let identityDocument;
    let originalDocumentLink;
    await step('Private uploads expose safe metadata and increment the profile revision', async () => {
      const previous = (await tutorProfile()).version;
      const { data } = await upload(tutor, 'cccd');
      identityDocument = data.items.find((item) => item.type === 'cccd');
      assert.ok(identityDocument?.id);
      assert.equal(identityDocument.mimeType, 'application/pdf');
      assert.equal(identityDocument.size, pdf.length);
      assert.equal(identityDocument.status, 'pending');
      assert.equal(data.profile.version, previous + 1);
      assert.equal(data.profile.verificationStatus, 'draft');
      const stored = await TutorDocument.findById(identityDocument.id);
      assert.ok(stored.file_key);
      assert.ok(!stored.file_key.includes('document.pdf'));
      const storedBytes = await fs.readFile(path.join(process.env.PRIVATE_UPLOAD_DIR, stored.file_key));
      assert.notDeepEqual(storedBytes, pdf);
      assert.deepEqual(decryptBuffer(storedBytes), pdf);
      await binary(`/private_uploads/${stored.file_key}`, undefined, 404);
      await upload(tutor, 'certificate', { version: previous, status: 409 });
      assert.equal(await TutorDocument.countDocuments({ tutor_id: tutor.id }), 1);
    });
    await step('Document links are private, scoped to the viewer and expire after five minutes', async () => {
      const { data: link } = await request(`/tutors/me/documents/${identityDocument.id}/link`, { token: tutor.token });
      originalDocumentLink = link.url;
      assert.ok(new Date(link.expiresAt) - Date.now() <= 5 * 60 * 1000);
      assert.ok(new Date(link.expiresAt) - Date.now() > 4 * 60 * 1000);
      const { bytes, response } = await binary(link.url, tutor.token);
      assert.deepEqual(bytes, pdf);
      assert.ok(response.headers.get('cache-control')?.includes('no-store'));
      await binary(link.url, undefined, 401);
      await binary(link.url, otherTutor.token, 403);
      await request(`/tutors/me/documents/${identityDocument.id}/link`, { token: otherTutor.token, status: 404 });
      const url = new URL(link.url, origin);
      const original = url.searchParams.get('token');
      await binary(`/api/v1/documents/${new mongoose.Types.ObjectId()}/file?token=${original}`, tutor.token, 403);
      url.searchParams.set('token', `${original}broken`);
      await binary(url.pathname + url.search, tutor.token, 403);
      const decoded = jwt.decode(original);
      delete decoded.exp;
      delete decoded.iat;
      url.searchParams.set('token', jwt.sign(decoded, process.env.DOCUMENT_URL_SECRET, { expiresIn: -1 }));
      await binary(url.pathname + url.search, tutor.token, 403);
    });
    await step('Avatar upload returns a public image URL and rejects confidential or oversized files', async () => {
      const form = new FormData();
      form.set('file', new Blob([png], { type: 'image/png' }), 'avatar.png');
      const { data } = await request('/users/me/avatar', { method: 'POST', form, token: student.token });
      assert.ok(data.avatar);
      const downloaded = await binary(data.avatar);
      assert.deepEqual(downloaded.bytes, png);
      const bad = new FormData();
      bad.set('file', new Blob([pdf], { type: 'application/pdf' }), 'identity.pdf');
      await request('/users/me/avatar', { method: 'POST', form: bad, token: student.token, status: 400 });
      const large = new FormData();
      large.set('file', new Blob([Buffer.alloc(2 * 1024 * 1024 + 1)], { type: 'image/png' }), 'large.png');
      await request('/users/me/avatar', { method: 'POST', form: large, token: student.token, status: 413 });
    });
    await step('Submitting a complete tutor profile creates a pending review', async () => {
      await submit(tutor, 400);
      await upload(tutor, 'degree', { bytes: png, mime: 'image/png', filename: 'degree.png' });
      const { data } = await submit();
      assert.equal(data.verificationStatus, 'pending');
      assert.ok(data.submittedAt);
      const queue = (await request('/admin/verifications?status=pending&page=1&limit=1', { token: admin.token })).data;
      assert.equal(queue.total, 1);
      assert.equal(queue.items[0].userId, tutor.id);
      assert.equal(queue.limit, 1);
      assert.equal(queue.page, 1);
    });
    await step('Admin detail and private document viewing produce an audit trail', async () => {
      const { data } = await request(`/admin/verifications/${tutor.id}`, { token: admin.token });
      assert.equal(data.profile.fullName, completeProfile.fullName);
      assert.equal(data.documents.length, 2);
      assert.ok(Array.isArray(data.history));
      const { data: link } = await request(`/admin/verifications/${tutor.id}/documents/${identityDocument.id}/link`, { token: admin.token });
      assert.deepEqual((await binary(link.url, admin.token)).bytes, pdf);
      assert.ok(await AuditLog.countDocuments({ actor_id: admin.id }));
    });
    await step('Rejecting requires a reason and displays that reason to the tutor', async () => {
      await review('reject', '', { status: 400 });
      const { data } = await review('reject', 'Giấy tờ chưa rõ, vui lòng tải lại.');
      assert.equal(data.verificationStatus, 'rejected');
      assert.equal(data.rejectReason, 'Giấy tờ chưa rõ, vui lòng tải lại.');
      const documents = (await request('/tutors/me/documents', { token: tutor.token })).data.items;
      assert.ok(documents.every((item) => item.status === 'rejected' && item.rejectReason));
      assert.equal((await User.findById(tutor.id)).status, 'pending');
    });
    let archivedDocumentId;
    await step('Replacing documents archives the old file and permits resubmission', async () => {
      archivedDocumentId = identityDocument.id;
      const { data } = await upload(tutor, 'cccd', { bytes: png, mime: 'image/png', filename: '../../identity.png' });
      identityDocument = data.items.find((item) => item.type === 'cccd');
      assert.notEqual(identityDocument.id, archivedDocumentId);
      assert.equal(data.items.filter((item) => item.type === 'cccd').length, 1);
      assert.equal(data.profile.verificationStatus, 'draft');
      await request(`/tutors/me/documents/${archivedDocumentId}/link`, { token: tutor.token, status: 404 });
      await binary(originalDocumentLink, tutor.token, 404);
      await upload(tutor, 'degree');
      assert.equal((await submit()).data.verificationStatus, 'pending');
    });
    await step('Only one concurrent admin decision succeeds for a given profile revision', async () => {
      const version = (await tutorProfile()).version;
      const responses = await Promise.all([0, 1].map(() => fetch(`${origin}/api/v1/admin/verifications/${tutor.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ action: 'approve', version }), signal: AbortSignal.timeout(15000),
      })));
      assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
      await Promise.all(responses.map((response) => response.arrayBuffer()));
      assert.equal((await tutorProfile()).verificationStatus, 'approved');
      assert.equal((await User.findById(tutor.id)).status, 'active');
      assert.equal((await updateTutor({ bio: 'Bổ sung cách học phù hợp với học viên.' })).data.verificationStatus, 'approved');
    });
    await step('An important profile change removes verification and invalidates the old admin view', async () => {
      const oldVersion = (await tutorProfile()).version;
      const { data } = await updateTutor({ university: 'Đại học Sư phạm Hà Nội' });
      assert.equal(data.verificationStatus, 'draft');
      assert.equal(data.submittedAt, null);
      assert.equal((await User.findById(tutor.id)).status, 'pending');
      await review('approve', undefined, { version: oldVersion, status: 409 });
      assert.equal((await request('/admin/verifications?status=pending', { token: admin.token })).data.total, 0);
    });
    await step('Reapproval never unlocks a user locked by an administrator', async () => {
      await submit();
      await User.updateOne({ _id: tutor.id }, { $set: { status: 'locked' } });
      const detail = (await request(`/admin/verifications/${tutor.id}`, { token: admin.token })).data;
      await review('approve', undefined, { version: detail.profile.version });
      assert.equal((await User.findById(tutor.id)).status, 'locked');
      await request('/tutors/me', { token: tutor.token, status: 403 });
    });
    await step('Student tutors can submit with a student card instead of a degree document', async () => {
      await updateTutor({ ...completeProfile, fullName: 'Gia Sư Sinh Viên', degree: 'Đang học đại học', occupation: 'student' }, otherTutor);
      await upload(otherTutor, 'cccd');
      await submit(otherTutor, 400);
      await upload(otherTutor, 'student_card');
      assert.equal((await submit(otherTutor)).data.verificationStatus, 'pending');
    });
    await step('Audit history retains review reasons and status transitions after resubmission', async () => {
      const { data } = await request(`/admin/verifications/${tutor.id}`, { token: admin.token });
      assert.ok(data.history.length >= 3);
      const serialized = JSON.stringify(data.history);
      assert.ok(serialized.includes('Giấy tờ chưa rõ'));
      assert.ok(serialized.includes('approved'));
      assert.ok(serialized.includes('rejected'));
    });
    await step('Authenticated encryption round-trips and rejects tampered data instead of returning plaintext', async () => {
      const secret = 'Địa chỉ riêng tư và thông tin định danh';
      const ciphertext = encrypt(secret);
      assert.notEqual(ciphertext, secret);
      assert.equal(decrypt(ciphertext), secret);
      const encryptedFile = encryptBuffer(pdf);
      assert.notDeepEqual(encryptedFile, pdf);
      assert.deepEqual(decryptBuffer(encryptedFile), pdf);
      const damaged = Buffer.from(encryptedFile);
      damaged[damaged.length - 1] ^= 1;
      assert.throws(() => decryptBuffer(damaged));
      assert.throws(() => decrypt('this-is-not-encrypted'));
      const originalKey = process.env.ENCRYPTION_KEY;
      try {
        process.env.ENCRYPTION_KEY = 'invalid-key';
        assert.throws(() => encrypt(secret));
      } finally { process.env.ENCRYPTION_KEY = originalKey; }
    });
    console.log(`PASS: ${completed} Sprint 3 integration scenarios.`);
    return completed;
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === testDbName
      && /^gia_su_sprint3_test_[a-f0-9]{32}$/.test(testDbName)) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
    const resolved = path.resolve(testRoot);
    if (path.dirname(resolved) === path.resolve(os.tmpdir()) && /^gia-su-sprint3-/.test(path.basename(resolved))) {
      await fs.rm(resolved, { recursive: true, force: true });
    }
  }
}

module.exports = { runSuite };
if (require.main === module) {
  runSuite().catch((error) => { console.error(error); process.exitCode = 1; });
}
