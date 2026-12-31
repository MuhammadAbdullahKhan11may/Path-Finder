import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { answers, db, startApi } from './helpers.mjs';

let api;
before(async () => (api = await startApi()));
after(() => api?.close());

test('profile is created, partly updated, cleared and private', async () => {
  const [a, b] = [await api.newStudent(), await api.newStudent()];
  const empty = await api.call('GET', '/students/profile', { token: a.token });
  assert.equal(empty.status, 200);
  assert.equal(empty.json.data, null);

  const body = {
    educationLevel: 'Intermediate',
    academicStream: 'Pre-Medical',
    subjects: ['Biology', 'Chemistry'],
    grades: { Matric: '88%' },
    interests: ['genetics'],
    skills: ['research'],
    budget: 150000,
    preferredLocation: 'Karachi',
    careerGoals: 'Work in biotech',
  };
  const created = await api.call('PUT', '/students/profile', { token: a.token, body: { ...body, userId: b.id } });
  assert.equal(created.status, 200);
  assert.equal(created.json.data.userId, a.id);
  const saved = (await api.call('GET', '/students/profile', { token: a.token })).json.data;
  for (const [key, value] of Object.entries({ ...body, budget: '150000' })) assert.deepEqual(saved[key], value, key);

  const updated = await api.call('PUT', '/students/profile', {
    token: a.token,
    body: { skills: null, grades: null, budget: null, preferredLocation: 'Lahore' },
  });
  const { skills, grades, budget, preferredLocation, subjects, id } = updated.json.data;
  assert.deepEqual([skills, grades, budget, preferredLocation, subjects], [[], null, null, 'Lahore', body.subjects]);
  assert.equal(id, saved.id);

  assert.equal((await api.call('GET', '/students/profile', { token: b.token })).json.data, null);
});

test('invalid profile fields are refused', async () => {
  const { token } = await api.newStudent();
  for (const body of [{ subjects: 'Physics' }, { skills: [1] }, { careerGoals: 'x'.repeat(2001) }, { educationLevel: {} }]) {
    const res = await api.call('PUT', '/students/profile', { token, body });
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 50));
    assert.ok(res.json.message.includes(Object.keys(body)[0]));
  }
});

test('assessments are stored, the latest one is returned, and they are private', async () => {
  const [a, b] = [await api.newStudent(), await api.newStudent()];
  assert.equal((await api.call('GET', '/assessments/latest', { token: a.token })).json.data, null);
  const first = await api.call('POST', '/assessments', { token: a.token, body: { answers } });
  assert.equal(first.status, 201);
  assert.equal(first.json.data.studentId, a.id);
  const newer = { ...answers, careerGoals: 'Changed my mind', extra: { q1: 5 } };
  await api.call('POST', '/assessments', { token: a.token, body: { answers: newer } });
  assert.deepEqual((await api.call('GET', '/assessments/latest', { token: a.token })).json.data.answers, newer);
  assert.equal((await api.call('GET', '/assessments/latest', { token: b.token })).json.data, null);
});

test('incomplete or oversized assessments are refused', async () => {
  const { token } = await api.newStudent();
  const { skills: _, ...withoutSkills } = answers;
  const missing = await api.call('POST', '/assessments', { token, body: { answers: withoutSkills } });
  assert.equal(missing.status, 400);
  assert.match(missing.json.message, /answers is missing: skills/);
  for (const body of [{}, { answers: 'text' }, { answers: [] }, { answers: null }, { answers: { ...answers, extra: 'x'.repeat(21_000) } }]) {
    assert.equal((await api.call('POST', '/assessments', { token, body })).status, 400);
  }
  assert.equal((await api.call('POST', '/assessments', { token, body: { answers: { a: 'x'.repeat(200_000) } } })).status, 413);
});

test('AI endpoints answer 503 when no Gemini key is configured', async () => {
  const { token } = await api.newStudent();
  await api.call('POST', '/assessments', { token, body: { answers } });
  assert.equal((await api.call('POST', '/recommendations/generate', { token })).status, 503);
  assert.equal((await api.call('POST', '/ai/chat', { token, body: { message: 'Hi' } })).status, 503);
});

test('database enforces relationships and cascades', async () => {
  const { id, token } = await api.newStudent();
  await api.call('PUT', '/students/profile', { token, body: { educationLevel: 'Matric' } });
  await api.call('POST', '/assessments', { token, body: { answers } });
  await assert.rejects(
    db.assessment.create({ data: { studentId: '00000000-0000-4000-8000-000000000000', answers } }),
    { code: 'P2003' },
  );
  await db.user.delete({ where: { id } });
  assert.equal(await db.studentProfile.count({ where: { userId: id } }), 0);
  assert.equal(await db.assessment.count({ where: { studentId: id } }), 0);
});
