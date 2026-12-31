/*
 * Path Finder API service layer.
 * Pages only ever call PF.api.*; this file decides whether that means the real
 * backend or the mock in mock.js. The backend contract is Back_End/API.md.
 */
window.PF = window.PF || {};

PF.config = {
  BASE_URL: 'https://path-finder-backend-aakj.onrender.com/api',
  USE_MOCK: true, // Set to false once the backend is ready.
  TIMEOUT_MS: 15000,
  AI_TIMEOUT_MS: 200000, // The backend may need up to 180 seconds for a report.
  REPORT_MAX_MS: 185000, // After this long the backend has certainly stopped working on a report.
  REPORT_CHECK_MS: 10000, // How often to look for a report that may still be on its way.
  LOGOUT_TIMEOUT_MS: 3000 // Logging out must not keep the student waiting.
};

/* ==================== API REFERENCE (live mode) ====================
 * Checked against Back_End/API.md and the running backend on 30 and 31 December 2026.
 * Tested live: every call the pages make, including one real Gemini report and one
 * chat reply (gemini-3.6-flash). README.md has the details.
 *
 * Success: { success: true, data, message }. Only `data` reaches the pages.
 * Failure: { success: false, message }. `message` is shown to the student.
 * "Nothing saved yet": 200 with data null.
 * A success reply that is not readable JSON in this shape is treated as an error.
 * Every call except register and login sends "Authorization: Bearer <token>".
 * Timeout: 15 s, 200 s for generate and chat, or 3 s for logout.
 *
 * POST /auth/register                              PF.api.register
 *   Body  { fullName, email, password }            password 8 to 72 characters (72 bytes), not a common one
 *   Data  { token, user: { id, fullName, email, role, createdAt } }     (201)
 *   Uses  token, user.id (keeps each student's draft separate), user.fullName
 *
 * POST /auth/login                                 PF.api.login
 *   Body  { email, password }
 *   Data  same as register                                              (200)
 *
 * POST /auth/logout                                PF.api.logout (live mode only)
 *   Body  none. Ends the student's logins on every device.
 *   Data  null                                                          (200)
 *
 * GET /students/profile                            not called
 *   Data  profile or null. The pages read the latest assessment instead.
 *
 * PUT /students/profile                            PF.api.updateProfile
 *   Body  { educationLevel, academicStream, budget, preferredLocation, careerGoals: text,
 *           subjects (up to 50), interests, skills: list of text, skills look like "Programming: Basic"
 *           grades: { type: "percentage" | "grade" | "cgpa", value: "82" } }
 *   Data  the saved profile (ignored)                                   (200)
 *
 * POST /assessments                                PF.api.submitAssessment
 *   Body  { answers: {
 *             academicBackground: { educationLevel, stream, subjects: [text], gradeType, gradeValue },
 *             interests: { areas: [text], other: text },
 *             skills: { Mathematics: "Strong", Programming: "Basic", ... },
 *                       levels: "New to it" | "Basic" | "Good" | "Strong"
 *             careerGoals: { careerAreas: [text], studyPreference, budgetPerYear, location, ambitions } } }
 *   Data  { id, studentId, answers, submittedAt }                       (201)
 *   Uses  id, answers, submittedAt
 *
 * GET /assessments/latest                          PF.api.getLatestAssessment
 *   Data  same as POST /assessments, or null                            (200)
 *
 * POST /recommendations/generate                   PF.api.generateRecommendations
 *   Body  none. The backend uses the student's latest assessment.
 *   Data  { id, assessmentId, studentId, model, createdAt,
 *           profileAnalysis: { summary }, strengths: [text], skillGaps: [text],
 *           careerRecommendations: [{ career, reason, requiredSkills: [text] }],
 *           degreeOptions: [{ degree, reason }],
 *           roadmap: [{ duration, goal, tasks: [text] }] }              (201)
 *   Uses  everything except studentId and model. A report whose assessmentId is not
 *         the latest assessment's id is out of date and is not shown.
 *
 * GET /recommendations/latest                      PF.api.getLatestRecommendations
 *   Data  same as generate, or null                                     (200)
 *
 * POST /ai/chat                                    PF.api.sendChat
 *   Body  { message }                              up to 1000 characters here, 2000 in the backend
 *   Data  { conversationId, reply, userMessage, assistantMessage }      (200)
 *   Uses  reply
 *
 * GET /ai/chat/history                             PF.api.getChatHistory
 *   Data  { conversationId, messages: [{ id, conversationId, role: "USER" | "ASSISTANT",
 *           message, createdAt }] }, oldest first, latest conversation  (200)
 *   Uses  role, message, createdAt
 *
 * Errors: 401 on a protected call clears the token and opens login.html. 400, 409, 413,
 * 429, 5xx and network failures show the message; loading, submitting and chat offer a retry.
 *
 * Mock mode uses the same endpoint names with the pages' own data format (see mock.js).
 * Differences from the backend contract are listed in README.md.
 * =================================================================== */

/* ---------- Storage (localStorage can be blocked or corrupted) ---------- */
PF.createStore = (area) => ({
  get(key) {
    try { return JSON.parse(area().getItem('pf.' + key)); } catch (e) { return null; }
  },
  set(key, value) {
    try { area().setItem('pf.' + key, JSON.stringify(value)); return true; } catch (e) { return false; }
  },
  remove(key) {
    try { area().removeItem('pf.' + key); } catch (e) { /* storage unavailable */ }
  }
});
PF.store = PF.createStore(() => localStorage);
PF.tabStore = PF.createStore(() => sessionStorage); // Gone when the tab closes.
PF.store.clearStudentData = () => {
  PF.draft.remove();
  PF.draft.removeGuest();
  ['profile', 'assessment', 'recommendation', 'chat'].forEach(PF.store.remove);
};

/* On your own computer, add ?api=live or ?api=mock to any page URL to switch modes without
   editing code. On a real site a link must not be able to put a student in demo mode. */
(function applyModeOverride() {
  const isLocal = ['', 'localhost', '127.0.0.1', '[::1]'].includes(location.hostname); // '' is a page opened from disk
  if (!isLocal) return PF.store.remove('apiMode');
  const param = new URLSearchParams(location.search).get('api');
  if (param === 'live' || param === 'mock') PF.store.set('apiMode', param);
  const saved = PF.store.get('apiMode');
  if (saved) PF.config.USE_MOCK = saved === 'mock';
})();

/* ---------- Session: the token lives in sessionStorage, passwords nowhere ---------- */
PF.session = (function () {
  const read = (name) => { try { return sessionStorage.getItem('pf.' + name) || ''; } catch (e) { return ''; } };
  const write = (name, value) => {
    try {
      if (value) sessionStorage.setItem('pf.' + name, value);
      else sessionStorage.removeItem('pf.' + name);
    } catch (e) { /* storage unavailable */ }
  };
  return {
    get token() { return read('token'); },
    set token(value) { write('token', value); },
    get fullName() { return read('fullName'); },
    set fullName(value) { write('fullName', value); },
    get userId() { return read('userId'); },
    set userId(value) { write('userId', value); },
    get isLoggedIn() { return PF.config.USE_MOCK || Boolean(this.token); }
  };
})();

/* ---------- Unfinished assessment: one draft per student ----------
   Students may share a computer, so a draft is only ever shown to its own account.
   Before login the owner is unknown: that draft stays in this tab, and moves to an
   account only when the student submits it and is sent to log in. */
PF.draft = {
  owner() { return PF.config.USE_MOCK ? 'demo' : (PF.session.token && PF.session.userId) || 'guest'; },
  storeFor(owner) { return owner === 'guest' ? PF.tabStore : PF.store; },
  get(owner = PF.draft.owner()) { return PF.draft.storeFor(owner).get('draft.' + owner); },
  set(value, owner = PF.draft.owner()) { return PF.draft.storeFor(owner).set('draft.' + owner, value); },
  remove(owner = PF.draft.owner()) { PF.draft.storeFor(owner).remove('draft.' + owner); },
  removeGuest() { PF.draft.remove('guest'); PF.tabStore.remove('claimDraft'); },
  claimAtLogin() { PF.tabStore.set('claimDraft', true); },
  afterLogin() {
    if (PF.config.USE_MOCK) return;
    const draft = PF.tabStore.get('claimDraft') && PF.draft.get('guest');
    if (draft) PF.draft.set(draft);
    PF.draft.removeGuest();
  }
};
PF.store.remove('draft'); // Older versions kept one draft for everyone, so its owner is unknown.

PF.ApiError = class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // 0 means the server could not be reached
  }
};

PF.api = (function () {
  async function request(method, path, options) {
    const { body, auth = true, timeout = PF.config.TIMEOUT_MS } = options || {};
    if (PF.config.USE_MOCK) return PF.mock.handle(method, path, body);

    const headers = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (auth && PF.session.token) headers.Authorization = 'Bearer ' + PF.session.token;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    let response, payload;
    try {
      response = await fetch(PF.config.BASE_URL + path, {
        method, headers, body: body ? JSON.stringify(body) : undefined, signal: controller.signal
      });
      const text = await response.text();
      try { payload = text ? JSON.parse(text) : null; } catch (e) { payload = null; }
    } catch (e) {
      throw new PF.ApiError(e.name === 'AbortError'
        ? 'The server took too long to respond. Please try again.'
        : 'We could not reach the Path Finder server. Check your connection and try again.', 0);
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      if (response.status === 401 && auth) PF.session.token = null;
      const message = payload && (payload.message || (payload.error && payload.error.message) || payload.error);
      throw new PF.ApiError(typeof message === 'string' ? message : 'Something went wrong. Please try again.', response.status);
    }
    if (!payload || payload.success !== true || !('data' in payload)) throw unreadable();
    return payload.data;
  }

  const unreadable = () => new PF.ApiError('The server sent a reply we could not read. Please try again.', 500);

  /* "Nothing saved yet" is a normal state for a new student, not an error. */
  async function requestOrNull(path) {
    try { return await request('GET', path); } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }

  /* ---------- Mapping between the pages' format and Back_End/API.md ----------
     The mock already speaks the pages' format, so only live mode is converted.
     Answers are sent as readable words because the backend passes them to the AI. */
  const list = (v) => (Array.isArray(v) ? v : []);
  const label = (group, value) => (value ? PF.labels.of(group, value) : '');
  const key = (group, text) => Object.keys(PF.labels[group]).find((k) => PF.labels[group][k] === text) || text || '';

  // The student's name is left out on purpose: the backend keeps names away from the AI.
  function toAnswers(a) {
    const skills = {};
    Object.entries(a.skills).forEach(([k, n]) => { skills[label('skills', k)] = label('skillLevels', n); });
    return {
      academicBackground: {
        educationLevel: label('educationLevels', a.academic.educationLevel), stream: label('streams', a.academic.stream),
        subjects: a.academic.subjects, gradeType: a.academic.gradeType, gradeValue: a.academic.gradeValue
      },
      interests: { areas: a.interests.map((i) => label('interests', i)), other: a.otherInterest },
      skills,
      careerGoals: {
        careerAreas: a.goals.careerAreas.map((c) => label('careerAreas', c)), studyPreference: label('studyPreferences', a.goals.studyPreference),
        budgetPerYear: label('budgets', a.goals.budget), location: label('locations', a.goals.location), ambitions: a.goals.ambitions
      }
    };
  }

  function toProfile(a) {
    const answers = toAnswers(a);
    return {
      educationLevel: answers.academicBackground.educationLevel, academicStream: answers.academicBackground.stream,
      subjects: a.academic.subjects.map((s) => s.slice(0, 100)), grades: { type: a.academic.gradeType, value: a.academic.gradeValue },
      interests: a.interests.map((i) => (i === 'other' ? a.otherInterest.slice(0, 100) : label('interests', i))),
      skills: Object.entries(answers.skills).map(([name, level]) => name + ': ' + level),
      budget: answers.careerGoals.budgetPerYear, preferredLocation: answers.careerGoals.location,
      careerGoals: a.goals.ambitions || answers.careerGoals.careerAreas.join(', ')
    };
  }

  function fromAssessment(raw) {
    if (!raw || PF.config.USE_MOCK) return raw || null;
    if (!raw.id || !raw.answers) throw unreadable();
    const answers = raw.answers;
    const academic = answers.academicBackground || {};
    const interests = answers.interests || {};
    const goals = answers.careerGoals || {};
    const skills = {};
    Object.entries(answers.skills || {}).forEach(([name, level]) => { skills[key('skills', name)] = Number(key('skillLevels', level)) || 0; });
    return {
      id: raw.id, createdAt: raw.submittedAt,
      academic: {
        fullName: PF.session.fullName, educationLevel: key('educationLevels', academic.educationLevel), stream: key('streams', academic.stream),
        subjects: list(academic.subjects), gradeType: academic.gradeType || 'percentage', gradeValue: academic.gradeValue || ''
      },
      interests: list(interests.areas).map((i) => key('interests', i)),
      otherInterest: interests.other || '',
      skills,
      goals: {
        careerAreas: list(goals.careerAreas).map((c) => key('careerAreas', c)), studyPreference: key('studyPreferences', goals.studyPreference),
        budget: key('budgets', goals.budgetPerYear), location: key('locations', goals.location), ambitions: goals.ambitions || ''
      }
    };
  }

  /* The backend sends no match score, per-career degrees or skill levels, so those stay empty. */
  function fromRecommendation(raw) {
    if (!raw || PF.config.USE_MOCK) return raw || null;
    if (!raw.assessmentId || !list(raw.careerRecommendations).length) throw unreadable();
    const titled = (text) => ({ title: text, detail: '' });
    return {
      id: raw.id, assessmentId: raw.assessmentId, createdAt: raw.createdAt, source: 'ai',
      summary: (raw.profileAnalysis && raw.profileAnalysis.summary) || '',
      strengths: list(raw.strengths).map(titled),
      improvements: list(raw.skillGaps).map(titled),
      careers: list(raw.careerRecommendations).slice(0, 3).map((c) => ({
        title: c.career, icon: 'briefcase', match: null, summary: '', reasons: c.reason ? [c.reason] : [], degrees: [], caution: '',
        requiredSkills: list(c.requiredSkills).map((name) => ({ name, current: null, required: null }))
      })),
      degreeOptions: list(raw.degreeOptions).map((d) => ({ title: d.degree, detail: d.reason })),
      roadmap: list(raw.roadmap).map((s) => ({ period: s.duration, title: s.goal, items: list(s.tasks) })),
      nextSteps: []
    };
  }

  /* For calls that must return something: an empty success is a failure. */
  const required = (value) => { if (!value) throw unreadable(); return value; };

  const fromMessage = (m) => ({ role: String(m.role).toLowerCase() === 'user' ? 'user' : 'assistant', content: m.content || m.message || '', createdAt: m.createdAt || '' });

  async function authenticate(path, body) {
    const result = await request('POST', path, { body, auth: false });
    if (!result || !result.token) throw new PF.ApiError('The server did not return a login token.', 500);
    PF.session.token = result.token;
    PF.session.fullName = (result.user && result.user.fullName) || '';
    PF.session.userId = (result.user && result.user.id) || '';
    PF.draft.afterLogin();
  }

  return {
    register: ({ fullName, email, password }) => authenticate('/auth/register', { fullName, email, password }),
    login: ({ email, password }) => authenticate('/auth/login', { email, password }),
    logout: () => request('POST', '/auth/logout', { timeout: PF.config.LOGOUT_TIMEOUT_MS }),

    updateProfile: (assessment) => request('PUT', '/students/profile', { body: PF.config.USE_MOCK ? assessment.academic : toProfile(assessment) }),

    submitAssessment: async (assessment) => required(fromAssessment(
      await request('POST', '/assessments', { body: PF.config.USE_MOCK ? assessment : { answers: toAnswers(assessment) } }))),
    getLatestAssessment: async () => fromAssessment(await requestOrNull('/assessments/latest')),

    // Always uses the latest saved assessment, so there is no body.
    generateRecommendations: async () => required(fromRecommendation(
      await request('POST', '/recommendations/generate', { timeout: PF.config.AI_TIMEOUT_MS }))),
    getLatestRecommendations: async () => fromRecommendation(await requestOrNull('/recommendations/latest')),

    sendChat: async (message) => {
      const data = await request('POST', '/ai/chat', { body: { message }, timeout: PF.config.AI_TIMEOUT_MS });
      const content = data && (data.reply || data.content);
      if (!content) throw new PF.ApiError('The assistant returned an empty reply. Please try again.', 500);
      return { role: 'assistant', content };
    },
    getChatHistory: async () => {
      const data = await requestOrNull('/ai/chat/history');
      const messages = Array.isArray(data) ? data : data && data.messages;
      if (data && !Array.isArray(messages)) throw unreadable();
      return list(messages).map(fromMessage);
    }
  };
})();
