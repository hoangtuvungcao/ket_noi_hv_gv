const assert = require('node:assert/strict');
const { test } = require('node:test');
const nodemailer = require('nodemailer');

const keys = ['NODE_ENV', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];
async function scenario(env, run) {
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const original = { createTransport: nodemailer.createTransport, info: console.info, error: console.error };
  const logs = []; const calls = []; const verifyCalls = []; let fail;
  try {
    for (const key of keys) delete process.env[key];
    Object.assign(process.env, env);
    console.info = (...args) => logs.push(args);
    console.error = (...args) => logs.push(args);
    nodemailer.createTransport = (options) => ({
      sendMail: async (mail) => { calls.push({ options, mail }); if (fail) throw fail; },
      verify: async () => { verifyCalls.push(options); if (fail) throw fail; return true; },
    });
    delete require.cache[require.resolve('./src/utils/email.util')];
    await run({ ...require('./src/utils/email.util'), logs, calls, verifyCalls, failWith: (error) => { fail = error; } });
  } finally {
    nodemailer.createTransport = original.createTransport; console.info = original.info; console.error = original.error;
    for (const key of keys) previous[key] === undefined ? delete process.env[key] : process.env[key] = previous[key];
    delete require.cache[require.resolve('./src/utils/email.util')];
  }
}
test('Development without SMTP prints the OTP and does not attempt delivery', async () => scenario({ NODE_ENV: 'development' }, async ({ sendOtpEmail, calls, logs }) => {
  await sendOtpEmail('learner@example.com', '123456');
  assert.equal(calls.length, 0); assert.match(JSON.stringify(logs), /123456/);
}));
test('Gmail does not print OTP to terminal when account credentials are missing', async () => scenario({ NODE_ENV: 'development', SMTP_HOST: 'smtp.gmail.com' }, async ({ sendOtpEmail, calls, logs }) => {
  await assert.rejects(sendOtpEmail('learner@example.com', '123456'), { code: 'EMAIL_SERVICE_UNAVAILABLE', statusCode: 503 });
  assert.equal(calls.length, 0); assert.doesNotMatch(JSON.stringify(logs), /123456/);
}));
test('Host alone reports missing sender configuration instead of a generic delivery error', async () => scenario({ NODE_ENV: 'development', SMTP_HOST: 'smtp.gmail.com' }, async ({ sendOtpEmail, calls, logs }) => {
  await assert.rejects(sendOtpEmail('learner@example.com', '123456'), { code: 'EMAIL_SERVICE_UNAVAILABLE', statusCode: 503 });
  assert.equal(calls.length, 0); assert.match(JSON.stringify(logs), /SMTP_FROM/); assert.ok(!JSON.stringify(logs).includes('123456'));
}));
test('Incomplete SMTP credentials are rejected before sending', async () => scenario({ NODE_ENV: 'development', SMTP_USER: 'sender@example.com' }, async ({ sendOtpEmail, calls }) => {
  await assert.rejects(sendOtpEmail('learner@example.com', '123456'), { code: 'EMAIL_SERVICE_UNAVAILABLE' }); assert.equal(calls.length, 0);
}));
test('Gmail credentials default to Gmail host and use the authenticated sender', async () => scenario({ NODE_ENV: 'development', SMTP_USER: 'sender@example.com', SMTP_PASS: 'private-app-password' }, async ({ sendOtpEmail, calls }) => {
  await sendOtpEmail('learner@example.com', '123456'); assert.equal(calls[0].options.host, 'smtp.gmail.com'); assert.equal(calls[0].mail.from.address, 'sender@example.com');
}));
test('SMTP check verifies authenticated Gmail without sending an email', async () => scenario({ NODE_ENV: 'development', SMTP_USER: 'sender@example.com', SMTP_PASS: 'private-app-password' }, async ({ verifyEmailTransport, calls, verifyCalls }) => {
  assert.equal(await verifyEmailTransport(), true); assert.equal(verifyCalls.length, 1); assert.equal(verifyCalls[0].host, 'smtp.gmail.com'); assert.equal(calls.length, 0);
}));
test('SMTP check returns a safe diagnostic on authentication failure', async () => scenario({ NODE_ENV: 'development', SMTP_USER: 'sender@example.com', SMTP_PASS: 'private-app-password' }, async ({ verifyEmailTransport, logs, failWith }) => {
  failWith(Object.assign(new Error('private-app-password'), { code: 'EAUTH', responseCode: 535 }));
  await assert.rejects(verifyEmailTransport(), { code: 'EMAIL_CONNECTION_FAILED', statusCode: 503 });
  const output = JSON.stringify(logs); assert.match(output, /EAUTH/); assert.match(output, /535/); assert.ok(!output.includes('private-app-password'));
}));
test('Unauthenticated SMTP relays remain supported with an explicit sender', async () => scenario({ NODE_ENV: 'development', SMTP_HOST: '127.0.0.1', SMTP_FROM: 'sender@example.com' }, async ({ sendOtpEmail, calls }) => {
  await sendOtpEmail('learner@example.com', '123456'); assert.equal(calls.length, 1); assert.equal(calls[0].options.auth, undefined);
}));
test('SMTP failure logs only safe diagnostic codes and never falls back to printing OTP', async () => scenario({ NODE_ENV: 'development', SMTP_USER: 'sender@example.com', SMTP_PASS: 'private-app-password' }, async ({ sendOtpEmail, logs, failWith }) => {
  failWith(Object.assign(new Error('private-app-password learner@example.com 123456'), { code: 'EAUTH', responseCode: 535 }));
  await assert.rejects(sendOtpEmail('learner@example.com', '123456'), { code: 'EMAIL_DELIVERY_FAILED', statusCode: 503 });
  const output = JSON.stringify(logs); assert.match(output, /EAUTH/); assert.match(output, /535/);
  for (const secret of ['private-app-password', 'learner@example.com', '123456']) assert.ok(!output.includes(secret));
}));
test('Production without SMTP fails without printing a reset link', async () => scenario({ NODE_ENV: 'production' }, async ({ sendPasswordResetEmail, logs }) => {
  await assert.rejects(sendPasswordResetEmail('learner@example.com', 'https://example.com/reset?token=private'), { code: 'EMAIL_SERVICE_UNAVAILABLE', statusCode: 503 }); assert.equal(logs.length, 0);
}));
