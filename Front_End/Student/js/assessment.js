/* Four-step assessment: rendering, validation, local draft saving and submission. */
document.addEventListener('DOMContentLoaded', () => {
  const $ = (id) => document.getElementById(id);
  const form = $('assessment-form');
  const steps = Array.from(form.querySelectorAll('.step'));
  const STEP_NAMES = ['Academic background', 'Interests', 'Skills', 'Career goals'];
  const MAX_AREAS = 3;
  const MAX_SUBJECTS = 50; // The API's limit.
  const owner = PF.draft.owner(); // Fixed for this page, so an expired session cannot move the draft.

  const STREAMS_BY_LEVEL = {
    matric: ['science-biology', 'science-computer', 'humanities', 'other'],
    olevel: ['cambridge', 'other'],
    intermediate: ['pre-medical', 'pre-engineering', 'ics', 'commerce', 'humanities', 'other'],
    alevel: ['cambridge', 'other'],
    dae: ['dae'],
    undergraduate: ['pre-medical', 'pre-engineering', 'ics', 'commerce', 'humanities', 'dae', 'cambridge', 'other']
  };
  const SUBJECTS = ['Mathematics', 'Physics', 'Chemistry', 'Biology', 'Computer Science', 'English', 'Urdu', 'Economics', 'Accounting', 'Business Studies', 'Statistics', 'Psychology', 'Sociology', 'Fine Arts'];
  const LETTER_GRADES = ['A*', 'A+', 'A', 'B', 'C', 'D', 'E'];
  const INTEREST_ICONS = { technology: 'laptop', engineering: 'cog', medicine: 'stethoscope', business: 'briefcase', arts: 'palette', social: 'users', other: 'plus' };
  const SKILL_ICONS = { mathematics: 'sigma', programming: 'code-2', communication: 'message-square', creativity: 'lightbulb', 'problem-solving': 'puzzle', leadership: 'flag' };

  let step = 0;
  let profileSaved = false; // These three let a retry skip what already succeeded.
  let assessmentId = ''; // the saved assessment these answers belong to
  let generatingSince = 0; // set while the backend may be working on its report
  let answersSent = false; // the draft matches the saved assessment, so only the report is missing

  /* ---------- Build options ---------- */
  const options = (group, keys) => '<option value="">Select</option>'
    + (keys || Object.keys(PF.labels[group])).map((k) => '<option value="' + k + '">' + PF.esc(PF.labels.of(group, k)) + '</option>').join('');
  const chip = (name, value, text) => '<label class="chip"><input type="checkbox" name="' + name + '" value="' + PF.esc(value) + '"><span>' + PF.esc(text) + '</span></label>';

  $('educationLevel').innerHTML = options('educationLevels');
  $('studyPreference').innerHTML = options('studyPreferences');
  $('budget').innerHTML = options('budgets');
  $('location').innerHTML = options('locations');
  $('subjects').innerHTML = SUBJECTS.map((s) => chip('subjects', s, s)).join('');
  $('careerAreas').innerHTML = Object.entries(PF.labels.careerAreas).map(([k, v]) => chip('careerAreas', k, v)).join('');
  $('interests').innerHTML = Object.entries(PF.labels.interests).map(([k, v]) =>
    '<label class="choice"><input type="checkbox" name="interests" value="' + k + '"><span>' + PF.icon(INTEREST_ICONS[k]) + PF.esc(v) + '</span></label>').join('');
  $('skills').innerHTML = Object.entries(PF.labels.skills).map(([k, v]) =>
    '<fieldset class="skill-card" data-skill="' + k + '"><legend>' + PF.icon(SKILL_ICONS[k]) + PF.esc(v) + '</legend><div class="levels">'
    + Object.entries(PF.labels.skillLevels).map(([n, t]) => '<label><input type="radio" name="skill-' + k + '" value="' + n + '"><span>' + t + '</span></label>').join('')
    + '</div></fieldset>').join('');
  PF.icons();

  /* ---------- Read and write answers ---------- */
  const checked = (name) => Array.from(form.querySelectorAll('input[name="' + name + '"]:checked')).map((i) => i.value);
  const value = (id) => $(id).value.trim();

  function readForm() {
    const extra = value('otherSubjects').split(',').map((s) => s.trim()).filter(Boolean);
    const skills = {};
    Object.keys(PF.labels.skills).forEach((k) => {
      const level = checked('skill-' + k)[0];
      if (level) skills[k] = Number(level);
    });
    const interests = checked('interests');
    return {
      academic: {
        fullName: value('fullName').replace(/\s+/g, ' '), educationLevel: value('educationLevel'), stream: value('stream'),
        subjects: Array.from(new Set(checked('subjects').concat(extra))), gradeType: value('gradeType'),
        gradeValue: value('gradeType') === 'grade' ? value('gradeValue').toUpperCase() : value('gradeValue').replace('%', '').trim()
      },
      interests,
      otherInterest: interests.includes('other') ? value('otherInterest') : '',
      skills,
      goals: { careerAreas: checked('careerAreas'), studyPreference: value('studyPreference'), budget: value('budget'), location: value('location'), ambitions: value('ambitions') }
    };
  }

  function fillForm(a) {
    const setChecks = (name, values) => form.querySelectorAll('input[name="' + name + '"]').forEach((i) => { i.checked = values.includes(i.value); });
    $('fullName').value = a.academic.fullName || '';
    $('educationLevel').value = a.academic.educationLevel || '';
    updateStreams();
    $('stream').value = a.academic.stream || '';
    setChecks('subjects', a.academic.subjects || []);
    $('otherSubjects').value = (a.academic.subjects || []).filter((s) => !SUBJECTS.includes(s)).join(', ');
    $('gradeType').value = a.academic.gradeType || 'percentage';
    $('gradeValue').value = a.academic.gradeValue || '';
    setChecks('interests', a.interests || []);
    $('otherInterest').value = a.otherInterest || '';
    Object.entries(a.skills || {}).forEach(([k, n]) => {
      const input = form.querySelector('input[name="skill-' + k + '"][value="' + n + '"]');
      if (input) input.checked = true;
    });
    setChecks('careerAreas', a.goals.careerAreas || []);
    ['studyPreference', 'budget', 'location', 'ambitions'].forEach((k) => { $(k).value = a.goals[k] || ''; });
    updateDependents();
  }

  /* ---------- Fields that depend on other fields ---------- */
  function updateStreams() {
    const current = $('stream').value;
    const keys = STREAMS_BY_LEVEL[$('educationLevel').value];
    $('stream').innerHTML = keys ? options('streams', keys) : '<option value="">Choose your level first</option>';
    $('stream').disabled = !keys;
    if (keys && keys.length === 1) $('stream').value = keys[0];
    else if (keys && keys.includes(current)) $('stream').value = current;
  }
  function updateDependents() {
    $('other-interest').hidden = !checked('interests').includes('other');
    const areas = checked('careerAreas');
    form.querySelectorAll('input[name="careerAreas"]').forEach((i) => { i.disabled = areas.length >= MAX_AREAS && !i.checked; });
    const hints = { percentage: 'For example 78', grade: 'For example A', cgpa: 'For example 3.4' };
    $('gradeValue').placeholder = hints[$('gradeType').value];
    $('gradeValue').inputMode = $('gradeType').value === 'grade' ? 'text' : 'decimal';
  }

  /* ---------- Validation ---------- */
  function errorsFor(index, a) {
    const e = {};
    if (index === 0) {
      // An account name is read-only here, so it must never block the student.
      if (!$('fullName').readOnly && a.academic.fullName.length < 2) e.fullName = 'Enter your full name.';
      if (!a.academic.educationLevel) e.educationLevel = 'Select your education level.';
      if (!a.academic.stream) e.stream = 'Select your academic stream.';
      if (!a.academic.subjects.length) e.subjects = 'Choose at least one subject, or type it below.';
      if (a.academic.subjects.length > MAX_SUBJECTS) e.subjects = 'Choose up to ' + MAX_SUBJECTS + ' subjects, including any you typed. You have ' + a.academic.subjects.length + '.';
      const { gradeType, gradeValue } = a.academic;
      const number = /^\d+(\.\d+)?$/.test(gradeValue) ? Number(gradeValue) : NaN;
      if (gradeType === 'percentage' && !(number > 0 && number <= 100)) e.gradeValue = 'Enter a percentage between 1 and 100.';
      if (gradeType === 'cgpa' && !(number > 0 && number <= 4)) e.gradeValue = 'Enter a CGPA between 0.1 and 4.';
      if (gradeType === 'grade' && !LETTER_GRADES.includes(gradeValue)) e.gradeValue = 'Enter a grade from A* to E.';
    }
    if (index === 1) {
      if (!a.interests.length) e.interests = 'Choose at least one interest.';
      if (a.interests.includes('other') && !a.otherInterest) e.otherInterest = 'Tell us what your other interests are.';
    }
    if (index === 2) {
      const missing = Object.keys(PF.labels.skills).filter((k) => !a.skills[k]);
      if (missing.length) e.skills = 'Rate every skill to continue. Still to rate: ' + missing.map((k) => PF.labels.skills[k]).join(', ') + '.';
    }
    if (index === 3) {
      if (!a.goals.careerAreas.length) e.careerAreas = 'Choose at least one career area.';
      if (!a.goals.studyPreference) e.studyPreference = 'Select how you would like to study.';
      if (!a.goals.budget) e.budget = 'Select a budget, or "Not sure yet".';
      if (!a.goals.location) e.location = 'Select a location.';
    }
    return e;
  }

  function setError(field, message) {
    const wrap = form.querySelector('[data-field="' + field + '"]');
    const box = $(field + '-error');
    if (!wrap || !box) return;
    wrap.classList.toggle('invalid', Boolean(message));
    box.textContent = message || '';
    const input = $(field);
    if (input && /INPUT|SELECT|TEXTAREA/.test(input.tagName)) {
      input.setAttribute('aria-invalid', String(Boolean(message)));
      if (message) input.setAttribute('aria-describedby', box.id); else input.removeAttribute('aria-describedby');
    }
  }

  function validate(index) {
    const errors = errorsFor(index, readForm());
    steps[index].querySelectorAll('[data-field]').forEach((el) => setError(el.dataset.field, errors[el.dataset.field]));
    const first = Object.keys(errors)[0];
    if (!first) return true;
    const wrap = steps[index].querySelector('[data-field="' + first + '"]');
    const unrated = first === 'skills' && Array.from(wrap.querySelectorAll('.skill-card')).find((c) => !c.querySelector(':checked'));
    (unrated || wrap).querySelector('input:not(:disabled), select, textarea').focus();
    return false;
  }

  /* ---------- Navigation and draft ---------- */
  function saveDraft() {
    const ok = PF.draft.set({ step, answers: readForm(), sent: answersSent, assessmentId, generatingSince, savedAt: new Date().toISOString() }, owner);
    $('save-status').textContent = ok ? 'Progress saved' : 'Progress cannot be saved in this browser';
  }

  function showStep(index, moveFocus) {
    step = index;
    steps.forEach((s, i) => { s.hidden = i !== index; });
    Array.from($('progress').children).forEach((li, i) => {
      li.className = i < index ? 'done' : i === index ? 'current' : '';
      if (i === index) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    $('step-count').textContent = 'Step ' + (index + 1) + ' of ' + steps.length + ': ' + STEP_NAMES[index];
    $('prev-btn').style.visibility = index ? 'visible' : 'hidden';
    $('next-btn').textContent = index === steps.length - 1 ? 'Submit assessment' : 'Next';
    if (moveFocus) {
      window.scrollTo(0, 0);
      steps[index].querySelector('h1').focus({ preventScroll: true });
    }
  }

  function showPanel(id) {
    form.hidden = id !== 'assessment-form';
    ['processing', 'submit-error', 'confirmation'].forEach((p) => { $(p).hidden = p !== id; });
    window.scrollTo(0, 0);
    const heading = id !== 'assessment-form' && $(id).querySelector('h1[tabindex]');
    if (heading) heading.focus({ preventScroll: true });
  }

  /* ---------- Waiting ---------- */
  const STOPS = ['Saving your profile', 'Saving your assessment', 'Creating your report'];
  const WAITING = [ // [seconds, message]
    [0, 'Reading your subjects, skills and interests.'],
    [15, 'Comparing your strengths with what different careers ask for.'],
    [45, 'Still working. The AI service is a little slow right now.'],
    [90, 'Taking longer than usual. This can take up to three minutes.']
  ];
  let stop = 0;
  let waitTimer;

  function drawStops(index, state) {
    stop = index;
    document.querySelectorAll('[data-stops]').forEach((list) => {
      list.innerHTML = STOPS.map((name, i) => {
        const now = i < index ? 'done' : i === index ? state : 'next';
        const words = { done: 'done', current: 'in progress', failed: 'not finished', next: 'not started' }[now];
        return '<li class="' + now + '"><span class="stop">' + ({ done: PF.icon('check'), failed: PF.icon('x') }[now] || i + 1) + '</span>' + name + '<span class="sr-only">, ' + words + '</span></li>';
      }).join('');
    });
    PF.icons();
  }

  const say = (text) => { if ($('processing-text').textContent !== text) $('processing-text').textContent = text; };

  /* The time is real; there is no percentage because the AI service does not report one. */
  function startWaiting(message) {
    const started = Date.now();
    const tick = () => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      $('processing-time').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
      say(message || (PF.config.USE_MOCK ? 'Matching your answers with careers.' : WAITING.filter(([from]) => seconds >= from).pop()[1]));
    };
    clearInterval(waitTimer);
    $('processing-clock').hidden = false;
    waitTimer = setInterval(tick, 1000);
    tick();
  }
  function stopWaiting() { clearInterval(waitTimer); $('processing-clock').hidden = true; }

  /* ---------- Submission ---------- */
  /* Looks for a finished report before another one is requested. If the connection broke while
     the backend was working, its report may still arrive, so this keeps looking until it cannot. */
  async function reportArrived() {
    for (;;) {
      const { assessment, recommendation } = await PF.loadStudent();
      if (!assessment || assessment.id !== assessmentId) { // Different answers were saved since, perhaps on another device.
        assessmentId = '';
        return false;
      }
      if (recommendation) return true;
      if (Date.now() >= generatingSince + PF.config.REPORT_MAX_MS) return false;
      await new Promise((resolve) => setTimeout(resolve, PF.config.REPORT_CHECK_MS));
    }
  }

  async function generate() {
    const started = generatingSince = Date.now();
    saveDraft(); // Remembered even if the page is closed now.
    try {
      await PF.api.generateRecommendations();
    } catch (error) {
      // An answer means the backend has stopped. So does a failure this quick: it was never reached.
      if (error.status !== 0 || Date.now() - started < 3000) generatingSince = 0;
      saveDraft();
      throw error;
    }
  }

  async function submit() {
    if (!PF.session.isLoggedIn) {
      saveDraft();
      if (owner === 'guest') PF.draft.claimAtLogin();
      return PF.goToLogin();
    }
    const answers = readForm();
    clearTimeout(saveTimer);
    saveDraft();
    drawStops(assessmentId ? 2 : profileSaved ? 1 : 0, 'current');
    say('');
    showPanel('processing');
    try {
      let ready = false;
      if (assessmentId) {
        startWaiting('Checking whether your report has already arrived.');
        ready = await reportArrived();
        stopWaiting();
      }
      if (!ready) {
        if (!profileSaved) {
          await PF.api.updateProfile(answers);
          profileSaved = true;
        }
        if (!assessmentId) {
          drawStops(1, 'current');
          assessmentId = (await PF.api.submitAssessment(answers)).id;
          answersSent = true;
          saveDraft();
        }
        drawStops(2, 'current');
        startWaiting();
        await generate();
      }
      PF.draft.remove(owner);
      $('save-status').textContent = '';
      $('confirmation-text').textContent = 'Thank you, ' + answers.academic.fullName.split(' ')[0] + '. Your recommendations are ready.';
      showPanel('confirmation');
    } catch (error) {
      if (error.status === 401) return PF.goToLogin();
      if (!(error instanceof PF.ApiError)) console.error(error);
      drawStops(stop, 'failed');
      $('submit-error-title').textContent = answersSent ? 'Your report is not ready yet' : 'We could not save your assessment';
      $('submit-error-text').textContent = error instanceof PF.ApiError ? error.message : 'Something went wrong. Please try again.';
      $('submit-error-saved').textContent = answersSent ? 'Your answers are saved. Only the report is missing.' : 'Your answers are still saved in this browser.';
      showPanel('submit-error');
    } finally {
      stopWaiting();
    }
  }

  /* ---------- Events ---------- */
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!validate(step)) return;
    if (step < steps.length - 1) { showStep(step + 1, true); saveDraft(); return; }
    // A restored draft may contain an earlier step that is no longer valid.
    const answers = readForm();
    const bad = steps.findIndex((s, i) => Object.keys(errorsFor(i, answers)).length);
    if (bad !== -1) { showStep(bad, true); validate(bad); return; }
    submit();
  });
  $('prev-btn').addEventListener('click', () => { showStep(step - 1, true); saveDraft(); });
  $('retry-btn').addEventListener('click', submit);
  $('edit-btn').addEventListener('click', () => { showPanel('assessment-form'); showStep(step, true); });

  let saveTimer;
  form.addEventListener('input', (e) => {
    profileSaved = answersSent = false;
    assessmentId = '';
    generatingSince = 0;
    if (e.target.id === 'educationLevel') updateStreams();
    updateDependents();
    const field = e.target.closest('[data-field]');
    if (field && field.classList.contains('invalid')) setError(field.dataset.field, errorsFor(step, readForm())[field.dataset.field]);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDraft, 300);
  });
  // Do not lose the last edit if the page closes before the timer fires.
  window.addEventListener('pagehide', () => { if (saveTimer && !form.hidden) saveDraft(); });
  // The Back button can revive this page after someone else has logged in.
  window.addEventListener('pageshow', (e) => { if (e.persisted && PF.draft.owner() !== owner) location.reload(); });

  /* ---------- Start: unfinished draft first, otherwise the last submission ---------- */
  /* A live account already has a name, and the API has no way to change it. */
  function useAccountName() {
    if (PF.config.USE_MOCK || !PF.session.isLoggedIn || !PF.session.fullName) return;
    $('fullName').value = PF.session.fullName;
    $('fullName').readOnly = true;
  }

  (async function start() {
    document.querySelector('[data-live-only]').hidden = PF.config.USE_MOCK;
    updateStreams();
    updateDependents();
    showStep(0);
    $('next-btn').disabled = false; // Disabled in the HTML until this script is ready.
    useAccountName();
    PF.tabStore.remove('claimDraft'); // Only a new submission may hand a draft to an account.
    const draft = PF.draft.get(owner);
    if (draft && draft.answers && draft.answers.academic && draft.answers.goals) {
      fillForm(draft.answers);
      answersSent = Boolean(draft.sent);
      if (answersSent && draft.assessmentId) {
        profileSaved = true;
        assessmentId = draft.assessmentId;
        generatingSince = Number(draft.generatingSince) || 0;
      }
      useAccountName();
      showStep(Math.min(Math.max(Number(draft.step) || 0, 0), steps.length - 1));
      $('save-status').textContent = 'Welcome back, progress restored';
      return;
    }
    if (!PF.session.isLoggedIn) return;
    try {
      const previous = await PF.api.getLatestAssessment();
      // Skip if the student has already started typing.
      if (previous && !PF.draft.get(owner) && !value('educationLevel')) {
        fillForm(previous);
        $('save-status').textContent = 'Your last answers are filled in';
      }
    } catch (e) { /* Prefilling is a convenience; a blank form still works. */ }
  })();
});
