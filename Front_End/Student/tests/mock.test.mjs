/* Demo mode: every page works without a backend. */
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { after, afterEach, before, describe, test } from 'node:test';
import { fillAcademics, finishAssessment, next, onStep, register, startBrowser } from './harness.mjs';

let browser, page;
before(async () => { browser = await startBrowser(); });
after(() => browser.close());
const open = async (file) => { page = await browser.newPage(); await page.goto(file); };
afterEach(async () => {
  const { apiCalls, errors } = page;
  await page.close();
  assert.deepEqual(apiCalls, [], 'demo mode must not call the backend');
  assert.deepEqual(errors, [], 'no script errors');
});

describe('demo mode', () => {
  test('is the default', async () => {
    await open('index.html');
    assert.equal(await page.run(() => PF.config.USE_MOCK), true);
  });

  test('M7: a link cannot switch modes on a real site, only on this computer', async () => {
    await open('index.html');
    const mode = () => page.run(() => [PF.config.USE_MOCK, localStorage.getItem('pf.apiMode')]);
    const real = 'student-site.example';
    await page.goto('index.html?api=live', real);
    assert.deepEqual(await mode(), [true, null]);
    await page.run(() => localStorage.setItem('pf.apiMode', '"live"')); // left over from an older version
    await page.goto('index.html', real);
    assert.deepEqual(await mode(), [true, null]);
    for (const host of ['127.0.0.1', 'localhost']) {
      await page.goto('index.html?api=live', host);
      await page.goto('index.html', host);
      assert.deepEqual(await mode(), [false, '"live"'], host);
    }
  });

  test('L2: footer and official links are at least 24 pixels tall', async () => {
    const small = () => page.run(() => [...document.querySelectorAll('.site-footer a, .official a')].filter((a) => a.getBoundingClientRect().height < 24).map((a) => a.innerText));
    await open('index.html');
    assert.deepEqual(await small(), []);
    await page.goto('assessment.html');
    await fillAcademics(page, { name: 'Sara Ahmed' });
    await finishAssessment(page);
    await page.sees('Your recommendations are ready');
    await page.goto('recommendations.html');
    await page.sees('Check with official sources');
    assert.deepEqual(await small(), []);
  });

  test('registration opens the assessment', async () => {
    await open('login.html');
    await page.sees('Demo mode');
    await page.click('#login-swap');
    assert.equal(await page.run(() => document.getElementById('ai-note').hidden), true, 'demo mode sends nothing to an AI');
    await page.click('#login-swap');
    await register(page, { name: 'Sara Ahmed', email: 'sara@example.com' });
    await page.on('assessment.html');
  });

  test('login opens the dashboard with the sample student', async () => {
    await open('login.html');
    await page.fill('email', 'sara@example.com');
    await page.fill('password', 'x');
    await page.click('#login-form [type="submit"]');
    await page.on('dashboard.html');
    await page.sees('You are viewing a sample student');
  });

  test('assessment, dashboard, recommendations and chat work together', async () => {
    await open('assessment.html');
    await fillAcademics(page, { name: 'Sara Ahmed' });
    await finishAssessment(page);
    await page.sees('Your recommendations are ready');
    assert.equal(await page.run(() => PF.draft.get()), null, 'the draft is cleared');
    assert.equal(await page.run(() => PF.store.get('recommendation').assessmentId === PF.store.get('assessment').id), true);

    await page.goto('dashboard.html');
    await page.sees('Welcome, Sara');
    await page.sees('Recommended careers');
    await page.sees('Assessment complete');

    await page.goto('recommendations.html');
    await page.sees('Career report for Sara Ahmed');
    await page.sees('Your learning roadmap');

    await page.goto('assistant.html');
    await page.sees('Hello! Ask me about');
    await page.fill('chat-input', 'Which skills should I learn first?');
    await page.click('#send-btn');
    await page.sees('the main skills are');
    await page.goto('assistant.html');
    await page.sees('the main skills are');
  });

  test('every page loads its styles and scripts with one shared version, so browsers never keep old ones', async () => {
    await open('index.html');
    const root = new URL('../', import.meta.url);
    const links = readdirSync(root).filter((f) => f.endsWith('.html')).flatMap((f) => readFileSync(new URL(f, root), 'utf8').match(/(?:css|js)\/[^"]+/g));
    assert.ok(links.length > 20);
    assert.equal(new Set(links.map((l) => l.split('?v=')[1] || 'missing: ' + l)).size, 1, links.join(' '));
  });

  test('the landing page makes its case on the first screen and links work', async () => {
    await open('index.html');
    for (const [width, height] of [[375, 667], [820, 1100], [1366, 768]]) {
      await page.resize(width, height);
      const bottom = await page.run(() => { scrollTo(0, 0); return document.querySelector('.hero .btn-primary').getBoundingClientRect().bottom; });
      assert.ok(bottom <= height, width + ' wide: the main button ends at ' + bottom);
    }
    for (const width of [320, 360, 600, 1024]) {
      await page.resize(width);
      assert.ok(await page.run(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scrolling at ' + width);
    }
    await page.resize(1366, 768);
    await page.sees('Know where your subjects can take you');
    await page.sees('Example, not a real student');
    assert.deepEqual(await page.run(() => [...document.querySelectorAll('a[href^="#"]')].filter((a) => !document.querySelector(a.hash)).map((a) => a.hash)), []);
    await page.click('.cta .btn');
    await page.on('assessment.html');
  });

  test('the report gives a concrete first step and folds long careers on phones only', async () => {
    await open('assessment.html');
    await fillAcademics(page, { name: 'Sara Ahmed' });
    await finishAssessment(page);
    await page.sees('Your recommendations are ready');
    await page.goto('recommendations.html');
    await page.sees('Your first step: Find out what a normal working day is like for this career:');
    const folded = () => page.run(() => [...document.querySelectorAll('.career-more')].map((d) => d.open));
    assert.deepEqual(await folded(), [true, true]);
    const degree = () => page.run(() => document.querySelector('#career-2 .career-more .bullets').checkVisibility());
    await page.resize(375, 740);
    await page.until('folded careers', () => [...document.querySelectorAll('.career-more')].every((d) => !d.open));
    await page.click('#career-2 .career-more summary');
    assert.equal(await degree(), true);
    await page.resize(1366, 768);
    await page.until('everything open', () => [...document.querySelectorAll('.career-more')].every((d) => d.open));
  });

  test('an unfinished draft is restored', async () => {
    await open('assessment.html');
    await fillAcademics(page, { name: 'Sara Ahmed', grade: '77' });
    await next(page); await onStep(page, 2);
    await page.goto('assessment.html');
    await page.sees('Welcome back, progress restored');
    await onStep(page, 2);
    assert.equal(await page.value('gradeValue'), '77');
  });

  test('a typed one-character name is still refused', async () => {
    await open('assessment.html');
    await fillAcademics(page, { name: 'A' });
    await next(page);
    await page.sees('Enter your full name.');
    await onStep(page, 1);
  });

  test('50 subjects are accepted and 51 are refused', async () => {
    await open('assessment.html');
    await fillAcademics(page, { name: 'Sara Ahmed' }); // Mathematics is the first subject.
    const extra = (n) => Array.from({ length: n }, (_, i) => String.fromCharCode(0x4e00 + i)).join(',');
    await page.fill('otherSubjects', extra(50));
    await next(page);
    await page.sees('Choose up to 50 subjects, including any you typed. You have 51.');
    await onStep(page, 1);
    await page.fill('otherSubjects', extra(49));
    await next(page);
    await onStep(page, 2);
  });
});
