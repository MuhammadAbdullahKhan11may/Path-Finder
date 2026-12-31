import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { answers, db, recommendation, startApi, startFakeGemini } from './helpers.mjs';

let api;
let gemini;
before(async () => {
  gemini = await startFakeGemini();
  api = await startApi({ GEMINI_API_KEY: 'fake-key-123', GEMINI_MODEL: 'test-model', GOOGLE_GEMINI_BASE_URL: gemini.url });
});
after(async () => {
  await api?.close();
  gemini?.close();
});
beforeEach(() => {
  gemini.requests.length = 0;
  gemini.replies.length = 0;
});

const json = (value) => ({ text: JSON.stringify(value) });
async function assessedStudent() {
  const student = await api.newStudent();
  await api.call('PUT', '/students/profile', { token: student.token, body: { preferredLocation: 'Peshawar' } });
  await api.call('POST', '/assessments', { token: student.token, body: { answers } });
  return student;
}
const generate = (token) => api.call('POST', '/recommendations/generate', { token });

test('full journey: assessment, recommendation, follow-up chat, history', async () => {
  const { token, id, email } = await assessedStudent();
  gemini.replies.push(json({ ...recommendation, unexpected: 'dropped' }));
  const made = await generate(token);
  assert.equal(made.status, 201, made.text);
  for (const [key, value] of Object.entries(recommendation)) assert.deepEqual(made.json.data[key], value, key);
  assert.equal(made.json.data.studentId, id);
  assert.equal(made.json.data.model, 'test-model');
  assert.ok(!('unexpected' in made.json.data));
  assert.deepEqual((await api.call('GET', '/recommendations/latest', { token })).json.data, made.json.data);

  const [{ key, body }] = gemini.requests;
  assert.equal(key, 'fake-key-123');
  assert.equal(body.store, false);
  assert.equal(body.response_format.mime_type, 'application/json');
  const sent = JSON.stringify(body);
  assert.ok(sent.includes('robotics') && sent.includes('Peshawar'));
  assert.ok(!sent.includes(email) && !sent.includes('Test Student') && !sent.includes(id));

  gemini.replies.push({ text: 'Start with Python.' }, { text: 'Then build a robot.' });
  const one = await api.call('POST', '/ai/chat', { token, body: { message: 'Where do I start?' } });
  assert.equal(one.status, 200, one.text);
  assert.equal(one.json.data.reply, 'Start with Python.');
  const two = await api.call('POST', '/ai/chat', { token, body: { message: 'And after that?' } });
  assert.equal(two.json.data.conversationId, one.json.data.conversationId);

  const chat = gemini.requests[2].body;
  assert.match(chat.system_instruction, /Robotics Engineer/);
  assert.deepEqual(chat.input.map((s) => [s.type, s.content[0].text]), [
    ['user_input', 'Where do I start?'],
    ['model_output', 'Start with Python.'],
    ['user_input', 'And after that?'],
  ]);

  const history = (await api.call('GET', '/ai/chat/history', { token })).json.data;
  assert.deepEqual(history.messages.map((m) => [m.role, m.message]), [
    ['USER', 'Where do I start?'],
    ['ASSISTANT', 'Start with Python.'],
    ['USER', 'And after that?'],
    ['ASSISTANT', 'Then build a robot.'],
  ]);
  assert.ok(!api.log().includes('fake-key-123'));
});

test('generating without an assessment is refused before calling Gemini', async () => {
  const { token } = await api.newStudent();
  const res = await generate(token);
  assert.equal(res.status, 400);
  assert.match(res.json.message, /assessment/);
  assert.equal(gemini.requests.length, 0);
});

test('malformed AI output is retried once and never stored', async () => {
  const { token, id } = await assessedStudent();
  const { roadmap: _, ...noRoadmap } = recommendation;
  const bad = [
    { text: '{"cut off' },
    json(noRoadmap),
    json({ ...recommendation, careerRecommendations: ['Engineer'] }),
    json({ ...recommendation, profileAnalysis: [] }),
  ];
  for (const reply of bad) {
    gemini.requests.length = 0;
    gemini.replies.push(reply, reply);
    const res = await generate(token);
    assert.equal(res.status, 502, reply.text.slice(0, 60));
    assert.equal(res.json.success, false);
    assert.equal(gemini.requests.length, 2);
  }
  assert.equal(await db.recommendation.count({ where: { studentId: id } }), 0);

  gemini.replies.push({ text: 'not json' }, json(recommendation));
  assert.equal((await generate(token)).status, 201);
});

test('Gemini failures give clean errors and leave no chat messages', async () => {
  const { token } = await assessedStudent();
  for (const [status, expected] of [[429, 503], [503, 503], [500, 502], [403, 502]]) {
    gemini.replies.length = 0;
    gemini.replies.push(...Array(5).fill({ status }));
    const res = await api.call('POST', '/ai/chat', { token, body: { message: 'Hello' } });
    assert.equal(res.status, expected, `Gemini ${status}`);
    if (expected === 503) assert.match(res.json.message, /busy right now/);
    assert.ok(!res.text.includes('fake'));
  }
  assert.deepEqual((await api.call('GET', '/ai/chat/history', { token })).json.data.messages, []);
});

test('students cannot see or join each other\'s conversations and recommendations', async () => {
  const [a, b] = [await assessedStudent(), await api.newStudent()];
  gemini.replies.push(json(recommendation), { text: 'Secret answer' }, { text: 'Other answer' });
  await generate(a.token);
  const mine = await api.call('POST', '/ai/chat', { token: a.token, body: { message: 'Private question' } });
  const { conversationId } = mine.json.data;

  assert.equal((await api.call('GET', '/recommendations/latest', { token: b.token })).json.data, null);
  const peek = await api.call('GET', `/ai/chat/history?conversationId=${conversationId}`, { token: b.token });
  assert.deepEqual(peek.json.data.messages, []);
  await api.call('POST', '/ai/chat', { token: b.token, body: { message: 'Hi', conversationId } });
  const sentForB = JSON.stringify(gemini.requests.at(-1).body);
  assert.ok(!sentForB.includes('Private question') && !sentForB.includes('robotics'));
});

test('a new conversation id starts fresh, and bad chat input is refused', async () => {
  const { token } = await api.newStudent();
  gemini.replies.push({ text: 'A' }, { text: 'B' });
  await api.call('POST', '/ai/chat', { token, body: { message: 'First' } });
  const conversationId = randomUUID();
  await api.call('POST', '/ai/chat', { token, body: { message: 'Second', conversationId } });
  assert.equal(gemini.requests.at(-1).body.input.length, 1);
  for (const body of [{}, { message: '  ' }, { message: 'x'.repeat(2001) }, { message: 'Hi', conversationId: '1' }]) {
    assert.equal((await api.call('POST', '/ai/chat', { token, body })).status, 400);
  }
});

test('generation is rate limited per student', async () => {
  const [a, b] = [await api.newStudent(), await api.newStudent()];
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await generate(a.token)).status);
  assert.deepEqual(statuses, [400, 400, 400, 400, 400, 429]);
  assert.equal((await generate(b.token)).status, 400);
});
