/* Timeouts and retries, with the real SDK against a local stand-in. Needs no database and no key. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { Logger } from '@nestjs/common';
import { GeminiService } from '../dist/ai/gemini.service.js';

const HANG = 'hang';
const answer = { json: { id: '1', object: 'interaction', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Hello' }] }] } };
const failure = (status, headers = {}, details = []) => ({ status, headers, json: { error: { code: status, message: 'private detail', details } } });

let server;
let replies; // one per expected request; anything beyond them fails the test
let requests; // { at, closed }: closed is true once our side dropped the connection
const previousUrl = process.env.GOOGLE_GEMINI_BASE_URL;

before(async () => {
  Logger.overrideLogger(false);
  server = createServer((req, res) => {
    const seen = { at: Date.now(), closed: false };
    requests.push(seen);
    res.on('close', () => { seen.closed = !res.writableFinished; });
    req.resume();
    const reply = replies.shift() ?? failure(418);
    if (reply === HANG) return;
    if (reply.drop) return req.socket.destroy();
    res.writeHead(reply.status ?? 200, { 'content-type': 'application/json', ...reply.headers });
    if (reply.partial) return res.write('{"id":'); // headers arrive, the rest never does
    res.end(JSON.stringify(reply.json));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.GOOGLE_GEMINI_BASE_URL = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  if (previousUrl === undefined) delete process.env.GOOGLE_GEMINI_BASE_URL;
  else process.env.GOOGLE_GEMINI_BASE_URL = previousUrl;
  server.closeAllConnections();
  server.close();
});
beforeEach(() => { requests = []; });

/** Runs one request with short limits and reports what the student would get. */
async function ask(script, limits = {}) {
  replies = [...script];
  const service = new GeminiService({ get: (name) => ({ GEMINI_API_KEY: 'fake-key', GEMINI_MODEL: 'test-model' })[name] });
  Object.assign(service.limits, { attemptMs: 400, totalMs: 2000, retryDelayMs: 100, ...limits });
  const started = Date.now();
  const result = await service.generate({ systemInstruction: 's', input: 'hi', maxOutputTokens: 10 }).then(
    (text) => ({ text }),
    (e) => ({ status: e.getStatus?.(), message: e.message }),
  );
  return { ...result, ms: Date.now() - started };
}
const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));

test('the real limits are 45 s per attempt, 90 s in total and a 2 s wait', () => {
  const { limits } = new GeminiService({ get: () => undefined });
  assert.deepEqual(limits, { attemptMs: 45_000, totalMs: 90_000, retryDelayMs: 2_000 });
});

test('the model is gemini-3.6-flash unless GEMINI_MODEL says otherwise', () => {
  const model = (value) => new GeminiService({ get: (name) => (name === 'GEMINI_MODEL' ? value : undefined) }).model;
  assert.deepEqual([undefined, ' ', 'other-model'].map(model), ['gemini-3.6-flash', 'gemini-3.6-flash', 'other-model']);
});

test('a successful first attempt is the only one', async () => {
  assert.equal((await ask([answer])).text, 'Hello');
  await settle();
  assert.equal(requests.length, 1);
});

test('a timeout is followed by one successful retry, and the first connection is closed', async () => {
  const res = await ask([HANG, answer]);
  assert.equal(res.text, 'Hello');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].closed, true);
  const gap = requests[1].at - requests[0].at;
  assert.ok(gap >= 450 && gap < 1200, `gap ${gap}`); // 400 attempt + 100 wait
});

test('an answer that stalls halfway is timed out and retried', async () => {
  assert.equal((await ask([{ partial: true }, answer])).text, 'Hello');
  assert.equal(requests[0].closed, true);
});

for (const status of [429, 500, 503]) {
  test(`a ${status} is followed by a successful retry after the wait`, async () => {
    assert.equal((await ask([failure(status), answer])).text, 'Hello');
    assert.equal(requests.length, 2);
    assert.ok(requests[1].at - requests[0].at >= 95);
  });
}

test('a dropped connection is retried', async () => {
  assert.equal((await ask([{ drop: true }, answer])).text, 'Hello');
  assert.equal(requests.length, 2);
});

test('when both attempts fail there is no third, and the message suits the last failure', async () => {
  const cases = [
    [[failure(503), failure(503), answer], 503, /busy right now/],
    [[failure(429), failure(429), answer], 503, /busy right now/],
    [[failure(500), failure(500), answer], 502, /unavailable right now/],
    [[HANG, failure(503), answer], 503, /busy right now/],
    [[HANG, HANG, answer], 504, /took too long/],
  ];
  for (const [script, status, message] of cases) {
    requests = [];
    const res = await ask(script);
    assert.equal(res.status, status);
    assert.match(res.message, message);
    assert.doesNotMatch(res.message, /private detail/);
    await settle();
    assert.equal(requests.length, 2);
  }
});

test('the total limit cuts the second attempt short and nothing runs on afterwards', async () => {
  const res = await ask([HANG, HANG, answer], { attemptMs: 600, totalMs: 1000 });
  assert.equal(res.status, 504);
  assert.ok(res.ms >= 950 && res.ms < 1300, `took ${res.ms}`); // not 600 + 100 + 600
  await settle(700);
  assert.deepEqual(requests.map((r) => r.closed), [true, true]);
});

test('permanent errors are not retried', async () => {
  for (const status of [400, 401, 403, 404]) {
    requests = [];
    const res = await ask([failure(status), answer]);
    assert.equal(res.status, 502, `Gemini ${status}`);
    await settle(200);
    assert.equal(requests.length, 1, `Gemini ${status}`);
  }
});

test('an incomplete answer is not retried here', async () => {
  const res = await ask([{ json: { ...answer.json, status: 'incomplete' } }, answer]);
  assert.equal(res.status, 502);
  assert.equal(requests.length, 1);
});

test('a longer wait requested by Google is respected', async () => {
  const asked = [
    failure(503, { 'retry-after': '1' }),
    failure(429, {}, [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '1s' }]),
  ];
  for (const first of asked) {
    requests = [];
    assert.equal((await ask([first, answer])).text, 'Hello');
    assert.ok(requests[1].at - requests[0].at >= 990);
  }
  requests = [];
  const date = new Date(Date.now() + 2000).toUTCString(); // whole seconds, so 1 to 2 s away
  assert.equal((await ask([failure(503, { 'retry-after': date }), answer], { totalMs: 4000 })).text, 'Hello');
  assert.ok(requests[1].at - requests[0].at >= 900);
});

test('a requested wait that does not fit in the total limit fails at once', async () => {
  const res = await ask([failure(503, { 'retry-after': '60' }), answer]);
  assert.equal(res.status, 503);
  assert.match(res.message, /busy right now/);
  assert.ok(res.ms < 500, `took ${res.ms}`);
  assert.equal(requests.length, 1);
});
