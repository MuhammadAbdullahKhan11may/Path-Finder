/*
 * Drives an installed Chrome or Edge with Node's built-ins, so there is nothing to install.
 * Every request to the backend's address is answered here by a stand-in: the tests never
 * reach the real backend, create accounts or call Gemini.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.STUDENT_DIR || fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const BROWSERS = [
  process.env.BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium'
];
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function startBrowser() {
  const server = createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(path.resolve(ROOT)) || !path.extname(file) || !existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'text/plain' }).end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const site = 'http://127.0.0.1:' + server.address().port + '/';

  const executable = BROWSERS.find((p) => p && existsSync(p));
  if (!executable) throw new Error('Chrome or Edge was not found. Set BROWSER_PATH.');
  const profile = mkdtempSync(path.join(tmpdir(), 'pf-test-'));
  const child = spawn(executable, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--host-resolver-rules=MAP student-site.example 127.0.0.1', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('The browser did not start: ' + output)), 20000);
    child.stderr.on('data', (d) => {
      output += d;
      const found = output.match(/ws:\/\/\S+/);
      if (found) { clearTimeout(timer); resolve(found[0]); }
    });
  });

  const socket = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let lastId = 0;
  const waiting = new Map();
  const listeners = new Map(); // sessionId -> handler
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    waiting.set(++lastId, { resolve, reject });
    socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
  });
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!m.id) return listeners.get(m.sessionId)?.(m.method, m.params);
    const { resolve, reject } = waiting.get(m.id);
    waiting.delete(m.id);
    if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
  };

  /** One isolated browser profile with one tab. `api` answers backend calls. */
  async function newPage(api) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cdp = (method, params) => send(method, params, sessionId);
    const page = { apiCalls: [], errors: [] };

    listeners.set(sessionId, async (method, p) => {
      if (method === 'Runtime.exceptionThrown') page.errors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
      if (method !== 'Fetch.requestPaused') return;
      const { method: verb, url, postData, headers } = p.request;
      const cors = [['Access-Control-Allow-Origin', '*'], ['Access-Control-Allow-Headers', '*, Authorization, Content-Type'], ['Access-Control-Allow-Methods', 'GET, POST, PUT']]
        .map(([name, value]) => ({ name, value }));
      let reply = { status: 204, body: '' };
      if (verb !== 'OPTIONS') {
        const call = { route: verb + ' ' + url.split('/api')[1], body: postData ? JSON.parse(postData) : undefined, auth: headers.Authorization };
        page.apiCalls.push(call);
        reply = (await api?.(call)) || { status: 500, body: '' };
      }
      const body = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body);
      // The page may have given up waiting, which is what the timeout test wants.
      await cdp('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: reply.status, responseHeaders: cors, body: Buffer.from(body).toString('base64') }).catch(() => {});
    });
    await Promise.all([cdp('Runtime.enable'), cdp('Page.enable'), cdp('Fetch.enable', { patterns: [{ urlPattern: '*://localhost:3000/*' }, { urlPattern: '*://127.0.0.1:3000/*' }] })]);

    /** Runs a function (with JSON arguments) in the page. */
    page.run = async (fn, ...args) => {
      const r = await cdp('Runtime.evaluate', { expression: '(' + fn + ')(...' + JSON.stringify(args) + ')', awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    page.until = async (what, fn, ...args) => {
      const end = Date.now() + 10000;
      while (Date.now() < end) {
        if (await page.run(fn, ...args).catch(() => false)) return; // The page may be navigating.
        await sleep(40);
      }
      const seen = await page.run(() => location.href + '\n' + document.body.innerText.slice(0, 600)).catch(String);
      throw new Error('Timed out waiting for ' + what + '. Page: ' + seen);
    };
    page.on = (file) => page.until(file, (f) => location.pathname === '/' + f && document.readyState === 'complete', file);
    /** `host` opens the same files under another name, as if on a real site. */
    page.goto = async (file, host = '127.0.0.1') => { await cdp('Page.navigate', { url: site.replace('127.0.0.1', host) + file }); await page.on(file.split(/[?#]/)[0]); };
    page.sees = (text) => page.until('"' + text + '"', (t) => document.body.innerText.toLowerCase().includes(t.toLowerCase()), text);
    page.text = () => page.run(() => document.body.innerText);
    page.click = (selector) => page.run((s) => document.querySelector(s).click(), selector);
    page.fill = (id, value) => page.run((i, v) => {
      const el = document.getElementById(i);
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, id, value);
    page.value = (id) => page.run((i) => document.getElementById(i).value, id);
    page.resize = (width, height = 800) => cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 800 });
    page.close = () => send('Target.disposeBrowserContext', { browserContextId });
    return page;
  }

  async function close() {
    const exited = new Promise((resolve) => child.once('exit', resolve));
    await send('Browser.close').catch(() => {});
    await Promise.race([exited, sleep(5000)]);
    child.kill();
    server.closeAllConnections();
    server.close();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* Windows can hold the folder briefly */ }
  }
  return { newPage, close };
}

/* ---------- Questionnaire steps ---------- */
export const next = (page) => page.click('#next-btn');
export const onStep = (page, n) => page.until('step ' + n, (i) => !document.querySelector('.step[data-step="' + i + '"]').hidden, n - 1);

export async function fillAcademics(page, { name, grade = '82' } = {}) {
  if (name) await page.fill('fullName', name);
  await page.fill('educationLevel', 'intermediate');
  await page.fill('stream', 'pre-engineering');
  await page.click('input[name="subjects"][value="Mathematics"]');
  await page.fill('gradeValue', grade);
}
export async function finishAssessment(page, ambitions = '') {
  await next(page); await onStep(page, 2);
  await page.click('input[name="interests"][value="technology"]');
  await next(page); await onStep(page, 3);
  await page.run(() => document.querySelectorAll('.skill-card').forEach((c) => c.querySelector('input[value="3"]').click()));
  await next(page); await onStep(page, 4);
  await page.click('input[name="careerAreas"][value="technology"]');
  await page.fill('studyPreference', 'university');
  await page.fill('budget', 'unsure');
  await page.fill('location', 'punjab');
  await page.fill('ambitions', ambitions);
  await next(page);
}

/* ---------- Stand-in backend, following Back_End/API.md ---------- */
export function fakeBackend() {
  const users = [];
  const state = { override: {}, delay: {} };
  const ok = (data, status = 200) => ({ status, body: { success: true, data, message: 'ok' } });
  const fail = (status, message) => ({ status, body: { success: false, message } });
  const tokenOf = (u) => 'token-' + u.id + '-' + u.version;
  const session = (u) => ok({ token: tokenOf(u), user: { id: u.id, fullName: u.fullName, email: u.email, role: 'STUDENT', createdAt: '2026-12-30T09:00:00.000Z' } });
  state.addUser = (fullName, email) => {
    const user = { id: 'user-' + (users.length + 1), fullName, email, version: 0, assessment: null, recommendation: null, messages: [] };
    users.push(user);
    return user;
  };
  state.report = (assessmentId, career) => ({
    id: 'rec-' + assessmentId, assessmentId, studentId: 's', profileAnalysis: { summary: 'Summary for ' + career }, strengths: ['Maths'], skillGaps: ['Networking'],
    careerRecommendations: [{ career, reason: 'It fits.', requiredSkills: ['Programming'] }], degreeOptions: [{ degree: 'BS Computer Science', reason: 'It fits.' }],
    roadmap: [{ duration: 'Month 1', goal: 'Start', tasks: ['Read'] }], model: 'stand-in', createdAt: '2026-12-30T10:00:00.000Z'
  });
  let count = 0;
  state.handle = async ({ route, body, auth }) => {
    if (state.delay[route]) await sleep(state.delay[route]);
    if (state.override[route]) return state.override[route];
    if (route === 'POST /auth/register') return session(state.addUser(body.fullName, body.email));
    if (route === 'POST /auth/login') {
      const found = users.find((u) => u.email === body.email);
      return found ? session(found) : fail(401, 'Incorrect email or password');
    }
    const user = users.find((u) => auth === 'Bearer ' + tokenOf(u));
    if (!user) return fail(401, 'Please log in to continue');
    switch (route) {
      case 'POST /auth/logout': user.version++; return ok(null);
      case 'PUT /students/profile': return ok(body);
      case 'POST /assessments':
        user.assessment = { id: 'assessment-' + ++count, studentId: user.id, answers: body.answers, submittedAt: '2026-12-30T10:00:00.000Z' };
        return ok(user.assessment, 201);
      case 'GET /assessments/latest': return ok(user.assessment);
      case 'POST /recommendations/generate':
        user.recommendation = state.report(user.assessment.id, 'Career ' + count);
        return ok(user.recommendation, 201);
      case 'GET /recommendations/latest': return ok(user.recommendation);
      case 'GET /ai/chat/history': return ok({ conversationId: user.messages.length ? 'c' : null, messages: user.messages });
      case 'POST /ai/chat':
        user.messages.push({ role: 'USER', message: body.message }, { role: 'ASSISTANT', message: 'Stand-in reply' });
        return ok({ conversationId: 'c', reply: 'Stand-in reply', userMessage: {}, assistantMessage: {} });
      default: return fail(404, 'Not found');
    }
  };
  state.fail = fail;
  state.ok = ok;
  return state;
}

export async function logIn(page, email, from = 'login.html?api=live') {
  if (from) await page.goto(from);
  await page.fill('email', email);
  await page.fill('password', 'password-1');
  await page.click('#login-form [type="submit"]');
}
export async function register(page, { name, email, password = 'password-1' }) {
  await page.click('#login-swap');
  await page.fill('fullName', name);
  await page.fill('email', email);
  await page.fill('password', password);
  await page.click('#login-form [type="submit"]');
}
