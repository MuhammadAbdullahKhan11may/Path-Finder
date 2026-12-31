/* Live mode against a stand-in backend. Nothing here reaches the real one. */
import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { fakeBackend, fillAcademics, finishAssessment, logIn, next, onStep, register, startBrowser } from './harness.mjs';

let browser, page, api;
before(async () => { browser = await startBrowser(); });
after(() => browser.close());
beforeEach(async () => {
  api = fakeBackend();
  api.addUser('Ali Raza', 'ali@example.com');
  api.addUser('Bina Shah', 'bina@example.com');
  page = await browser.newPage((call) => api.handle(call));
});
afterEach(async () => {
  const { errors } = page;
  await page.close();
  assert.deepEqual(errors, [], 'no script errors');
});

const GENERATE = 'POST /recommendations/generate';
const logInAs = async (email) => { await logIn(page, email); await page.on('dashboard.html'); await page.sees('Welcome'); };
const logOut = async () => { await page.click('[data-logout]'); await page.on('index.html'); };
/** What closing the tab or an expired session leaves behind: no login, but the browser's storage. */
const loseSession = async () => { await page.goto('index.html'); await page.run(() => sessionStorage.clear()); };
const startDraft = async (grade) => {
  await page.goto('assessment.html');
  await fillAcademics(page, { grade });
  await next(page); await onStep(page, 2);
};
const submitAll = async () => { await page.goto('assessment.html'); await fillAcademics(page); await finishAssessment(page); };

describe('1. names', () => {
  test('registration refuses one character and sends nothing', async () => {
    await page.goto('login.html?api=live');
    await register(page, { name: ' A ', email: 'a@example.com' });
    await page.sees('Enter your full name, using at least 2 characters.');
    assert.deepEqual(page.apiCalls, []);
    await page.fill('fullName', 'Al');
    await page.click('#login-form [type="submit"]');
    await page.on('assessment.html');
  });

  test('an existing account with a one-character name can finish the assessment', async () => {
    api.addUser('A', 'short@example.com');
    await logInAs('short@example.com');
    await submitAll();
    await page.sees('Your recommendations are ready');
  });
});

describe('2. reports belong to the latest answers', () => {
  test('an old report is hidden when a new generation fails, and a retry shows the new one', async () => {
    await logInAs('ali@example.com');
    await submitAll();
    await page.sees('Your recommendations are ready');
    await page.goto('recommendations.html');
    await page.sees('Career 1');

    api.override[GENERATE] = api.fail(502, 'The AI service is unavailable right now.');
    await page.goto('assessment.html');
    await page.sees('Your last answers are filled in');
    await page.fill('gradeValue', '91');
    for (let step = 2; step <= 4; step++) { await next(page); await onStep(page, step); }
    await next(page);
    await page.sees('The AI service is unavailable right now.');

    for (const file of ['recommendations.html', 'dashboard.html']) {
      await page.goto(file);
      await page.sees('No recommendations yet');
      assert.doesNotMatch(await page.text(), /Career 1/);
    }
    await page.sees('91%');

    delete api.override[GENERATE];
    await page.goto('assessment.html');
    await onStep(page, 4);
    await next(page);
    await page.sees('Your recommendations are ready');
    await page.goto('recommendations.html');
    await page.sees('Career 2'); // The saved answers are not sent a second time.
  });
});

describe('3. drafts are private to each account', () => {
  test('a second student never sees the first one\'s draft, and the first gets it back', async () => {
    await logInAs('ali@example.com');
    await startDraft('61');
    await loseSession();

    await logInAs('bina@example.com');
    assert.match(await page.text(), /Assessment not started/i);
    await page.goto('assessment.html');
    await onStep(page, 1);
    assert.equal(await page.value('fullName'), 'Bina Shah');
    assert.equal(await page.value('gradeValue'), '');
    await fillAcademics(page, { grade: '93' });
    await next(page); await onStep(page, 2);
    await loseSession();

    await logInAs('ali@example.com');
    await page.goto('assessment.html');
    await page.sees('Welcome back, progress restored');
    assert.equal(await page.value('fullName'), 'Ali Raza');
    assert.equal(await page.value('gradeValue'), '61');
    await loseSession();

    await logInAs('bina@example.com');
    await page.goto('assessment.html');
    await page.sees('Welcome back, progress restored');
    assert.equal(await page.value('gradeValue'), '93');
  });

  test('logging out clears only that student\'s draft', async () => {
    await logInAs('ali@example.com');
    await startDraft('61');
    await loseSession();
    await logInAs('bina@example.com');
    await startDraft('93');
    await page.goto('dashboard.html');
    await page.sees('Assessment in progress');
    await logOut();
    const drafts = await page.run(() => Object.keys(localStorage).filter((k) => k.includes('draft')));
    assert.deepEqual(drafts, ['pf.draft.user-1']);
  });

  test('a session that expires mid-assessment keeps the draft with its owner', async () => {
    await logInAs('ali@example.com');
    await page.goto('assessment.html');
    await fillAcademics(page, { grade: '61' });
    await page.run(() => { PF.session.token = null; });
    await finishAssessment(page);
    await page.on('login.html');
    await logIn(page, 'bina@example.com', null);
    await page.on('assessment.html');
    await onStep(page, 1);
    assert.equal(await page.value('gradeValue'), '');
    await loseSession();
    await logInAs('ali@example.com');
    await page.goto('assessment.html');
    await onStep(page, 4);
    assert.equal(await page.value('gradeValue'), '61');
  });

  test('answers submitted before login follow the student into the account', async () => {
    await page.goto('assessment.html?api=live');
    await fillAcademics(page, { name: 'Typed Name', grade: '70' });
    await finishAssessment(page, 'Start a company');
    await page.on('login.html');
    await register(page, { name: 'Danish Iqbal', email: 'danish@example.com' });
    await page.on('assessment.html');
    await onStep(page, 4);
    assert.equal(await page.value('fullName'), 'Danish Iqbal');
    assert.equal(await page.value('ambitions'), 'Start a company');
    await next(page);
    await page.sees('Your recommendations are ready');
  });

  test('an abandoned draft from before login is not given to whoever logs in', async () => {
    await page.goto('assessment.html?api=live');
    await fillAcademics(page, { name: 'Someone Else', grade: '55' });
    await next(page); await onStep(page, 2);
    await page.goto('assessment.html');
    await page.sees('Welcome back, progress restored');
    await logInAs('bina@example.com');
    await page.goto('assessment.html');
    await onStep(page, 1);
    assert.equal(await page.value('gradeValue'), '');
  });

  test('the Back button does not reveal the previous student\'s answers', async () => {
    await logInAs('ali@example.com');
    await page.goto('assessment.html');
    await fillAcademics(page, { grade: '61' });
    await page.fill('otherSubjects', 'Astronomy');
    await page.goto('dashboard.html');
    await page.sees('Welcome');
    await logOut();
    await logInAs('bina@example.com');
    await page.run(() => { history.go(-4); }); // dashboard, login, index, dashboard, assessment
    await page.on('assessment.html');
    await page.until('the student\'s own name', () => document.getElementById('fullName').value === 'Bina Shah');
    assert.equal(await page.value('gradeValue'), '');
    assert.equal(await page.value('otherSubjects'), '');
  });

  test('a shared draft from an older version is removed, not shown', async () => {
    await page.goto('index.html?api=live');
    await page.run(() => localStorage.setItem('pf.draft', JSON.stringify({ step: 1, answers: { academic: { gradeValue: '44' }, goals: {} } })));
    await logInAs('ali@example.com');
    await page.goto('assessment.html');
    await onStep(page, 1);
    assert.equal(await page.value('gradeValue'), '');
    assert.equal(await page.run(() => localStorage.getItem('pf.draft')), null);
  });
});

describe('4. unreadable replies are errors', () => {
  const report = fakeBackend().report('assessment-1', 'X');
  const cases = {
    'HTML': '<html>Sign in to Wi-Fi</html>', 'an empty body': '', 'cut-off JSON': '{"success":true,"data":{"id"', 'JSON null': 'null', 'data: null': { success: true, data: null, message: '' },
    'no envelope': report, 'success: false': { success: false, data: report }, 'no careers': { success: true, data: { ...report, careerRecommendations: [] } }
  };
  test('generation never reports success for them, and a retry works', async () => {
    await logInAs('ali@example.com');
    api.override[GENERATE] = { status: 200, body: '' };
    await submitAll();
    for (const [name, body] of Object.entries(cases)) {
      api.override[GENERATE] = { status: 201, body };
      await page.until('the error panel', () => !document.getElementById('submit-error').hidden);
      const before = page.apiCalls.length;
      await page.click('#retry-btn');
      await page.until('the error panel for ' + name, () => !document.getElementById('submit-error').hidden);
      assert.match(await page.text(), /a reply we could not read/, name);
      assert.deepEqual(page.apiCalls.slice(before).map((c) => c.route), ['GET /assessments/latest', 'GET /recommendations/latest', GENERATE], 'a retry checks for a report, and skips what was already saved');
    }
    delete api.override[GENERATE];
    await page.click('#retry-btn');
    await page.sees('Your recommendations are ready');
  });

  test('pages show an error with a retry instead of "nothing yet"', async () => {
    await logInAs('ali@example.com');
    api.override['GET /assessments/latest'] = { status: 200, body: '<html></html>' };
    await page.goto('dashboard.html');
    await page.sees('This page could not load');
    delete api.override['GET /assessments/latest'];
    await page.click('[data-retry]');
    await page.sees('Assessment not started');
  });
});

describe('AI notice', () => {
  test('appears when registering, not when logging in, and fits a phone', async () => {
    const shown = () => page.run(() => document.getElementById('ai-note').checkVisibility());
    await page.resize(320);
    await page.goto('login.html?api=live');
    assert.equal(await shown(), false);
    await page.click('#login-swap');
    assert.equal(await shown(), true);
    for (const text of ['may be sent to it', 'Google Gemini', 'can be inaccurate', 'Do not enter sensitive personal information']) await page.sees(text);
    assert.ok(await page.run(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling');
    await page.click('#login-swap');
    assert.equal(await shown(), false);
  });

  test('leaves the Create account button on the first screen', async () => {
    for (const [width, height] of [[375, 667], [1366, 768]]) {
      await page.resize(width, height);
      await page.goto('login.html?api=live');
      await page.click('#login-swap');
      const { bottom, described } = await page.run(() => {
        const button = document.querySelector('#login-form [type="submit"]');
        return { bottom: button.getBoundingClientRect().bottom, described: button.getAttribute('aria-describedby') };
      });
      assert.ok(bottom <= height, width + ' wide: button ends at ' + bottom);
      assert.equal(described, 'ai-note');
    }
  });
});

describe('career identity', () => {
  const looks = (titles) => page.run((t) => PF.careerLooks({ source: 'ai', careers: t.map((title) => ({ title })) }), titles);

  test('icons fit the job title', async () => {
    await page.goto('index.html?api=live');
    const expected = {
      'Educational Software Developer': 'code-xml', 'EdTech Solutions Architect': 'layers', 'EdTech Product Manager': 'users', Architect: 'ruler', 'Civil Engineer': 'building-2',
      'Civil Servant': 'landmark', 'Medical Doctor': 'stethoscope', 'Doctor of Physical Therapy': 'heart-pulse', 'Data Analyst': 'chart-column', 'Cybersecurity Analyst': 'shield-check',
      'UI/UX Designer': 'palette', 'Chartered Accountant': 'calculator', Lawyer: 'scale', 'High School Teacher': 'book-open', 'Mechanical Engineer': 'cog', 'Business Manager': 'briefcase', Falconer: 'compass'
    };
    for (const [title, icon] of Object.entries(expected)) assert.equal((await looks([title]))[0].icon, icon, title);
    // A wrong name would leave an empty space on the page.
    assert.deepEqual(await page.run(() => PF.careerIcons.map(([, name]) => name).concat('compass', 'target', 'flag')
      .filter((name) => { document.body.innerHTML = PF.icon(name); PF.icons(); return !document.querySelector('svg.lucide'); })), []);
  });

  test('icons and colours never repeat within a report', async () => {
    await page.goto('index.html?api=live');
    for (const titles of [['Software Engineer', 'Software Developer', 'Web Developer'], ['X', 'Y', 'Z'], ['Business Manager', 'Business Consultant', 'Falconer']]) {
      const result = await looks(titles);
      for (const key of ['icon', 'tone', 'rank']) assert.equal(new Set(result.map((r) => r[key])).size, 3, titles + ' ' + key);
    }
  });
});

describe('report page', () => {
  const careers = ['Educational Software Developer', 'EdTech Solutions Architect', 'EdTech Product Manager'];
  const openReport = async (file = 'recommendations.html', change = {}) => {
    const user = api.addUser('Sana Malik', 'sana@example.com');
    await logInAs('sana@example.com');
    await submitAll();
    await page.sees('Your recommendations are ready');
    Object.assign(user.recommendation, {
      careerRecommendations: careers.map((career) => ({ career, reason: 'Reason for ' + career, requiredSkills: ['Programming', 'Communication'] })),
      profileAnalysis: { summary: 'You have a strong foundation and good problem-solving skills. '.repeat(5) },
      roadmap: [1, 2, 3, 4].map((n) => ({ duration: 'Month ' + n, goal: 'Goal ' + n, tasks: ['Read', 'Build', 'Ask'] }))
    }, change);
    await page.goto(file);
    await page.sees(file.startsWith('dashboard') ? 'Welcome' : 'Career report for');
  };
  const current = () => page.run(() => [...document.querySelectorAll('.report-nav [aria-current]')].map((a) => a.innerText).join());

  test('all careers are on the first screen, and the answers come last', async () => {
    await openReport();
    for (const [width, height] of [[1366, 768], [820, 1100], [375, 740]]) {
      await page.resize(width, height);
      const bottom = await page.run(() => { scrollTo(0, 0); return document.querySelector('.career-tiles').getBoundingClientRect().bottom; });
      assert.ok(bottom <= height, width + ' wide: careers end at ' + bottom);
    }
    assert.deepEqual(await page.run(() => [...document.querySelectorAll('.report h2')].map((h) => h.innerText)), ['Overall analysis', 'Top recommended careers', 'Your strengths', 'Areas to improve',
      'Suitable degree options', 'Your learning roadmap', 'Recommended next steps', 'Check with official sources', 'Your answers']);
    await page.click('.answers summary');
    await page.sees('Pre-Engineering');
    const text = await page.text();
    assert.equal(text.match(/AI-generated guidance/g).length, 1);
    assert.equal(text.match(/AI-generated suggestion/g).length, 2);
    for (const career of careers) assert.match(text, new RegExp('Reason for ' + career));
  });

  test('the section bar stays in view and follows the reader', async () => {
    await openReport();
    for (const [width, height, top] of [[1366, 768, 0], [375, 740, 64]]) {
      await page.resize(width, height);
      await page.run(() => { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, 0); });
      await page.until('Overview', () => document.querySelector('.report-nav [aria-current]').innerText === 'Overview');
      for (const name of ['Careers', 'Skills', 'Degrees', 'Roadmap', 'Next steps', 'Overview']) {
        await page.run((n) => [...document.querySelectorAll('.report-nav a')].find((a) => a.innerText === n).click(), name);
        await page.until(name + ' marked at ' + width, (n) => [...document.querySelectorAll('.report-nav [aria-current]')].map((a) => a.innerText).join() === n, name);
        const seen = await page.run(() => {
          const nav = document.querySelector('.report-nav'), link = nav.querySelector('[aria-current]').getBoundingClientRect(), target = document.querySelector(location.hash).getBoundingClientRect();
          const arrow = nav.querySelector('button');
          return { arrow: !arrow.hidden && link.right > arrow.getBoundingClientRect().left + 1, top: nav.getBoundingClientRect().top, bottom: nav.getBoundingClientRect().bottom, target: target.top, inView: link.left >= 0 && link.right <= innerWidth };
        });
        if (name !== 'Overview') assert.equal(Math.round(seen.top), top, name);
        assert.ok(seen.target >= seen.bottom - 1, name + ' is not hidden behind the bar');
        assert.ok(seen.inView && !seen.arrow, name + ' link is visible');
      }
    }
  });

  test('an arrow shows that the bar has more sections, on phones only', async () => {
    await openReport();
    const arrow = () => page.run(() => !document.querySelector('.report-nav button').hidden);
    await page.resize(1366);
    await page.until('no arrow', () => document.querySelector('.report-nav button').hidden);
    await page.resize(375);
    await page.until('an arrow', () => !document.querySelector('.report-nav button').hidden);
    await page.click('.report-nav button');
    await page.until('the bar to move', () => document.querySelector('.report-nav ul').scrollLeft > 50);
    await page.click('.report-nav button');
    await page.until('the end', () => document.querySelector('.report-nav button').hidden);
    assert.equal(await arrow(), false);
  });

  test('links from the dashboard open the right place, and careers look the same on both pages', async () => {
    const look = (selector) => page.run((s) => [...document.querySelectorAll(s)].map((e) => [e.querySelector('.career-icon svg').getAttribute('data-lucide'), getComputedStyle(e.querySelector('.career-icon svg')).color, e.querySelector('.career-rank').innerText.replace(/^\d\. /, '')].join()), selector);
    await openReport('dashboard.html');
    const cards = await look('.career-card');
    assert.equal(new Set(cards).size, 3);
    await page.run(() => document.querySelectorAll('.career-card')[2].click());
    await page.on('recommendations.html');
    await page.sees('Career report for');
    assert.deepEqual(await look('.career-tile'), cards);
    await page.until('the third career', () => { const top = document.getElementById('career-3').getBoundingClientRect().top; return top >= 0 && top < innerHeight; });
    assert.equal(await current(), 'Careers');
    await page.goto('dashboard.html');
    await page.sees('Open your learning roadmap');
    await page.click('.quick a[href$="#roadmap"]');
    await page.on('recommendations.html');
    await page.until('the roadmap', () => document.querySelector('.report-nav [aria-current]')?.innerText === 'Roadmap');
  });

  test('sections without content are left out of the bar', async () => {
    await openReport('recommendations.html', { degreeOptions: [], roadmap: [], careerRecommendations: [{ career: 'Pilot', reason: 'Fits', requiredSkills: [] }] });
    assert.deepEqual(await page.run(() => [...document.querySelectorAll('.report-nav a')].map((a) => a.innerText)), ['Overview', 'Careers', 'Skills', 'Next steps']);
    assert.doesNotMatch(await page.text(), /undefined|null|Your first step/);
  });
});

describe('waiting for a report', () => {
  const count = (route) => page.apiCalls.filter((c) => c.route === route).length;
  const stops = (panel) => page.run((p) => [...document.querySelectorAll('#' + p + ' .stops li')].map((li) => li.className), panel);
  const start = async (email = 'ali@example.com') => { await logInAs(email); await page.goto('assessment.html'); await fillAcademics(page); };
  const saveReport = () => page.run(() => PF.api.getLatestAssessment()).then((a) => { api.override['GET /recommendations/latest'] = api.ok(api.report(a.id, 'Arrived Career')); });

  test('shows real progress, the time so far and what to expect', async () => {
    await start();
    api.delay['PUT /students/profile'] = 400;
    api.delay[GENERATE] = 2600;
    await finishAssessment(page);
    await page.sees('Creating your career report');
    assert.deepEqual(await stops('processing'), ['current', 'next', 'next']);
    await page.until('the third stop', () => document.querySelectorAll('#processing .stops .done').length === 2);
    await page.sees('Reading your subjects, skills and interests.');
    await page.sees('Most reports take 30 to 90 seconds.');
    await page.until('the clock', () => document.getElementById('processing-time').textContent === '0:01');
    assert.doesNotMatch(await page.text(), /%/);
    await page.sees('Your recommendations are ready');
  });

  test('the message changes as the wait gets longer', async () => {
    await start();
    api.delay[GENERATE] = 6000;
    await page.run(() => { const now = Date.now.bind(Date); window.skip = 0; Date.now = () => now() + window.skip; });
    await finishAssessment(page);
    await page.sees('Reading your subjects');
    for (const [seconds, text] of [[16, 'Comparing your strengths'], [46, 'a little slow right now'], [91, 'This can take up to three minutes']]) {
      await page.run((s) => { window.skip = s * 1000; }, seconds);
      await page.sees(text);
    }
  });

  test('a failure shows which part is missing, and says so correctly for each part', async () => {
    await start();
    api.override['PUT /students/profile'] = api.fail(500, 'Broken');
    await finishAssessment(page);
    await page.sees('We could not save your assessment');
    await page.sees('Your answers are still saved in this browser.');
    assert.deepEqual(await stops('submit-error'), ['failed', 'next', 'next']);
    delete api.override['PUT /students/profile'];
    api.override[GENERATE] = api.fail(503, 'The AI service is busy right now. Please try again in a minute.');
    await page.click('#retry-btn');
    await page.sees('Your report is not ready yet');
    await page.sees('Only the report is missing.');
    assert.deepEqual(await stops('submit-error'), ['done', 'done', 'failed']);
    await page.click('#edit-btn');
    await onStep(page, 4);
  });

  test('a retry uses a report that already exists instead of asking again', async () => {
    await start();
    api.override[GENERATE] = api.fail(504, 'Too slow');
    await finishAssessment(page);
    await page.sees('Too slow');
    await saveReport();
    await page.click('#retry-btn');
    await page.sees('Your recommendations are ready');
    assert.deepEqual([count(GENERATE), count('POST /assessments')], [1, 1]);
  });

  test('a retry asks once more when there is no report, without saving the answers again', async () => {
    await start();
    api.override[GENERATE] = api.fail(503, 'Busy');
    await finishAssessment(page);
    await page.sees('Busy');
    delete api.override[GENERATE];
    await page.run(() => { const b = document.getElementById('retry-btn'); b.click(); });
    await page.sees('Your recommendations are ready');
    assert.deepEqual([count(GENERATE), count('POST /assessments')], [2, 1]);
  });

  test('if the check itself fails, nothing new is requested', async () => {
    await start();
    api.override[GENERATE] = api.fail(503, 'Busy');
    await finishAssessment(page);
    await page.sees('Busy');
    api.override['GET /recommendations/latest'] = api.fail(500, 'Could not check');
    await page.click('#retry-btn');
    await page.sees('Could not check');
    assert.equal(count(GENERATE), 1);
  });

  test('after closing the page mid-report, submitting again waits for that report', async () => {
    await start();
    api.delay[GENERATE] = 60000;
    await finishAssessment(page);
    await page.sees('Reading your subjects');
    await page.goto('dashboard.html');
    await page.sees('Answers saved, report not created yet');
    await page.goto('assessment.html');
    await onStep(page, 4);
    await page.run(() => { PF.config.REPORT_CHECK_MS = 100; });
    await next(page);
    await page.sees('Checking whether your report has already arrived.');
    const checked = count('GET /recommendations/latest');
    while (count('GET /recommendations/latest') < checked + 3) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(count(GENERATE), 1);
    await saveReport();
    await page.sees('Your recommendations are ready');
    assert.deepEqual([count(GENERATE), count('POST /assessments')], [1, 1]);
  });

  test('it stops waiting for a lost report once the backend must have finished', async () => {
    await start();
    api.delay[GENERATE] = 60000;
    await finishAssessment(page);
    await page.sees('Reading your subjects');
    await page.goto('assessment.html');
    await onStep(page, 4);
    api.delay[GENERATE] = 0;
    await page.run(() => { PF.config.REPORT_CHECK_MS = 100; PF.config.REPORT_MAX_MS = 0; });
    await next(page);
    await page.sees('Your recommendations are ready');
    assert.equal(count(GENERATE), 2);
  });

  test('changed answers always get a new assessment and report', async () => {
    await start();
    api.override[GENERATE] = api.fail(503, 'Busy');
    await finishAssessment(page);
    await page.sees('Busy');
    delete api.override[GENERATE];
    await page.click('#edit-btn');
    await page.fill('ambitions', 'Something new');
    await next(page);
    await page.sees('Your recommendations are ready');
    assert.deepEqual([count(GENERATE), count('POST /assessments')], [2, 2]);
  });
});

describe('5. password length', () => {
  test('the limit is stated and 73 characters are refused before sending', async () => {
    await page.goto('login.html?api=live');
    await register(page, { name: 'Sara Ahmed', email: 's@example.com', password: 'x'.repeat(73) });
    await page.sees('Your password is too long. Use 8 to 72 characters.');
    assert.equal(await page.run(() => document.getElementById('password-hint').innerText), 'Use 8 to 72 characters.');
    assert.deepEqual(page.apiCalls, []);
    await page.fill('password', 'x'.repeat(72));
    await page.click('#login-form [type="submit"]');
    await page.on('assessment.html');
  });
});

describe('audit fixes', () => {
  test('M5: a password over 72 bytes is refused before sending, and the backend\'s advice is shown', async () => {
    await page.goto('login.html?api=live');
    await register(page, { name: 'Sara Ahmed', email: 's@example.com', password: '\u{1F600}'.repeat(19) });
    await page.sees('Emoji and non-English letters count as more than one character.');
    assert.deepEqual(page.apiCalls, []);
    api.override['POST /auth/register'] = api.fail(400, 'This password is too easy to guess. Please choose a different one.');
    await page.fill('password', '12345678');
    await page.click('#login-form [type="submit"]');
    await page.sees('This password is too easy to guess.');
  });

  test('L5: after a failed report the dashboard says the answers are saved, until they are edited', async () => {
    await logInAs('ali@example.com');
    api.override[GENERATE] = api.fail(503, 'Busy');
    await submitAll();
    await page.sees('Busy');
    await page.goto('dashboard.html');
    await page.sees('Answers saved, report not created yet');
    assert.doesNotMatch(await page.text(), /unsent changes/);

    await page.goto('assessment.html');
    await onStep(page, 4);
    await page.click('#prev-btn'); // Looking around is not a change.
    await page.goto('dashboard.html');
    await page.sees('Answers saved, report not created yet');

    await page.goto('assessment.html');
    await onStep(page, 3);
    await page.click('.skill-card input[value="4"]');
    await page.goto('dashboard.html');
    await page.sees('Complete, with unsent changes');
  });

  test('L5: a report that arrived late counts as complete', async () => {
    await logInAs('ali@example.com');
    api.override[GENERATE] = api.fail(504, 'Slow');
    await submitAll();
    await page.sees('Slow');
    const ali = await page.run(() => PF.api.getLatestAssessment());
    api.override['GET /recommendations/latest'] = api.ok(api.report(ali.id, 'Late Career'));
    await page.goto('dashboard.html');
    await page.sees('Assessment complete');
    await page.sees('Late Career');
  });

  test('L1: a very long word does not stretch the dashboard or the report', async () => {
    const long = 'Supercalifragilistic'.repeat(8);
    const user = api.addUser(long.slice(0, 80), 'long@example.com');
    user.assessment = { id: 'a1', submittedAt: '2026-12-30T10:00:00.000Z', answers: { academicBackground: { subjects: [long], stream: long, gradeValue: long }, interests: { areas: [long], other: long }, skills: {}, careerGoals: { careerAreas: [long] } } };
    user.recommendation = Object.assign(api.report('a1', long), { strengths: [long], skillGaps: [long], degreeOptions: [{ degree: long, reason: long }], roadmap: [{ duration: long, goal: long, tasks: [long] }] });
    user.recommendation.careerRecommendations[0].requiredSkills = [long];
    await logInAs('long@example.com');
    for (const file of ['dashboard.html', 'recommendations.html']) {
      for (const width of [375, 768, 1366]) {
        await page.resize(width);
        await page.goto(file);
        await page.sees(long.slice(0, 20));
        assert.equal(await page.run(() => document.documentElement.scrollWidth - innerWidth <= 0), true, file + ' at ' + width);
        // The section bar scrolls sideways inside itself on a phone.
        const outside = await page.run(() => [...document.querySelectorAll('.page *')].filter((e) => !e.closest('.report-nav') && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName));
        assert.deepEqual(outside, [], file + ' at ' + width);
      }
    }
  });
});

describe('7. chat history', () => {
  const HISTORY = 'GET /ai/chat/history';
  test('shows a loading state, then the conversation, and chat works', async () => {
    await logInAs('ali@example.com');
    api.delay[HISTORY] = 700;
    await page.goto('assistant.html');
    await page.sees('Loading your conversation');
    assert.equal(await page.run(() => document.getElementById('send-btn').disabled), true);
    await page.sees('Hello! Ask me about');
    assert.doesNotMatch(await page.text(), /Loading your conversation/);
    await page.fill('chat-input', 'Hi there');
    await page.click('#send-btn');
    await page.sees('Stand-in reply');
    await page.goto('assistant.html');
    await page.sees('Stand-in reply');
  });

  test('a failure replaces the loading state and can be retried', async () => {
    await logInAs('ali@example.com');
    api.override[HISTORY] = api.fail(500, 'History failed');
    await page.goto('assistant.html');
    await page.sees('History failed');
    assert.doesNotMatch(await page.text(), /Loading your conversation/);
    delete api.override[HISTORY];
    await page.click('.msg-error button');
    await page.sees('Hello! Ask me about');
  });
});

describe('logging out', () => {
  const LOGOUT = 'POST /auth/logout';
  const loggedOutLocally = async () => assert.deepEqual(
    await page.run(() => [PF.session.token, PF.session.userId, PF.session.fullName, PF.draft.get('user-1')]), ['', '', '', null]);

  test('ends the session on the server, so a copied token stops working', async () => {
    await logInAs('ali@example.com');
    await startDraft('61');
    await page.goto('dashboard.html');
    await page.sees('Welcome');
    const copied = await page.run(() => PF.session.token);
    await logOut();
    await loggedOutLocally();
    const calls = page.apiCalls.filter((c) => c.route === LOGOUT);
    assert.deepEqual(calls.map((c) => c.auth), ['Bearer ' + copied]);

    await page.run((token) => { PF.session.token = token; }, copied);
    await page.goto('dashboard.html').catch(() => {}); // It moves on to login straight away.
    await page.on('login.html');
    await logIn(page, 'ali@example.com', null);
    await page.on('dashboard.html');
    await page.sees('Welcome');
  });

  test('a double click sends one request', async () => {
    await logInAs('ali@example.com');
    api.delay[LOGOUT] = 300;
    await page.run(() => { const b = document.querySelector('[data-logout]'); b.click(); b.click(); });
    await page.on('index.html');
    assert.equal(page.apiCalls.filter((c) => c.route === LOGOUT).length, 1);
  });

  test('works in this browser even if the server fails or does not answer', async () => {
    for (const problem of ['error', 'silence']) {
      await logInAs('ali@example.com');
      if (problem === 'error') api.override[LOGOUT] = api.fail(500, 'Broken');
      else { delete api.override[LOGOUT]; api.delay[LOGOUT] = 2000; await page.run(() => { PF.config.LOGOUT_TIMEOUT_MS = 300; }); }
      await logOut();
      await loggedOutLocally();
    }
  });
});

describe('existing behaviour in live mode', () => {
  test('a wrong login shows the backend message', async () => {
    await logIn(page, 'nobody@example.com');
    await page.sees('Incorrect email or password');
  });

  test('protected pages send a signed-out student to login', async () => {
    await page.goto('index.html?api=live');
    for (const file of ['dashboard.html', 'recommendations.html', 'assistant.html']) {
      await page.run((f) => { location.href = f; }, file);
      await page.on('login.html');
      assert.equal(await page.run(() => new URLSearchParams(location.search).get('next')), file);
    }
  });

  test('a slow generation times out with a retry', async () => {
    await logInAs('ali@example.com');
    api.delay[GENERATE] = 1500;
    await page.goto('assessment.html');
    assert.equal(await page.run(() => PF.config.AI_TIMEOUT_MS), 200000);
    await page.run(() => { PF.config.AI_TIMEOUT_MS = 200; });
    await fillAcademics(page);
    await finishAssessment(page);
    await page.sees('The server took too long to respond');
  });
});
