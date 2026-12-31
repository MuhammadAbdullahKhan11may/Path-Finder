/* Limits, headers and input checks. Each server here has its own counters. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { trustProxySetting, validateEnv } from '../dist/common/env.js';
import { UserThrottlerGuard } from '../dist/common/user-throttler.guard.js';
import { answers, db, PASSWORD, startApi, startFakeGemini, testDatabaseUrl } from './helpers.mjs';

let api; // as on a developer's computer
let live; // as in production, behind one proxy
let gemini;
before(async () => {
  gemini = await startFakeGemini();
  [api, live] = await Promise.all([
    startApi({ GEMINI_API_KEY: 'fake-key', GOOGLE_GEMINI_BASE_URL: gemini.url }),
    startApi({ NODE_ENV: 'production', TRUST_PROXY: '1', CORS_ORIGINS: 'null,https://pathfinder.example' }),
  ]);
});
after(async () => {
  await api?.close();
  await live?.close();
  gemini?.close();
});

const tryLogin = (server, email, ip) =>
  server.call('POST', '/auth/login', { body: { email, password: 'wrong-password' }, headers: ip && { 'x-forwarded-for': ip } });
const statuses = async (count, send) => {
  const seen = [];
  for (let i = 0; i < count; i++) seen.push((await send(i)).status);
  return seen;
};

test('H3: one email is limited without locking out others at the same address', async () => {
  const [a, b] = [await api.newStudent(), await api.newStudent()];
  const seen = await statuses(22, (i) => tryLogin(api, i % 2 ? a.email : ` ${a.email.toUpperCase()}`));
  assert.deepEqual(seen, [...Array(20).fill(401), 429, 429]);
  assert.equal((await api.call('POST', '/auth/login', { body: { email: b.email, password: PASSWORD } })).status, 200);
});

test('H3: without a trusted proxy, a forged address does not avoid the limit', async () => {
  const email = `${randomUUID()}@example.com`;
  const seen = await statuses(21, (i) => tryLogin(api, email, `9.9.9.${i}`));
  assert.equal(seen.at(-1), 429);
});

test('H3: behind a trusted proxy, addresses are separate and the earlier, forgeable entries are ignored', async () => {
  const email = `${randomUUID()}@example.com`;
  const seen = await statuses(21, (i) => tryLogin(live, email, `9.9.9.${i}, 203.0.113.5`));
  assert.equal(seen.at(-1), 429);
  assert.equal((await tryLogin(live, email, '203.0.113.6')).status, 401);
});

test('H3: one address is limited overall, whatever emails it tries', async () => {
  const from = (ip) => (i) => tryLogin(live, `${i}-${randomUUID()}@example.com`, ip);
  const seen = await Promise.all(Array.from({ length: 101 }, (_, i) => from('198.51.100.7')(i)));
  assert.equal(seen.filter((r) => r.status === 401).length, 100);
  assert.equal(seen.filter((r) => r.status === 429).length, 1);
  assert.equal((await from('198.51.100.8')(0)).status, 401);
});

test('H3: TRUST_PROXY accepts a count or addresses and refuses unsafe values', () => {
  for (const off of [undefined, '', ' ', '0', 'false']) assert.equal(trustProxySetting(off), false);
  assert.equal(trustProxySetting('2'), 2);
  assert.deepEqual(trustProxySetting('10.0.0.0/8, ::1,loopback'), ['10.0.0.0/8', '::1', 'loopback']);
  for (const bad of ['true', '*', '10', '-1', '10.0.0.0/99', '0.0.0.0/0', 'proxy.example']) {
    assert.throws(() => trustProxySetting(bad), /TRUST_PROXY/, bad);
  }
  const env = { DATABASE_URL: 'x', JWT_SECRET: 'x'.repeat(32) };
  assert.throws(() => validateEnv({ ...env, TRUST_PROXY: 'true' }), /TRUST_PROXY/);
  assert.ok(validateEnv(env));
});

test('M1: null characters are refused everywhere, before Gemini is asked', async () => {
  const { token } = await api.newStudent();
  const bad = 'a\u0000b';
  const requests = [
    ['POST', '/auth/register', { fullName: bad, email: api.newEmail(), password: PASSWORD }],
    ['POST', '/auth/login', { email: 'a@example.com', password: bad }],
    ['PUT', '/students/profile', { careerGoals: bad }],
    ['PUT', '/students/profile', { grades: { [bad]: '1' } }],
    ['POST', '/assessments', { answers: { ...answers, extra: [{ deep: bad }] } }],
    ['POST', '/ai/chat', { message: bad }],
  ];
  for (const [method, path, body] of requests) {
    const res = await api.call(method, path, { token, body });
    assert.equal(res.status, 400, path);
    assert.match(res.json.message, /hidden character/);
  }
  assert.equal(gemini.requests.length, 0);
  const fine = 'اردو 😀 \n\t "quotes" \\u0000';
  assert.equal((await api.call('PUT', '/students/profile', { token, body: { careerGoals: fine } })).json.data.careerGoals, fine);
});

test('M2: health fails when the database is empty', async () => {
  const name = `pf_empty_${randomUUID().slice(0, 8)}`;
  await db.$executeRawUnsafe(`CREATE DATABASE ${name}`);
  let empty;
  try {
    const url = new URL(testDatabaseUrl());
    url.pathname = `/${name}`;
    empty = await startApi({ DATABASE_URL: url.href }, { expectHealth: 503 });
    const res = await empty.call('GET', '/health');
    assert.deepEqual([res.status, res.json], [503, { success: false, message: 'The database is not ready' }]);
  } finally {
    await empty?.stop();
    await db.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  }
});

test('M3: saving is limited per student', async () => {
  const [a, b] = [await api.newStudent(), await api.newStudent()];
  const submit = ({ token }) => api.call('POST', '/assessments', { token, body: { answers } });
  const save = ({ token }) => api.call('PUT', '/students/profile', { token, body: { budget: '1' } });
  assert.deepEqual(await statuses(11, () => submit(a)), [...Array(10).fill(201), 429]);
  assert.deepEqual(await statuses(21, () => save(a)), [...Array(20).fill(200), 429]);
  const other = await submit(b);
  assert.equal(other.status, 201);
  assert.equal(other.headers.get('x-ratelimit-limit-wide'), '100'); // the daily limit
  const message = (ttl) => UserThrottlerGuard.prototype.getErrorMessage(null, { ttl });
  assert.match(await message(60_000), /wait a minute/);
  assert.match(await message(86_400_000), /tomorrow/);
  assert.equal((await save(b)).status, 200);
  assert.equal((await api.call('GET', '/assessments/latest', { token: a.token })).status, 200);
});

test('M5: passwords must fit bcrypt and not be common', async () => {
  const register = (password) => api.call('POST', '/auth/register', { body: { fullName: 'Pass Word', email: api.newEmail(), password } });
  const faces = (n) => Array.from({ length: n }, (_, i) => String.fromCodePoint(0x1f600 + i)).join(''); // 4 bytes each
  assert.equal((await register(faces(18))).status, 201);
  assert.equal((await register('x7'.repeat(5) + 'k'.repeat(62))).status, 201);
  const long = await register(`${faces(18)}a`);
  assert.equal(long.status, 400);
  assert.match(long.json.message, /too long/);
  for (const weak of ['12345678', 'PASSWORD', 'P@ssw0rd', 'Pakistan123', 'aaaaaaaa', 'abcabcabc', 'qwertyuiop', '87654321']) {
    const res = await register(weak);
    assert.equal(res.status, 400, weak);
    assert.equal(res.json.message, 'This password is too easy to guess. Please choose a different one.');
  }
});

test('M5: an account made before these rules can still log in', async () => {
  const { email, id } = await api.newStudent();
  const { default: bcrypt } = await import('bcrypt');
  for (const old of ['12345678', '\u{1F600}'.repeat(20)]) {
    await db.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(old, 10) } });
    assert.equal((await api.call('POST', '/auth/login', { body: { email, password: old } })).status, 200);
  }
});

test('M10: security headers are sent, also with errors, and Express is not named', async () => {
  for (const path of ['/health', '/nope']) {
    const { headers } = await api.call('GET', path);
    assert.equal(headers.get('x-powered-by'), null);
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.match(headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(headers.get('strict-transport-security'), /max-age/);
  }
});

test('M11: tests refuse to run on the real database', () => {
  const real = 'postgresql://u:p@localhost:5432/path_finder?schema=public';
  assert.throws(() => testDatabaseUrl({ DATABASE_URL: real }), /Set TEST_DATABASE_URL/);
  for (const same of [real, 'postgresql://other:x@127.0.0.1/path_finder', 'postgresql://u@[::1]:5432/Path_Finder']) {
    assert.throws(() => testDatabaseUrl({ DATABASE_URL: real, TEST_DATABASE_URL: same }), /same database/, same);
  }
  const separate = 'postgresql://u:p@localhost:5432/path_finder_test';
  assert.equal(testDatabaseUrl({ DATABASE_URL: real, TEST_DATABASE_URL: separate }), separate);
});

test('L3: extreme nesting is refused, ordinary nesting is kept', async () => {
  const { token } = await api.newStudent();
  const nested = (n) => `{"answers":{"academicBackground":${'['.repeat(n)}1${']'.repeat(n)},"interests":"a","skills":"b","careerGoals":"c"}}`;
  const deep = await api.call('POST', '/assessments', { token, body: nested(40_000) });
  assert.equal(deep.status, 400);
  assert.match(deep.json.message, /nested too deeply/);
  assert.equal((await api.call('POST', '/assessments', { token, body: nested(10) })).status, 201);
});

test('L4: a required section must hold an answer', async () => {
  const { token } = await api.newStudent();
  for (const blank of [{}, [], '', '  ', null, [''], { a: null }]) {
    const res = await api.call('POST', '/assessments', { token, body: { answers: { ...answers, interests: blank } } });
    if (res.status === 429) assert.fail('limit reached');
    assert.equal(res.status, 400, JSON.stringify(blank));
    assert.match(res.json.message, /answers is missing: interests$/);
  }
});

test('L6: in production only the listed sites may call the API', async () => {
  const allowed = async (origin) => (await live.call('GET', '/health', { headers: { origin } })).headers.get('access-control-allow-origin');
  assert.equal(await allowed('https://pathfinder.example'), 'https://pathfinder.example');
  for (const origin of ['http://localhost:5500', 'http://127.0.0.1:3000', 'null', 'https://evil.example']) {
    assert.equal(await allowed(origin), null, origin);
  }
});
