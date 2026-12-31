import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, test } from 'node:test';
import { db, JWT_SECRET, PASSWORD, startApi } from './helpers.mjs';

let api;
before(async () => (api = await startApi()));
after(() => api?.close());

const sign = (payload, secret = JWT_SECRET, alg = 'HS256') => {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = `${part({ alg, typ: 'JWT' })}.${part(payload)}`;
  return `${head}.${alg === 'none' ? '' : createHmac('sha256', secret).update(head).digest('base64url')}`;
};

test('health endpoint reports the API and database as up', async () => {
  const res = await api.call('GET', '/health');
  assert.deepEqual(res.json.data, { status: 'ok', database: 'up' });
  assert.equal(res.json.success, true);
});

test('register, then log in with a differently cased email', async () => {
  const email = api.newEmail();
  const reg = await api.call('POST', '/auth/register', { body: { fullName: ' Ayesha ', email, password: PASSWORD } });
  assert.equal(reg.status, 201);
  assert.equal(reg.json.data.user.fullName, 'Ayesha');
  assert.equal(reg.json.data.user.role, 'STUDENT');
  assert.ok(!reg.text.includes('passwordHash'));

  const stored = await db.user.findUnique({ where: { email } });
  assert.match(stored.passwordHash, /^\$2b\$10\$/);

  const login = await api.call('POST', '/auth/login', { body: { email: email.toUpperCase(), password: PASSWORD } });
  assert.equal(login.status, 200);
  assert.ok(!login.text.includes('passwordHash'));
  assert.equal((await api.call('GET', '/students/profile', { token: login.json.data.token })).status, 200);
});

test('duplicate email is refused, including simultaneous requests', async () => {
  const body = { fullName: 'Twice', email: api.newEmail(), password: PASSWORD };
  const both = await Promise.all([1, 2].map(() => api.call('POST', '/auth/register', { body })));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  const dup = both.find((r) => r.status === 409);
  assert.deepEqual(dup.json, { success: false, message: 'An account with this email already exists' });
});

test('invalid registration and malformed JSON are refused with useful messages', async () => {
  const bad = await api.call('POST', '/auth/register', { body: { fullName: ' ', email: 'nope', password: 'short' } });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.success, false);
  assert.match(bad.json.message, /email must be a valid email address/);
  assert.match(bad.json.message, /password/);
  const malformed = await api.call('POST', '/auth/login', { body: '{oops' });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.json.success, false);
});

test('wrong password and unknown email give the same answer', async () => {
  const { email } = await api.newStudent();
  const wrong = await api.call('POST', '/auth/login', { body: { email, password: 'wrong-password' } });
  const unknown = await api.call('POST', '/auth/login', { body: { email: 'nobody@example.com', password: PASSWORD } });
  assert.equal(wrong.status, 401);
  assert.deepEqual([wrong.status, wrong.json], [unknown.status, unknown.json]);
});

test('every private endpoint refuses missing and invalid tokens', async () => {
  const { id } = await api.newStudent();
  const now = Math.floor(Date.now() / 1000);
  const tokens = {
    missing: undefined,
    garbage: 'abc.def.ghi',
    'wrong secret': sign({ sub: id, exp: now + 60 }, 'x'.repeat(40)),
    expired: sign({ sub: id, iat: now - 100, exp: now - 50 }),
    unsigned: sign({ sub: id, exp: now + 60 }, '', 'none'),
    'deleted user': sign({ sub: '00000000-0000-4000-8000-000000000000', exp: now + 60 }),
  };
  const routes = [
    ['GET', '/students/profile'],
    ['PUT', '/students/profile'],
    ['POST', '/assessments'],
    ['GET', '/assessments/latest'],
    ['POST', '/recommendations/generate'],
    ['GET', '/recommendations/latest'],
    ['POST', '/ai/chat'],
    ['GET', '/ai/chat/history'],
    ['POST', '/auth/logout'],
  ];
  for (const [name, token] of Object.entries(tokens)) {
    for (const [method, path] of routes) {
      const res = await api.call(method, path, { token });
      assert.equal(res.status, 401, `${method} ${path} with ${name} token`);
      assert.equal(res.json.success, false);
    }
  }
  assert.equal((await api.call('GET', '/students/profile', { token: sign({ sub: id, exp: now + 60 }) })).status, 200);
});

const logIn = async (email) => (await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } })).json.data.token;
const profileStatus = async (token) => (await api.call('GET', '/students/profile', { token })).status;
const logOut = (token) => api.call('POST', '/auth/logout', { token });

test('logout ends every login of that student, and logging in again works', async () => {
  const { email, token, id } = await api.newStudent();
  const otherDevice = await logIn(email);
  await api.call('PUT', '/students/profile', { token, body: { budget: 'Low' } });

  const res = await logOut(token);
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { success: true, data: null, message: 'Logged out successfully' });

  for (const old of [token, otherDevice]) {
    for (const [method, path] of [['GET', '/students/profile'], ['PUT', '/students/profile'], ['POST', '/assessments'], ['GET', '/assessments/latest'],
      ['POST', '/recommendations/generate'], ['GET', '/recommendations/latest'], ['POST', '/ai/chat'], ['GET', '/ai/chat/history'], ['POST', '/auth/logout']]) {
      const refused = await api.call(method, path, { token: old });
      assert.equal(refused.status, 401, `${method} ${path}`);
      assert.match(refused.json.message, /Please log in again/);
    }
  }

  const fresh = await logIn(email);
  const profile = await api.call('GET', '/students/profile', { token: fresh });
  assert.equal(profile.json.data.budget, 'Low');
  assert.equal(profile.json.data.userId, id);
  assert.equal(await profileStatus(token), 401, 'the old token stays refused after a new login');
});

test('logging out one student leaves the others logged in', async () => {
  const [a, b] = [await api.newStudent(), await api.newStudent()];
  assert.equal((await logOut(a.token)).status, 200);
  assert.deepEqual([await profileStatus(a.token), await profileStatus(b.token)], [401, 200]);
  const versions = await db.user.findMany({ where: { id: { in: [a.id, b.id] } }, select: { id: true, tokenVersion: true } });
  assert.deepEqual(Object.fromEntries(versions.map((u) => [u.id, u.tokenVersion])), { [a.id]: 1, [b.id]: 0 });
});

test('simultaneous logouts count once', async () => {
  const { email, token, id } = await api.newStudent();
  const all = await Promise.all(Array.from({ length: 5 }, () => logOut(token)));
  assert.ok(all.every((r) => [200, 401].includes(r.status)));
  assert.equal((await db.user.findUnique({ where: { id } })).tokenVersion, 1);
  assert.equal(await profileStatus(await logIn(email)), 200);
});

test('tokens from before token versions work until the first logout, and a changed version is refused', async () => {
  const { id, token } = await api.newStudent();
  const exp = Math.floor(Date.now() / 1000) + 60;
  const older = sign({ sub: id, exp });
  assert.equal(await profileStatus(older), 200);
  assert.equal(await profileStatus(sign({ sub: id, ver: 1, exp })), 401);
  assert.equal(await profileStatus(sign({ sub: id, ver: 1, exp }, 'x'.repeat(40))), 401);
  await logOut(token);
  assert.equal(await profileStatus(older), 401);
});

test('the token version is never returned, and logout is not held back by the login limit', async () => {
  const email = api.newEmail();
  const reg = await api.call('POST', '/auth/register', { body: { fullName: 'Quiet', email, password: PASSWORD } });
  const login = await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  for (const res of [reg, login]) {
    assert.ok(!res.text.includes('tokenVersion'));
    assert.deepEqual(Object.keys(res.json.data.user).sort(), ['createdAt', 'email', 'fullName', 'id', 'role']);
  }
  const statuses = await Promise.all(Array.from({ length: 30 }, () => logOut('abc.def.ghi').then((r) => r.status)));
  assert.ok(statuses.every((s) => s === 401));
  assert.equal((await logOut(login.json.data.token)).status, 200);
});

test('CORS allows the local frontend only', async () => {
  const preflight = (origin) =>
    fetch(`${api.base}/students/profile`, {
      method: 'OPTIONS',
      headers: { origin, 'access-control-request-method': 'PUT', 'access-control-request-headers': 'authorization' },
    });
  for (const origin of ['http://localhost:5500', 'http://127.0.0.1:8080', 'null']) {
    const res = await preflight(origin);
    assert.equal(res.headers.get('access-control-allow-origin'), origin);
    assert.match(res.headers.get('access-control-allow-headers'), /authorization/i);
  }
  for (const origin of ['https://evil.example', 'http://localhost.evil.example']) {
    assert.equal((await preflight(origin)).headers.get('access-control-allow-origin'), null);
  }
});
