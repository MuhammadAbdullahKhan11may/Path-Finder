/* Shared by every page: labels, escaping, icons, app shell, landing nav, login form. */

/* One list of options, used by the questionnaire and by every page that displays answers. */
PF.labels = {
  educationLevels: { matric: 'Matric / SSC', olevel: 'O Level', intermediate: 'Intermediate / HSSC', alevel: 'A Level', dae: 'Diploma (DAE)', undergraduate: 'Undergraduate' },
  streams: {
    'pre-medical': 'Pre-Medical', 'pre-engineering': 'Pre-Engineering', ics: 'ICS (Computer Science)', commerce: 'Commerce', humanities: 'Arts / Humanities',
    'science-biology': 'Science with Biology', 'science-computer': 'Science with Computer', dae: 'Technical / DAE', cambridge: 'Cambridge mixed subjects', other: 'Other'
  },
  interests: { technology: 'Technology', engineering: 'Engineering', medicine: 'Medicine', business: 'Business', arts: 'Arts and Design', social: 'Social Sciences', other: 'Other interests' },
  skills: { mathematics: 'Mathematics', programming: 'Programming', communication: 'Communication', creativity: 'Creativity', 'problem-solving': 'Problem-solving', leadership: 'Leadership' },
  skillLevels: { 1: 'New to it', 2: 'Basic', 3: 'Good', 4: 'Strong' },
  careerAreas: { technology: 'Technology', engineering: 'Engineering', healthcare: 'Healthcare', business: 'Business and Finance', creative: 'Creative and Design', law: 'Law', education: 'Education', social: 'Social Sciences' },
  studyPreferences: { university: 'University degree', diploma: 'Diploma or technical training', online: 'Online or part-time study', undecided: 'Not decided yet' },
  budgets: { 'under-100k': 'Under PKR 100,000', '100-300k': 'PKR 100,000 to 300,000', '300-600k': 'PKR 300,000 to 600,000', 'over-600k': 'Over PKR 600,000', unsure: 'Not sure yet' },
  locations: { punjab: 'Punjab', sindh: 'Sindh', kpk: 'Khyber Pakhtunkhwa', balochistan: 'Balochistan', islamabad: 'Islamabad', ajk: 'Azad Jammu and Kashmir', gb: 'Gilgit-Baltistan', abroad: 'Abroad', anywhere: 'Anywhere in Pakistan' },
  specificStreams: ['pre-medical', 'pre-engineering', 'ics', 'commerce', 'humanities', 'science-biology', 'science-computer', 'dae'],
  of(group, value) { return this[group][value] || value || 'Not provided'; }
};

/* Everything a student or the server supplies goes through esc() before innerHTML. */
PF.esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
PF.icon = (name) => '<i data-lucide="' + PF.esc(name) + '" aria-hidden="true"></i>';
PF.icons = () => { if (window.lucide) lucide.createIcons(); };
PF.render = (el, html) => { el.innerHTML = html; PF.icons(); };

/* ---------- Career identity: the same icon, colour and label on every page ----------
   The backend sends only a job title, so the icon is chosen from words in it. Order matters:
   the first match wins, and the next one is used if another career already has that icon. */
PF.careerIcons = [
  [/civil serv|diplomat|public (policy|admin)|government/, 'landmark'],
  [/instructional|curriculum/, 'book-open'],
  [/(product|project|program(me)?|operations|human resources?|hr) .*(manager|lead|coordinator|officer|director)/, 'users'],
  [/(software|solutions?|systems?|cloud|data|enterprise|network|edtech|it) architect/, 'layers'],
  [/cyber|security/, 'shield-check'],
  [/machine learning|artificial intelligence|robot|\bai\b/, 'bot'],
  [/\bdata\b|analytics|statistic|actuar/, 'chart-column'],
  [/\bgam(e|es|ing)\b/, 'gamepad-2'],
  [/\b(ux|ui)\b|user experience|designer|graphic|illustrat|animat|\bartist/, 'palette'],
  [/cloud|devops|network/, 'cloud'],
  [/software|developer|programmer|full.?stack|\bweb\b|\bapps?\b|computer/, 'code-xml'],
  [/physio|physical therap|nurs|public health/, 'heart-pulse'],
  [/veterinar/, 'paw-print'],
  [/pharmac/, 'pill'],
  [/psycholog|psychiatr|counsell?or|therapist/, 'brain'],
  [/dentist|dental/, 'smile'],
  [/doctor|physician|surgeon|medical officer/, 'stethoscope'],
  [/biomedical/, 'activity'],
  [/biotech|genetic|biolog/, 'dna'],
  [/chemi|laborator|\blab\b/, 'flask-conical'],
  [/agricultur|agronom|botan|food scien/, 'sprout'],
  [/environment|climate|sustainab/, 'leaf'],
  [/electric|electron|energy|power engineer/, 'zap'],
  [/civil|structural|construction/, 'building-2'],
  [/architect|urban plan/, 'ruler'],
  [/mechanic|mechatronic|automo|industrial/, 'cog'],
  [/aero|aviation|aircraft|pilot/, 'plane'],
  [/petroleum|\bgas\b/, 'fuel'],
  [/engineer|technician/, 'wrench'],
  [/account|audit|\btax/, 'calculator'],
  [/bank|financ|econom|invest/, 'landmark'],
  [/market|advertis|\bbrand|public relations/, 'megaphone'],
  [/entrepreneur|startup|founder/, 'rocket'],
  [/supply chain|logistic/, 'truck'],
  [/\bsales|retail|e-?commerce/, 'store'],
  [/lawyer|\blaw\b|legal|judge|advocate|barrister/, 'scale'],
  [/journalis|writer|author|editor|content/, 'pen-line'],
  [/film|photograph|video|media/, 'camera'],
  [/translat|interpret|linguist|language/, 'languages'],
  [/teacher|educat|lecturer|professor|tutor/, 'book-open'],
  [/social|community|\bngo\b/, 'heart-handshake'],
  [/research|scientist/, 'microscope'],
  [/chef|hotel|hospitality|tourism/, 'utensils'],
  [/sport|athlet|coach/, 'trophy'],
  [/manage|business|consultant|administrat/, 'briefcase'],
  [/\bit\b|technolog/, 'monitor']
];
PF.careerLooks = (rec) => {
  const used = [];
  return rec.careers.map((c, i) => {
    const words = String(c.title || '').toLowerCase();
    const options = rec.source === 'demo' ? [c.icon] : PF.careerIcons.filter(([pattern]) => pattern.test(words)).map(([, name]) => name);
    const icon = options.concat('compass', 'target', 'flag').find((name) => !used.includes(name)) || 'compass';
    used.push(icon);
    // Both the AI and demo mode list the best match first.
    return { icon, tone: 'tone-' + (i % 3 + 1), rank: ['Best fit', 'Also a strong option', 'Worth exploring'][Math.min(i, 2)] };
  });
};

PF.formatDate = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? 'Date not available' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};
PF.formatGrade = (a) => {
  if (!a.gradeValue) return 'Not provided';
  return a.gradeType === 'percentage' ? a.gradeValue + '%' : a.gradeType === 'cgpa' ? a.gradeValue + ' CGPA' : 'Grade ' + a.gradeValue;
};

PF.logout = async () => {
  if (PF.logout.running) return; // A second click must not cut off the request.
  PF.logout.running = true;
  // Starts first, because it needs the token. If it fails, this browser is still logged out.
  const ended = !PF.config.USE_MOCK && PF.session.token ? PF.api.logout().catch(() => {}) : null;
  PF.store.clearStudentData(); // Before the session, which says whose draft to clear.
  PF.session.token = null;
  PF.session.fullName = '';
  PF.session.userId = '';
  await ended;
  PF.logout.running = false; // The Back button can bring this page back.
  location.href = 'index.html';
};

PF.goToLogin = () => {
  const page = location.pathname.split('/').pop() || 'dashboard.html';
  location.href = 'login.html?next=' + encodeURIComponent(page);
};

/* Assessment + recommendation for the signed-in student. In demo mode a clearly
   labelled sample student stands in until an assessment is submitted. */
PF.loadStudent = async () => {
  const [assessment, recommendation] = await Promise.all([PF.api.getLatestAssessment(), PF.api.getLatestRecommendations()]);
  if (!assessment && PF.config.USE_MOCK) {
    return { assessment: PF.mock.sampleAssessment, recommendation: PF.mock.generate(PF.mock.sampleAssessment), isSample: true };
  }
  // If the last generation failed, the newest report still belongs to earlier answers.
  const isCurrent = assessment && recommendation
    && (recommendation.assessmentId === assessment.id || (PF.config.USE_MOCK && !recommendation.assessmentId));
  return { assessment, recommendation: isCurrent ? recommendation : null, isSample: false };
};

PF.sampleNotice = () => '<div class="notice notice-info">' + PF.icon('info')
  + '<p><strong>You are viewing a sample student.</strong> Take the assessment to see your own results.</p>'
  + '<a class="btn btn-primary btn-sm" href="assessment.html">Take assessment</a></div>';

/* Runs a page's loader and handles login redirects and failures in one place. */
PF.loadInto = async (el, loader) => {
  PF.render(el, '<div class="state"><div class="spinner"></div><p role="status">Loading your information</p></div>');
  try {
    await loader();
  } catch (error) {
    if (error.status === 401) return PF.goToLogin();
    if (!(error instanceof PF.ApiError)) console.error(error);
    PF.render(el, '<div class="state" role="alert">' + PF.icon('cloud-off') + '<h2>This page could not load</h2><p>'
      + PF.esc(error instanceof PF.ApiError ? error.message : 'Something went wrong while showing this page.')
      + '</p><button class="btn btn-primary" type="button" data-retry>Try again</button></div>');
    el.querySelector('[data-retry]').addEventListener('click', () => PF.loadInto(el, loader));
  }
};

/* ---------- Sidebar shared by dashboard, recommendations and assistant ---------- */
PF.initShell = () => {
  const sidebar = document.querySelector('[data-sidebar]');
  if (!sidebar) return;
  const active = document.body.dataset.page;
  const links = [
    ['dashboard', 'dashboard.html', 'layout-dashboard', 'Dashboard'],
    ['assessment', 'assessment.html', 'clipboard-list', 'Assessment'],
    ['recommendations', 'recommendations.html', 'compass', 'Recommendations'],
    ['assistant', 'assistant.html', 'message-circle', 'AI Assistant']
  ];
  sidebar.innerHTML = '<a class="brand" href="index.html"><svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M20 5.6A11 11 0 0 0 6 21M12 26.4A11 11 0 0 0 26 11"/><path fill="currentColor" d="M4 28L13.5 13.5L18.5 18.5z"/><path d="M28 4L18.5 18.5L13.5 13.5z"/></svg><span>Path <em>Finder</em></span></a>'
    + '<nav aria-label="Student">' + links.map(([id, href, icon, name]) =>
      '<a href="' + href + '"' + (id === active ? ' class="active" aria-current="page"' : '') + '>' + PF.icon(icon) + '<span>' + name + '</span></a>').join('') + '</nav>'
    + '<div class="sidebar-foot">' + (PF.config.USE_MOCK ? '<p class="demo-flag">' + PF.icon('flask-conical') + '<span>Demo mode. Data stays in this browser.</span></p>' : '')
    + '<button type="button" data-logout>' + PF.icon(PF.config.USE_MOCK ? 'rotate-ccw' : 'log-out') + '<span>' + (PF.config.USE_MOCK ? 'Clear demo data' : 'Log out') + '</span></button></div>';

  sidebar.querySelector('[data-logout]').addEventListener('click', () => {
    if (!PF.config.USE_MOCK || confirm('Clear your assessment, results and chat from this browser?')) PF.logout();
  });

  const toggle = document.querySelector('[data-sidebar-toggle]');
  const scrim = document.querySelector('[data-scrim]');
  const setOpen = (open) => {
    document.body.classList.toggle('sidebar-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) sidebar.querySelector('nav a').focus();
  };
  toggle.addEventListener('click', () => setOpen(!document.body.classList.contains('sidebar-open')));
  scrim.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('sidebar-open')) { setOpen(false); toggle.focus(); }
  });
};

/* ---------- Landing page menu ---------- */
PF.initSiteNav = () => {
  const toggle = document.querySelector('[data-nav-toggle]');
  if (!toggle) return;
  const nav = document.querySelector('[data-site-nav]');
  const setOpen = (open) => { nav.classList.toggle('open', open); toggle.setAttribute('aria-expanded', String(open)); };
  toggle.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
};

/* ---------- Login and registration ---------- */
PF.initLogin = () => {
  const form = document.getElementById('login-form');
  if (!form) return;
  const errorBox = document.getElementById('login-error');
  const submit = form.querySelector('[type="submit"]');
  const swap = document.getElementById('login-swap');
  let registering = false;

  const update = () => {
    document.getElementById('login-title').textContent = registering ? 'Create your account' : 'Log in';
    document.getElementById('name-field').hidden = !registering;
    form.fullName.required = registering;
    form.password.minLength = registering ? 8 : 0;
    form.password.autocomplete = registering ? 'new-password' : 'current-password';
    document.getElementById('password-hint').hidden = !registering;
    const noteHidden = !registering || PF.config.USE_MOCK; // Demo mode sends nothing.
    document.getElementById('ai-note').hidden = noteHidden;
    // It comes after the button, so a screen reader is told about it on the button.
    if (noteHidden) submit.removeAttribute('aria-describedby'); else submit.setAttribute('aria-describedby', 'ai-note');
    submit.textContent = registering ? 'Create account' : 'Log in';
    swap.textContent = registering ? 'I already have an account' : 'Create a new account';
    errorBox.hidden = true;
  };
  swap.addEventListener('click', () => { registering = !registering; update(); });
  document.getElementById('demo-note').hidden = !PF.config.USE_MOCK;
  update();
  submit.disabled = false; // Disabled in the HTML so nothing is sent before this script is ready.

  /* The API's own limits, checked here so the student gets a clear message. */
  const registrationProblem = ({ fullName, password }) => {
    if (fullName.length < 2) return 'Enter your full name, using at least 2 characters.';
    if (password.length > 72) return 'Your password is too long. Use 8 to 72 characters.';
    if (new TextEncoder().encode(password).length > 72) return 'Your password is too long. Emoji and non-English letters count as more than one character.';
    return '';
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const details = { fullName: form.fullName.value.trim(), email: form.email.value.trim(), password: form.password.value };
    const problem = registering ? registrationProblem(details) : '';
    errorBox.textContent = problem;
    errorBox.hidden = !problem;
    if (problem) return;
    submit.disabled = true;
    submit.textContent = registering ? 'Creating account' : 'Logging in';
    try {
      await (registering ? PF.api.register(details) : PF.api.login(details));
      // Only known pages are allowed, so ?next= cannot redirect off-site.
      const next = new URLSearchParams(location.search).get('next');
      const allowed = ['assessment.html', 'dashboard.html', 'recommendations.html', 'assistant.html'];
      location.href = allowed.includes(next) ? next : registering ? 'assessment.html' : 'dashboard.html';
    } catch (error) {
      update();
      errorBox.textContent = error.message;
      errorBox.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });
};

/* Servers such as `python -m http.server` let browsers reuse a saved page for hours. On this computer,
   any up-to-date page therefore refreshes the saved copies of the others. serve.py avoids the problem. */
PF.refreshSavedPages = () => {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) return;
  ['index', 'login', 'assessment', 'dashboard', 'recommendations', 'assistant']
    .forEach((name) => fetch(name + '.html', { cache: 'no-cache' }).catch(() => {}));
};

document.addEventListener('DOMContentLoaded', () => {
  PF.refreshSavedPages();
  PF.initShell();
  PF.initSiteNav();
  PF.initLogin();
  PF.icons();
});
