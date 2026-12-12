const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { pathToFileURL } = require('node:url');
const root = __dirname;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const tmpPrefix = 'gia-su-browser-'; 
let browser, vite, server, mongoose, browserSocket;
let tmp, dbName;
const failures = [];
async function main() {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), tmpPrefix));
  process.env.NODE_ENV = 'test';
  process.env.CLIENT_URL = 'http://127.0.0.1:5193';
  process.env.JWT_SECRET = 'browser-test-access-secret';
  process.env.JWT_REFRESH_SECRET = 'browser-test-refresh-secret';
  process.env.ENCRYPTION_KEY = '12345678901234567890123456789012';
  process.env.PRIVATE_UPLOAD_DIR = path.join(tmp, 'private');
  process.env.AVATAR_UPLOAD_DIR = path.join(tmp, 'avatars');
  mongoose = require('./backend/node_modules/mongoose');
  const { User, StudentProfile, TutorProfile, Subject } = require('./backend/src/models');
  dbName = `gia_su_browser_test_${randomUUID().replaceAll('-', '')}`;
  await mongoose.connect('mongodb://127.0.0.1:27017', { dbName });
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  for (const [index, role] of ['student', 'tutor', 'admin'].entries()) {
    const user = await User.create({ email: `${role}@browser.example.com`, phone: `091234568${index}`, password_hash: 'BrowserPassword123!', role, email_verified: true, status: role === 'tutor' ? 'pending' : 'active' });
    if (role === 'student') await StudentProfile.create({ user_id: user._id });
    if (role === 'tutor') await TutorProfile.create({ user_id: user._id });
  }
  const math = await Subject.create({ name: 'Toán', level: 'THPT' });
  server = require('./backend/src/app').listen(0, '127.0.0.1');
  await once(server, 'listening');
  const api = `http://127.0.0.1:${server.address().port}/api/v1`;
  process.chdir(path.join(root, 'frontend'));
  const { createServer } = await import(pathToFileURL(path.join(root, 'frontend/node_modules/vite/dist/node/index.js')).href);
  vite = await createServer({ root: path.join(root, 'frontend'), configFile: path.join(root, 'frontend/vite.config.js'), server: { host: '127.0.0.1', port: 5193, strictPort: true, open: false }, define: { 'import.meta.env.VITE_API_URL': JSON.stringify(api) } });
  await vite.listen();
  browser = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${path.join(tmp, 'chrome')}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  browser.on('error', error => failures.push(error.message));
  let port;
  for (let i = 0; i < 150; i++) {
    try { port = Number((await fs.readFile(path.join(tmp, 'chrome/DevToolsActivePort'), 'utf8')).split('\n')[0]); break; } catch {}
    if (failures.length) throw new Error(failures[0]);
    await delay(100);
  }
  assert.ok(port, 'Headless Chrome did not start');
  let tabs;
  for (let i = 0; i < 50; i++) {
    try { tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; }
    catch (error) { if (i === 49) { console.error('Chrome debug port:', port, 'exit:', browser.exitCode, 'cause:', error.cause?.code); throw error; } await delay(100); }
  }
  browserSocket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  await once(browserSocket, 'open');
  let sequence = 0;
  const pending = new Map();
  browserSocket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id); pending.delete(message.id);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') failures.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); browserSocket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => {
    const response = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    return response.result?.value;
  };
  const waitFor = async (expression, label) => {
    for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await delay(100); }
    throw new Error(`Browser timeout: ${label}; ${await evaluate('document.body.innerText')}`);
  };
  const navigate = async route => { await cdp('Page.navigate', { url: `http://127.0.0.1:5193${route}` }); await delay(250); };
  const setInput = async (selector, value) => evaluate(`(() => { const input = document.querySelector(${JSON.stringify(selector)}); if(!input) throw Error('Missing input'); const proto = input.tagName === 'SELECT' ? HTMLSelectElement.prototype : input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  const clickText = async text => evaluate(`(() => {const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(text)});if(!b)throw Error('Missing button'); b.click();})()`);
  const login = async role => {
    await navigate('/login');
    await waitFor(`!!document.querySelector('input[name="email"]')`, 'login');
    await setInput('input[name="email"]', `${role}@browser.example.com`);
    await setInput('input[name="password"]', 'BrowserPassword123!');
    await evaluate('document.querySelector("form").requestSubmit()');
    await waitFor('location.pathname === "/dashboard" && !!document.querySelector("h1")', `${role} dashboard`);
  };
  await cdp('Runtime.enable'); await cdp('Page.enable');
  await navigate('/tutors');
  await waitFor('document.body.innerText.includes("Chưa có kết quả phù hợp")', 'public empty search');
  assert.equal(await evaluate('getComputedStyle(document.querySelector("h1")).fontWeight'), '800', 'Tailwind styles must be loaded');
  await login('tutor'); await navigate('/tutor/teaching');
  await waitFor('document.body.innerText.includes("Thêm môn dạy")', 'teaching form');
  await clickText('+ Thêm môn dạy');
  await setInput('[aria-label="Môn dạy 1"]', math.id);
  await setInput('[aria-label="Trình độ môn 1"]', 'Lớp 10');
  await setInput('[aria-label="Học phí môn 1"]', '250000');
  await evaluate('document.querySelectorAll("form")[0].requestSubmit()');
  await waitFor('document.body.innerText.includes("Đã lưu môn học và học phí")', 'save tutor offerings');
  await clickText('+ Thêm khung giờ');
  await evaluate('document.querySelectorAll("form")[1].requestSubmit()');
  await waitFor('document.body.innerText.includes("Đã lưu lịch rảnh")', 'save availability');
  const tutorUser = await User.findOne({ role: 'tutor' });
  await TutorProfile.updateOne({ user_id: tutorUser.id }, { full_name: 'Gia Sư Toán Kiểm Thử', verification_status: 'approved', teaching_areas: ['Hà Nội'] });
  await User.updateOne({ _id: tutorUser.id }, { status: 'active' });
  await navigate('/tutors');
  await waitFor('document.body.innerText.includes("Gia Sư Toán Kiểm Thử")', 'public tutor card');
  await navigate(`/tutors/${tutorUser.id}`);
  await waitFor('document.body.innerText.includes("Lớp 10") && document.body.innerText.includes("18:00")', 'public tutor detail');
  await login('student'); await navigate('/student/requests/new');
  await waitFor('!!document.querySelector("#subjectId")', 'request form');
  await setInput('#subjectId', math.id); await setInput('#level', 'Lớp 10');
  await setInput('#province', 'Hà Nội'); await setInput('#district', 'Cầu Giấy');
  await setInput('#budget', '250000'); await setInput('#description', 'Cần học toán nâng cao và ôn tập kiến thức.');
  await evaluate('document.querySelector("form").requestSubmit()');
  await waitFor('location.pathname === "/student/requests" && document.body.innerText.includes("Chờ kiểm duyệt")', 'created pending request');
  const { ClassRequest } = require('./backend/src/models');
  const post = await ClassRequest.findOne();
  await login('admin'); await navigate('/admin/posts');
  await waitFor('document.body.innerText.includes("Lớp 10")', 'admin posts queue');
  await navigate(`/admin/posts/${post.id}`);
  await waitFor('document.body.innerText.includes("Duyệt và hiển thị tin")', 'admin review form');
  await setInput('#review-reason', 'Vui lòng bổ sung lịch học mong muốn.');
  await clickText('Từ chối tin');
  await waitFor('document.body.innerText.includes("Đã từ chối tin và lưu lý do")', 'rejection saved');
  await login('student'); await navigate(`/student/requests/${post.id}/edit`);
  await waitFor('document.querySelector("#level")?.value === "Lớp 10"', 'edit request prefilled');
  await setInput('#preferredSchedule', 'Tối thứ 2 và thứ 4');
  await evaluate('document.querySelector("form").requestSubmit()');
  await waitFor('location.pathname === "/student/requests" && document.body.innerText.includes("Chờ kiểm duyệt")', 'resubmitted request');
  await login('admin'); await navigate(`/admin/posts/${post.id}`);
  await waitFor('document.body.innerText.includes("Duyệt và hiển thị tin")', 'review resubmission');
  await clickText('Duyệt và hiển thị tin');
  await waitFor('document.body.innerText.includes("Đã duyệt tin")', 'approval saved');
  await navigate('/class-requests');
  await waitFor('document.body.innerText.includes("Lớp 10")', 'public class card');
  await navigate(`/class-requests/${post.id}`);
  await waitFor('document.body.innerText.includes("Tối thứ 2 và thứ 4")', 'public class detail');
  for (const route of ['/tutors', `/tutors/${tutorUser.id}`, '/class-requests', `/class-requests/${post.id}`]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await navigate(route); await delay(300);
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), true, `Mobile overflow: ${route}`);
  }
  await cdp('Emulation.clearDeviceMetricsOverride');
  await login('student'); await navigate('/student/requests');
  await waitFor('document.body.innerText.includes("Gỡ tin")', 'owner request list');
  await clickText('Gỡ tin');
  await waitFor('!!document.querySelector("[role=dialog]")', 'remove confirmation');
  await evaluate('[...document.querySelectorAll("[role=dialog] button")].find(b=>b.textContent.trim()==="Gỡ tin").click()');
  await waitFor('document.body.innerText.includes("Đã gỡ tin khỏi danh sách")', 'request removed');
  await navigate('/admin/posts'); await waitFor('location.pathname === "/unauthorized"', 'student role guard');
  assert.deepEqual(failures, [], 'Browser runtime errors');
  console.log('PASS: Chrome end-to-end tutor subjects/schedule, public tutor search/detail, student create/edit/remove, admin reject/approve, public class search/detail, mobile widths and role guard.');

}
main().catch(error => { console.error(error.stack); process.exitCode = 1; }).finally(async () => {
  browserSocket?.close();
  if (browser && browser.exitCode === null) { browser.kill(); await delay(750); }
  if (vite) await vite.close();
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  if (mongoose?.connection.readyState === 1 && mongoose.connection.name === dbName && /^gia_su_browser_test_[a-f0-9]{32}$/.test(dbName)) await mongoose.connection.dropDatabase();
  if (mongoose) await mongoose.disconnect();
  if (tmp && path.dirname(tmp) === os.tmpdir() && path.basename(tmp).startsWith(tmpPrefix)) await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(error => console.error('Temporary browser cleanup:', error.code));
});
