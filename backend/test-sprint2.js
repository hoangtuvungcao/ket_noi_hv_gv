/**
 * API integration tests for US01 / US02. Requires a local MongoDB server.
 * Uses a new random database, a random HTTP port, and an in-process mail capture.
 * It never reads .env, sends email, or accesses the application's database.
 */
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { once } = require('node:events');

async function runSuite({ smokeOnly = false } = {}) {
  process.env.NODE_ENV = 'test';
  process.env.CLIENT_URL = 'http://localhost:5173';
  process.env.JWT_SECRET = 'integration-test-access-secret';
  process.env.JWT_REFRESH_SECRET = 'integration-test-refresh-secret';
  process.env.ENCRYPTION_KEY = '12345678901234567890123456789012';

  const mail = [];
  const emailModule = require.resolve('./src/utils/email.util');
  require.cache[emailModule] = {
    id: emailModule, filename: emailModule, loaded: true,
    exports: {
      sendOtpEmail: async (email, otp) => { mail.push({ email, otp }); return true; },
      sendPasswordResetEmail: async (email, url) => { mail.push({ email, url }); return true; },
    },
  };
  const mongoose = require('mongoose');
  const express = require('express');
  const jwt = require('jsonwebtoken');
  const bcrypt = require('bcrypt');
  const app = require('./src/app');
  const { verifyToken, checkRole, checkOwnership } = require('./src/middlewares/auth.middleware');
  const limiters = require('./src/middlewares/rateLimiter.middleware');
  const { User, OtpCode, RefreshToken, StudentProfile, TutorProfile } = require('./src/models');
  const testDbName = `gia_su_auth_test_${randomUUID().replaceAll('-', '')}`;
  const hash = (value) => createHash('sha256').update(value).digest('hex');
  let server;
  let completed = 0;
  const step = async (name, action) => {
    try { await action(); console.log(`  PASS ${++completed}. ${name}`); }
    catch (error) { error.message = `${name}: ${error.message}`; throw error; }
  };
  const clearRateLimits = () => {
    // Reset only the test client's counters between independent scenarios.
    // A separate scenario below verifies the real configured rate limit.
    for (const limiter of Object.values(limiters)) {
      if (typeof limiter.resetKey !== 'function') continue;
      limiter.resetKey('127.0.0.1');
      limiter.resetKey('::ffff:127.0.0.1');
    }
  };

  try {
    await mongoose.connect('mongodb://127.0.0.1:27017', { dbName: testDbName, serverSelectionTimeoutMS: 5000 });
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    const wrapper = express();
    wrapper.get('/test/admin', verifyToken, checkRole('admin'), (_req, res) => res.json({ success: true }));
    wrapper.get('/test/owner/:id', verifyToken, checkOwnership((req) => req.params.id), (_req, res) => res.json({ success: true }));
    wrapper.use(app);
    server = wrapper.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    const request = async (path, { method = 'GET', body, token, cookie, headers = {}, status = 200 } = {}) => {
      const response = await fetch(`${origin}${path.startsWith('/test/') ? '' : '/api/v1'}${path}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(cookie ? { Cookie: cookie } : {}), ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10000),
      });
      const data = await response.json();
      assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(data)}`);
      assert.equal(data.success, status < 400, JSON.stringify(data));
      return { response, data };
    };
    const post = (path, body, options = {}) => request(path, { method: 'POST', body, ...options });
    const otpFor = (email) => mail.findLast((item) => item.email === email && item.otp)?.otp;
    const resetFor = (email) => new URL(mail.findLast((item) => item.email === email && item.url).url).searchParams.get('token');
    const password = 'MatKhauBaoMat123!';
    const student = { email: 'student@example.com', phone: '0912345678', password, role: 'student', agreeTerms: true };
    const tutor = { ...student, email: 'tutor@example.com', phone: '0912345679', role: 'tutor' };
    let studentId;
    let firstSession;
    const login = async (account, loginPassword = password) => {
      const result = await post('/auth/login', { email: account.email, password: loginPassword });
      const cookie = result.response.headers.get('set-cookie');
      assert.ok(cookie?.includes('HttpOnly'));
      assert.ok(cookie.includes('refreshToken='));
      assert.ok(!JSON.stringify(result.data).includes('password_hash'));
      return { token: result.data.data.accessToken, cookie: cookie.split(';')[0], result };
    };
    console.log(`Running ${smokeOnly ? 'Sprint 1 smoke' : 'Sprint 1 + 2 auth'} tests in isolated database ${testDbName}`);
    await step('Health endpoint and security headers', async () => {
      const { response } = await request('/health');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    });
    await step('Register student, normalize email, hash password and OTP', async () => {
      const { data } = await post('/auth/register', { ...student, email: ' Student@EXAMPLE.com ' }, { status: 201 });
      studentId = data.data.userId;
      const savedUser = await User.findById(studentId).select('+password_hash');
      assert.equal(savedUser.email, student.email);
      assert.equal(savedUser.status, 'pending');
      assert.equal(savedUser.email_verified, false);
      assert.notEqual(savedUser.password_hash, password);
      assert.equal(await savedUser.comparePassword(password), true);
      assert.ok(await StudentProfile.findOne({ user_id: studentId }));
      const otp = otpFor(student.email);
      assert.match(otp, /^\d{6}$/);
      const record = await OtpCode.findOne({ email: student.email, type: 'verify_email' });
      assert.equal(record.otp_hash, hash(otp));
      assert.ok(record.expires_at - Date.now() <= 5 * 60 * 1000);
      assert.ok(record.expires_at - Date.now() > 4 * 60 * 1000);
    });
    await step('Unverified account cannot log in', async () => {
      const { data } = await post('/auth/login', { email: student.email, password }, { status: 403 });
      assert.equal(data.error.code, 'EMAIL_NOT_VERIFIED');
    });
    await step('Verify OTP activates student and consumes OTP', async () => {
      await post('/auth/verify-otp', { email: student.email, otp: otpFor(student.email) });
      const user = await User.findById(studentId);
      assert.equal(user.email_verified, true);
      assert.equal(user.status, 'active');
      assert.equal(await OtpCode.countDocuments({ email: student.email }), 0);
      await post('/auth/verify-otp', { email: student.email, otp: otpFor(student.email) }, { status: 400 });
    });
    await step('Login issues 15-minute access and hashed 7-day HttpOnly refresh token', async () => {
      firstSession = await login(student);
      const access = jwt.verify(firstSession.token, process.env.JWT_SECRET);
      assert.equal(access.exp - access.iat, 15 * 60);
      const rawRefresh = firstSession.cookie.slice('refreshToken='.length);
      const refresh = jwt.verify(rawRefresh, process.env.JWT_REFRESH_SECRET);
      assert.equal(refresh.exp - refresh.iat, 7 * 24 * 60 * 60);
      assert.ok(refresh.jti);
      const stored = await RefreshToken.findOne({ user_id: studentId });
      assert.equal(stored.token_hash, hash(rawRefresh));
      assert.notEqual(stored.token_hash, rawRefresh);
    });
    await step('Authenticated /users/me returns own profile without secret fields', async () => {
      const { data } = await request('/users/me', { token: firstSession.token });
      assert.equal(data.data.email, student.email);
      assert.equal(data.data.role, 'student');
      assert.ok(data.data.profile);
      assert.ok(!JSON.stringify(data).includes('password_hash'));
    });
    await step('Refresh restores access; logout revokes refresh and clears cookie', async () => {
      const { data } = await post('/auth/refresh', undefined, { cookie: firstSession.cookie });
      assert.ok(data.data.accessToken);
      const { response } = await post('/auth/logout', undefined, { cookie: firstSession.cookie });
      assert.ok(response.headers.get('set-cookie').includes('refreshToken=;'));
      await post('/auth/refresh', undefined, { cookie: firstSession.cookie, status: 401 });
    });

    if (!smokeOnly) {
      clearRateLimits();
      await step('Registration enforces consent, role, phone and bcrypt length limits', async () => {
        for (const patch of [
          { agreeTerms: false }, { agreeTerms: undefined }, { role: 'admin' }, { role: 'center' },
          { phone: '0|12345678' }, { phone: '0212345678' },
          { password: 'short' }, { password: 'a'.repeat(73) }, { password: '€'.repeat(25) },
          { email: { $ne: null } },
        ]) {
          const { data } = await post('/auth/register', { ...student, ...patch }, { status: 400 });
          assert.equal(data.error.code, 'VALIDATION_ERROR');
          assert.ok(Array.isArray(data.error.details));
        }
      });
      await step('Duplicate normalized email and duplicate phone return conflicts', async () => {
        await post('/auth/register', { ...student, email: 'STUDENT@EXAMPLE.COM' }, { status: 409 });
        await post('/auth/register', { ...student, email: 'other@example.com' }, { status: 409 });
      });
      await step('Tutor registers with a tutor profile and remains pending after email verification', async () => {
        const { data } = await post('/auth/register', tutor, { status: 201 });
        assert.ok(await TutorProfile.findOne({ user_id: data.data.userId }));
        await post('/auth/verify-otp', { email: tutor.email, otp: otpFor(tutor.email) });
        const session = await login(tutor);
        assert.equal(session.result.data.data.user.status, 'pending');
        await request('/users/me', { token: session.token });
      });
      await step('Retired account roles cannot log in or reuse existing access and refresh tokens', async () => {
        const legacyId = new mongoose.Types.ObjectId();
        // Raw insert simulates a record created before the supported roles changed.
        // This belongs only to the isolated test database, not application data.
        await User.collection.insertOne({
          _id: legacyId, email: 'retired-role@example.com', phone: '0912345680',
          password_hash: await bcrypt.hash(password, 10), role: 'center',
          status: 'active', email_verified: true, deleted_at: null, auth_version: 0,
        });
        const token = jwt.sign({ id: legacyId.toString(), role: 'center', version: 0 },
          process.env.JWT_SECRET, { expiresIn: '15m' });
        const refresh = jwt.sign({ id: legacyId.toString(), version: 0 },
          process.env.JWT_REFRESH_SECRET, { expiresIn: '7d', jwtid: randomUUID() });
        await RefreshToken.create({
          user_id: legacyId, token_hash: hash(refresh),
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        });
        const loginResult = await post('/auth/login', { email: 'retired-role@example.com', password }, { status: 403 });
        assert.equal(loginResult.data.error.code, 'ACCOUNT_UNAVAILABLE');
        const meResult = await request('/users/me', { token, status: 403 });
        assert.equal(meResult.data.error.code, 'ACCOUNT_UNAVAILABLE');
        const refreshResult = await post('/auth/refresh', undefined, { cookie: `refreshToken=${refresh}`, status: 403 });
        assert.equal(refreshResult.data.error.code, 'ACCOUNT_UNAVAILABLE');
      });
      await step('Missing, tampered and expired access tokens are rejected', async () => {
        await request('/users/me', { status: 401 });
        await request('/users/me', { token: `${firstSession.token}x`, status: 401 });
        const expired = jwt.sign({ id: studentId, role: 'student', version: 0 }, process.env.JWT_SECRET, { expiresIn: -1 });
        await request('/users/me', { token: expired, status: 401 });
      });
      await step('RBAC and ownership are enforced by backend middleware', async () => {
        const session = await login(student);
        await request('/test/admin', { token: session.token, status: 403 });
        const spoofedRole = jwt.sign({ id: studentId, role: 'admin', version: 0 }, process.env.JWT_SECRET);
        await request('/test/admin', { token: spoofedRole, status: 403 });
        await request(`/test/owner/${studentId}`, { token: session.token });
        await request(`/test/owner/${new mongoose.Types.ObjectId()}`, { token: session.token, status: 403 });
      });
      await step('Independent logins have unique refresh tokens; revoking one preserves another', async () => {
        const one = await login(student);
        const two = await login(student);
        assert.notEqual(one.cookie, two.cookie);
        await post('/auth/logout', undefined, { cookie: one.cookie });
        await post('/auth/refresh', undefined, { cookie: one.cookie, status: 401 });
        await post('/auth/refresh', undefined, { cookie: two.cookie });
        await post('/auth/refresh', undefined, { status: 401 });
        await post('/auth/refresh', undefined, { cookie: 'refreshToken=invalid', status: 401 });
      });

      clearRateLimits();
      await step('Resending OTP has a server-side cooldown and invalidates previous codes', async () => {
        const account = { ...student, email: 'otp@example.com', phone: '0912345681' };
        await post('/auth/register', account, { status: 201 });
        const original = otpFor(account.email);
        const sent = mail.length;
        await post('/auth/resend-otp', { email: account.email }, { status: 429 });
        assert.equal(mail.length, sent);
        await OtpCode.collection.updateOne({ email: account.email }, { $set: { created_at: new Date(Date.now() - 61000) } });
        await post('/auth/resend-otp', { email: account.email });
        const record = await OtpCode.findOne({ email: account.email });
        assert.equal(record.otp_hash, hash(otpFor(account.email)));
        // A randomly repeated numeric code is indistinguishable from the old code.
        if (original !== otpFor(account.email)) {
          await post('/auth/verify-otp', { email: account.email, otp: original }, { status: 400 });
        }
        await post('/auth/verify-otp', { email: account.email, otp: otpFor(account.email) });
      });
      await step('Expired OTP is rejected even before MongoDB TTL cleanup', async () => {
        const account = { ...student, email: 'expired@example.com', phone: '0912345682' };
        await post('/auth/register', account, { status: 201 });
        await OtpCode.updateOne({ email: account.email }, { $set: { expires_at: new Date(Date.now() - 1000) } });
        await post('/auth/verify-otp', { email: account.email, otp: otpFor(account.email) }, { status: 400 });
        assert.equal((await User.findOne({ email: account.email })).email_verified, false);
      });
      await step('OTP brute force is capped at five attempts', async () => {
        const account = { ...student, email: 'attempts@example.com', phone: '0912345683' };
        await post('/auth/register', account, { status: 201 });
        const otp = otpFor(account.email);
        const wrong = otp === '000000' ? '111111' : '000000';
        for (let attempt = 0; attempt < 5; attempt++) {
          await post('/auth/verify-otp', { email: account.email, otp: wrong }, { status: 400 });
        }
        await post('/auth/verify-otp', { email: account.email, otp }, { status: 400 });
        assert.equal((await User.findOne({ email: account.email })).email_verified, false);
      });
      await step('Five concurrent incorrect passwords create a temporary lock that expires automatically', async () => {
        const attempts = await Promise.all(Array.from({ length: 5 }, () => fetch(`${origin}/api/v1/auth/login`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: student.email, password: 'wrong-password' }),
          signal: AbortSignal.timeout(10000),
        })));
        assert.deepEqual(attempts.map((result) => result.status).sort(), [401, 401, 401, 401, 403]);
        await Promise.all(attempts.map((result) => result.arrayBuffer()));
        const user = await User.findById(studentId);
        assert.equal(user.status, 'active');
        assert.equal(user.failed_login_count, 5);
        assert.ok(user.locked_until > new Date());
        await post('/auth/login', { email: student.email, password }, { status: 403 });
        await User.updateOne({ _id: studentId }, { $set: { locked_until: new Date(Date.now() - 1000) } });
        await login(student);
        assert.equal((await User.findById(studentId)).failed_login_count, 0);
      });

      clearRateLimits();
      await step('Forgot-password response does not reveal account existence; reset token is hashed', async () => {
        const known = await post('/auth/forgot-password', { email: student.email });
        const unknown = await post('/auth/forgot-password', { email: 'missing@example.com' });
        assert.deepEqual(known.data, unknown.data);
        const token = resetFor(student.email);
        assert.match(token, /^[a-f0-9]{64}$/);
        const record = await OtpCode.findOne({ email: student.email, type: 'reset_password' });
        assert.equal(record.otp_hash, hash(token));
        assert.ok(record.expires_at - Date.now() > 14 * 60 * 1000);
        const url = new URL(mail.findLast((item) => item.email === student.email && item.url).url);
        assert.equal(url.origin, process.env.CLIENT_URL);
        assert.equal(url.pathname, '/reset-password');
      });
      await step('Reset-password rejects malformed and expired tokens', async () => {
        await post('/auth/reset-password', { token: 'bad', newPassword: password }, { status: 400 });
        await OtpCode.updateOne({ email: student.email, type: 'reset_password' }, { $set: { expires_at: new Date(Date.now() - 1000) } });
        await post('/auth/reset-password', { token: resetFor(student.email), newPassword: password }, { status: 400 });
        await OtpCode.collection.updateOne({ email: student.email, type: 'reset_password' }, { $set: { created_at: new Date(Date.now() - 61000) } });
      });
      let currentPassword = password;
      await step('Single-use reset token accepts only one concurrent request and revokes every old session', async () => {
        const oldOne = await login(student);
        const oldTwo = await login(student);
        await post('/auth/forgot-password', { email: student.email });
        const token = resetFor(student.email);
        currentPassword = 'NewPasswordForReset123!';
        const attempts = await Promise.all([0, 1].map(() => fetch(`${origin}/api/v1/auth/reset-password`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, newPassword: currentPassword }),
          signal: AbortSignal.timeout(10000),
        })));
        assert.deepEqual(attempts.map((result) => result.status).sort(), [200, 400]);
        await Promise.all(attempts.map((result) => result.arrayBuffer()));
        for (const session of [oldOne, oldTwo]) {
          await request('/users/me', { token: session.token, status: 401 });
          await post('/auth/refresh', undefined, { cookie: session.cookie, status: 401 });
        }
        await post('/auth/login', { email: student.email, password }, { status: 401 });
        await login(student, currentPassword);
      });
      await step('Change-password checks old password and revokes access plus refresh on all devices', async () => {
        const one = await login(student, currentPassword);
        const two = await login(student, currentPassword);
        await request('/auth/change-password', {
          method: 'PUT', token: one.token,
          body: { oldPassword: 'incorrect-password', newPassword: 'ChangedPassword123!' }, status: 400,
        });
        await request('/auth/change-password', {
          method: 'PUT', token: one.token,
          body: { oldPassword: currentPassword, newPassword: 'ChangedPassword123!' },
        });
        currentPassword = 'ChangedPassword123!';
        for (const session of [one, two]) {
          await request('/users/me', { token: session.token, status: 401 });
          await post('/auth/refresh', undefined, { cookie: session.cookie, status: 401 });
        }
        await login(student, currentPassword);
      });
      await step('Logout-all revokes every device and old access token', async () => {
        const one = await login(student, currentPassword);
        const two = await login(student, currentPassword);
        await post('/auth/logout-all', undefined, { token: one.token, cookie: one.cookie });
        for (const session of [one, two]) {
          await request('/users/me', { token: session.token, status: 401 });
          await post('/auth/refresh', undefined, { cookie: session.cookie, status: 401 });
        }
      });
      await step('Locked or soft-deleted users cannot reuse access/refresh or log in', async () => {
        for (const state of [{ status: 'locked' }, { status: 'active', deleted_at: new Date() }]) {
          await User.updateOne({ _id: studentId }, { $set: { status: 'active', deleted_at: null } });
          const session = await login(student, currentPassword);
          await User.updateOne({ _id: studentId }, { $set: state });
          await request('/users/me', { token: session.token, status: 403 });
          await post('/auth/refresh', undefined, { cookie: session.cookie, status: 403 });
          await post('/auth/login', { email: student.email, password: currentPassword }, { status: state.deleted_at ? 401 : 403 });
        }
      });
      await step('CORS allows configured frontend and denies an unrelated origin', async () => {
        const allowed = await request('/health', { headers: { Origin: process.env.CLIENT_URL } });
        assert.equal(allowed.response.headers.get('access-control-allow-origin'), process.env.CLIENT_URL);
        const denied = await request('/health', { headers: { Origin: 'https://untrusted.example' }, status: 403 });
        assert.equal(denied.response.headers.get('access-control-allow-origin'), null);
      });

      clearRateLimits();
      await step('Authentication IP rate limit returns 429 and Retry-After', async () => {
        let blocked;
        for (let count = 0; count < 65; count++) {
          const response = await fetch(`${origin}/api/v1/auth/login`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'missing@example.com', password }),
            signal: AbortSignal.timeout(10000),
          });
          const data = await response.json();
          if (response.status === 429) { blocked = { response, data }; break; }
          assert.equal(response.status, 401);
        }
        assert.ok(blocked, 'Authentication limiter never blocked repeated requests');
        assert.equal(blocked.data.error.code, 'TOO_MANY_REQUESTS');
        assert.ok(Number(blocked.response.headers.get('retry-after')) > 0);
      });
    }
    console.log(`PASS: ${completed} integration scenarios.`);
    return completed;
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    // The name is generated above; never drop a configured application DB.
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === testDbName && /^gia_su_auth_test_[a-f0-9]{32}$/.test(testDbName)) {
      await mongoose.connection.dropDatabase();
    }
    await mongoose.disconnect();
  }
}

module.exports = { runSuite };
if (require.main === module) {
  runSuite().catch((error) => { console.error(error); process.exitCode = 1; });
}
