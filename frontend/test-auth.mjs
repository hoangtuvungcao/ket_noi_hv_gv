import test from 'node:test';
import assert from 'node:assert/strict';
import axios from 'axios';

let scenario = 0;
const loadSession = () => import(`./src/services/axiosClient.js?scenario=${++scenario}`);
const tick = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const unauthorized = (config) => new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
  status: 401,
  config,
  data: { success: false, error: { code: 'INVALID_TOKEN', message: 'Phiên không hợp lệ.' } },
});
const success = (config) => ({ status: 200, config, data: { success: true, data: { id: 'user' } } });

await test('startup restore and protected requests share one refresh', async () => {
  const session = await loadSession();
  const refresh = deferred();
  const originalPost = axios.post;
  let refreshCount = 0;
  axios.post = () => { refreshCount += 1; return refresh.promise; };
  session.default.defaults.adapter = async (config) => {
    if (config.headers.Authorization !== 'Bearer restored') throw unauthorized(config);
    return success(config);
  };
  try {
    const firstRestore = session.refreshAccessToken();
    const secondRestore = session.refreshAccessToken();
    const request = session.default.get('/users/me');
    await tick();
    assert.equal(refreshCount, 1);
    refresh.resolve({ data: { data: { accessToken: 'restored' } } });
    assert.equal(await firstRestore, 'restored');
    assert.equal(await secondRestore, 'restored');
    assert.equal((await request).success, true);
  } finally { axios.post = originalPost; }
});

await test('parallel 401 responses share refresh and retry with the new token', async () => {
  const session = await loadSession();
  const refresh = deferred();
  const originalPost = axios.post;
  let refreshCount = 0;
  axios.post = () => { refreshCount += 1; return refresh.promise; };
  session.setAccessToken('expired');
  session.default.defaults.adapter = async (config) => {
    if (config.headers.Authorization !== 'Bearer fresh') throw unauthorized(config);
    return success(config);
  };
  try {
    const requests = Promise.all([session.default.get('/users/me'), session.default.get('/users/me')]);
    await tick();
    assert.equal(refreshCount, 1);
    refresh.resolve({ data: { data: { accessToken: 'fresh' } } });
    assert.equal((await requests).length, 2);
    assert.equal(session.getAccessToken(), 'fresh');
  } finally { axios.post = originalPost; }
});

await test('a late 401 from the old token uses the refreshed token without refreshing again', async () => {
  const session = await loadSession();
  const late = deferred();
  const originalPost = axios.post;
  let refreshCount = 0;
  let lateConfig;
  axios.post = async () => { refreshCount += 1; return { data: { data: { accessToken: 'fresh' } } }; };
  session.setAccessToken('expired');
  session.default.defaults.adapter = async (config) => {
    if (config.headers.Authorization === 'Bearer fresh') return success(config);
    if (config.url === '/users/late') { lateConfig = config; return late.promise; }
    throw unauthorized(config);
  };
  try {
    const lateRequest = session.default.get('/users/late');
    await tick();
    await session.default.get('/users/me');
    late.reject(unauthorized(lateConfig));
    assert.equal((await lateRequest).success, true);
    assert.equal(refreshCount, 1);
  } finally { axios.post = originalPost; }
});

await test('failed or malformed refresh rejects all waiters and clears the authenticated user', async () => {
  const originalPost = axios.post;
  try {
    for (const malformed of [false, true]) {
      const session = await loadSession();
      const refresh = deferred();
      let user = { id: 'user' };
      let cleared = 0;
      axios.post = () => refresh.promise;
      session.setAccessToken('expired');
      session.setLogoutHandler(() => { user = null; cleared += 1; });
      session.default.defaults.adapter = async (config) => { throw unauthorized(config); };
      const outcomes = Promise.allSettled([session.default.get('/users/me'), session.default.get('/users/me')]);
      await tick();
      if (malformed) refresh.resolve({ data: { data: {} } });
      else refresh.reject(unauthorized({}));
      assert.deepEqual((await outcomes).map((result) => result.status), ['rejected', 'rejected']);
      assert.equal(session.getAccessToken(), null);
      assert.equal(user, null);
      assert.equal(cleared, 1);
    }
  } finally { axios.post = originalPost; }
});

await test('an in-flight refresh cannot restore the session after logout', async () => {
  const session = await loadSession();
  const refresh = deferred();
  const originalPost = axios.post;
  axios.post = () => refresh.promise;
  session.setAccessToken('old');
  try {
    const pending = session.refreshAccessToken();
    session.clearAuthSession();
    refresh.resolve({ data: { data: { accessToken: 'stale' } } });
    await assert.rejects(pending, (error) => error.error.code === 'SESSION_CHANGED');
    assert.equal(session.getAccessToken(), null);
  } finally { axios.post = originalPost; }
});

await test('old refresh success or failure does not overwrite a newer login', async () => {
  const originalPost = axios.post;
  try {
    for (const fails of [false, true]) {
      const session = await loadSession();
      const refresh = deferred();
      let cleared = false;
      axios.post = () => refresh.promise;
      session.setAccessToken('old');
      session.setLogoutHandler(() => { cleared = true; });
      const pending = session.refreshAccessToken();
      session.setAccessToken('new-login');
      if (fails) {
        refresh.reject(unauthorized({}));
        await assert.rejects(pending);
      } else {
        refresh.resolve({ data: { data: { accessToken: 'stale' } } });
        await assert.rejects(pending, (error) => error.error.code === 'SESSION_CHANGED');
      }
      assert.equal(session.getAccessToken(), 'new-login');
      assert.equal(cleared, false);
    }
  } finally { axios.post = originalPost; }
});

await test('a protected mutation waiting for refresh is not retried under a newer login', async () => {
  const session = await loadSession();
  const refresh = deferred();
  const originalPost = axios.post;
  let mutations = 0;
  let cleared = false;
  axios.post = () => refresh.promise;
  session.setAccessToken('old-user');
  session.setLogoutHandler(() => { cleared = true; });
  session.default.defaults.adapter = async (config) => {
    mutations += 1;
    if (mutations === 1) throw unauthorized(config);
    return success(config);
  };
  try {
    const pending = session.default.put('/auth/change-password', { oldPassword: 'old-password', newPassword: 'new-password' });
    await tick();
    session.setAccessToken('new-user');
    refresh.resolve({ data: { data: { accessToken: 'old-user-refreshed' } } });
    await assert.rejects(pending, (error) => error.error.code === 'SESSION_CHANGED');
    assert.equal(mutations, 1);
    assert.equal(session.getAccessToken(), 'new-user');
    assert.equal(cleared, false);
  } finally { axios.post = originalPost; }
});

await test('a newer login starts its own refresh while an old session refresh is pending', async () => {
  const session = await loadSession();
  const oldRefresh = deferred();
  const newRefresh = deferred();
  const originalPost = axios.post;
  let refreshCount = 0;
  axios.post = () => (++refreshCount === 1 ? oldRefresh.promise : newRefresh.promise);
  session.setAccessToken('old-user');
  try {
    const obsolete = session.refreshAccessToken();
    session.setAccessToken('new-user');
    const current = session.refreshAccessToken();
    assert.equal(refreshCount, 2);
    oldRefresh.resolve({ data: { data: { accessToken: 'old-user-refreshed' } } });
    await assert.rejects(obsolete, (error) => error.error.code === 'SESSION_CHANGED');
    newRefresh.resolve({ data: { data: { accessToken: 'new-user-refreshed' } } });
    assert.equal(await current, 'new-user-refreshed');
    assert.equal(session.getAccessToken(), 'new-user-refreshed');
  } finally { axios.post = originalPost; }
});

await test('a protected request that finishes after logout cannot start a new refresh', async () => {
  const session = await loadSession();
  const response = deferred();
  const originalPost = axios.post;
  let config;
  let refreshCount = 0;
  axios.post = async () => { refreshCount += 1; return { data: { data: { accessToken: 'stale' } } }; };
  session.setAccessToken('old');
  session.default.defaults.adapter = (request) => { config = request; return response.promise; };
  try {
    const pending = session.default.get('/users/me');
    await tick();
    session.clearAuthSession();
    response.reject(unauthorized(config));
    await assert.rejects(pending, (error) => error.error.code === 'SESSION_CHANGED');
    assert.equal(refreshCount, 0);
    assert.equal(session.getAccessToken(), null);
  } finally { axios.post = originalPost; }
});

await test('public auth errors do not refresh or clear an existing session', async () => {
  const session = await loadSession();
  const originalPost = axios.post;
  let refreshCount = 0;
  let cleared = false;
  axios.post = async () => { refreshCount += 1; throw new Error('Unexpected refresh'); };
  session.setAccessToken('current');
  session.setLogoutHandler(() => { cleared = true; });
  session.default.defaults.adapter = async (config) => { throw unauthorized(config); };
  try {
    for (const path of ['/auth/login', '/auth/verify-otp', '/auth/reset-password']) {
      await assert.rejects(session.default.post(path, {}), (error) => error.error.code === 'INVALID_TOKEN');
    }
    assert.equal(refreshCount, 0);
    assert.equal(cleared, false);
    assert.equal(session.getAccessToken(), 'current');
  } finally { axios.post = originalPost; }
});

await test('a rejected retry ends the session without an infinite refresh loop', async () => {
  const session = await loadSession();
  const originalPost = axios.post;
  let refreshCount = 0;
  let cleared = 0;
  axios.post = async () => { refreshCount += 1; return { data: { data: { accessToken: 'invalid-new-token' } } }; };
  session.setAccessToken('expired');
  session.setLogoutHandler(() => { cleared += 1; });
  session.default.defaults.adapter = async (config) => { throw unauthorized(config); };
  try {
    await assert.rejects(session.default.get('/users/me'));
    assert.equal(refreshCount, 1);
    assert.equal(cleared, 1);
    assert.equal(session.getAccessToken(), null);
  } finally { axios.post = originalPost; }
});

await test('private document downloads keep authorization and return file bytes', async () => {
  const session = await loadSession();
  const bytes = new Blob(['private document'], { type: 'application/pdf' });
  session.setAccessToken('document-owner');
  session.default.defaults.adapter = async (config) => {
    assert.equal(config.headers.Authorization, 'Bearer document-owner');
    assert.equal(config.responseType, 'blob');
    return { status: 200, config, data: bytes };
  };
  const result = await session.default.get('/documents/private/file?token=signed', { responseType: 'blob' });
  assert.equal(result, bytes);
  assert.equal(await result.text(), 'private document');
});

await test('JSON errors from private Blob downloads remain readable', async () => {
  const session = await loadSession();
  session.setAccessToken('document-owner');
  session.default.defaults.adapter = async (config) => {
    throw new axios.AxiosError('Forbidden', 'ERR_BAD_REQUEST', config, null, {
      status: 403, config,
      data: new Blob([JSON.stringify({ success: false, error: { code: 'LINK_EXPIRED', message: 'Liên kết đã hết hạn.' } })], { type: 'application/json' }),
    });
  };
  await assert.rejects(session.default.get('/documents/private/file?token=expired', { responseType: 'blob' }),
    (error) => error.error.code === 'LINK_EXPIRED' && error.error.message === 'Liên kết đã hết hạn.');
  assert.equal(session.getAccessToken(), 'document-owner');
});

await test('private Blob download can refresh an expired access token once', async () => {
  const session = await loadSession();
  const originalPost = axios.post;
  let refreshCount = 0;
  axios.post = async () => { refreshCount += 1; return { data: { data: { accessToken: 'fresh-owner-token' } } }; };
  session.setAccessToken('expired-owner-token');
  session.default.defaults.adapter = async (config) => {
    if (config.headers.Authorization === 'Bearer fresh-owner-token') {
      return { status: 200, config, data: new Blob(['document'], { type: 'image/png' }) };
    }
    throw new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
      status: 401, config,
      data: new Blob([JSON.stringify({ success: false, error: { code: 'TOKEN_EXPIRED' } })], { type: 'application/json' }),
    });
  };
  try {
    const result = await session.default.get('/documents/private/file?token=signed', { responseType: 'blob' });
    assert.equal(await result.text(), 'document');
    assert.equal(refreshCount, 1);
  } finally { axios.post = originalPost; }
});
