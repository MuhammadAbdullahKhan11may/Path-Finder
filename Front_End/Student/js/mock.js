/*
 * Mock backend, used only while PF.config.USE_MOCK is true.
 * Recommendations come from a small rule-based scorer, NOT from an AI model, and
 * the interface labels them that way. Nothing here states admission criteria,
 * merit, fees or scholarships.
 */
PF.mock = (function () {
  const MED = ['pre-medical', 'science-biology'];
  const ENG = ['pre-engineering', 'science-computer', 'dae'];
  const CS = ['pre-engineering', 'ics', 'science-computer', 'dae'];

  /* skills: level needed on the assessment's 1-4 scale. streams: usual routes in; empty = open to any. */
  const CAREERS = [
    { title: 'Software Engineer', icon: 'code-2', interests: ['technology'], areas: ['technology'], streams: CS,
      skills: { programming: 4, 'problem-solving': 4, mathematics: 3 },
      summary: 'Design and build the apps, websites and systems people use every day.',
      degrees: ['BS Software Engineering', 'BS Computer Science', 'BS Information Technology'],
      learn: ['Learn one language well, such as Python or JavaScript', 'Build a small app that solves a problem at your school'] },
    { title: 'Data Analyst', icon: 'bar-chart-3', interests: ['technology', 'business'], areas: ['technology', 'business'], streams: CS.concat('commerce'),
      skills: { mathematics: 4, programming: 3, communication: 3 },
      summary: 'Turn raw numbers into findings that help organisations decide what to do.',
      degrees: ['BS Data Science', 'BS Statistics', 'BS Computer Science'],
      learn: ['Get comfortable with spreadsheets, then basic Python', 'Analyse a public dataset and explain what you found'] },
    { title: 'Cybersecurity Analyst', icon: 'shield-check', interests: ['technology'], areas: ['technology'], streams: CS,
      skills: { 'problem-solving': 4, programming: 3, communication: 2 },
      summary: 'Protect systems and data by finding weaknesses before attackers do.',
      degrees: ['BS Cyber Security', 'BS Computer Science', 'BS Information Security'],
      learn: ['Learn networking and Linux basics', 'Practise on beginner capture-the-flag exercises'] },
    { title: 'Electrical Engineer', icon: 'zap', interests: ['engineering', 'technology'], areas: ['engineering'], streams: ENG,
      skills: { mathematics: 4, 'problem-solving': 4, programming: 2 },
      summary: 'Work on power, electronics and the control systems behind modern industry.',
      degrees: ['BE / BSc Electrical Engineering', 'BSc Electronics Engineering'],
      learn: ['Strengthen calculus and circuit fundamentals', 'Build a simple microcontroller project'] },
    { title: 'Civil Engineer', icon: 'building-2', interests: ['engineering'], areas: ['engineering'], streams: ENG,
      skills: { mathematics: 4, 'problem-solving': 3, leadership: 3 },
      summary: 'Plan and deliver roads, buildings, water systems and other infrastructure.',
      degrees: ['BE / BSc Civil Engineering', 'BSc Environmental Engineering'],
      learn: ['Strengthen mechanics and technical drawing', 'Try a free CAD tool on a small design'] },
    { title: 'Medical Doctor', icon: 'stethoscope', interests: ['medicine'], areas: ['healthcare'], streams: MED, strict: true,
      skills: { 'problem-solving': 4, communication: 4, leadership: 2 },
      summary: 'Diagnose and treat patients in hospitals, clinics and communities.',
      degrees: ['MBBS'],
      learn: ['Master biology and chemistry concepts, not only past papers', 'Talk to a medical student or doctor about daily work'] },
    { title: 'Pharmacist', icon: 'pill', interests: ['medicine'], areas: ['healthcare'], streams: MED, strict: true,
      skills: { 'problem-solving': 3, communication: 3, mathematics: 2 },
      summary: 'Make sure medicines are developed, checked and used safely.',
      degrees: ['Doctor of Pharmacy (Pharm-D)'],
      learn: ['Strengthen organic chemistry', 'Ask to observe a day at a local pharmacy'] },
    { title: 'Physiotherapist', icon: 'heart-pulse', interests: ['medicine'], areas: ['healthcare'], streams: MED, strict: true,
      skills: { communication: 4, 'problem-solving': 3, creativity: 2 },
      summary: 'Help people recover movement and strength after injury or illness.',
      degrees: ['Doctor of Physical Therapy (DPT)'],
      learn: ['Study human anatomy basics', 'Volunteer in a care or sports setting'] },
    { title: 'Accountant', icon: 'calculator', interests: ['business'], areas: ['business'], streams: ['commerce'],
      skills: { mathematics: 3, 'problem-solving': 3, communication: 2 },
      summary: 'Keep organisations financially accurate, compliant and well informed.',
      degrees: ['BS Accounting and Finance', 'BBA (Finance)', 'Professional accounting qualification'],
      learn: ['Learn bookkeeping basics and spreadsheets', 'Compare professional accounting bodies and their routes'] },
    { title: 'Business Manager', icon: 'briefcase', interests: ['business'], areas: ['business'], streams: [],
      skills: { leadership: 4, communication: 4, 'problem-solving': 3 },
      summary: 'Lead teams and projects, or build a business of your own.',
      degrees: ['BBA', 'BS Economics', 'BS Management Sciences'],
      learn: ['Run a small project or event from start to finish', 'Learn budgeting and basic marketing'] },
    { title: 'UX and Graphic Designer', icon: 'palette', interests: ['arts', 'technology'], areas: ['creative', 'technology'], streams: [],
      skills: { creativity: 4, communication: 3, 'problem-solving': 3 },
      summary: 'Shape how products, brands and apps look, feel and work.',
      degrees: ['Bachelor of Design (BDes)', 'BFA Graphic Design', 'BS Multimedia Arts'],
      learn: ['Learn layout, type and colour fundamentals', 'Redesign a familiar app screen for your portfolio'] },
    { title: 'Architect', icon: 'ruler', interests: ['arts', 'engineering'], areas: ['creative', 'engineering'], streams: ENG,
      skills: { creativity: 4, mathematics: 3, 'problem-solving': 3 },
      summary: 'Design buildings and spaces that are useful, safe and beautiful.',
      degrees: ['Bachelor of Architecture (B.Arch)'],
      learn: ['Practise sketching buildings by hand', 'Build a small portfolio of drawings and models'] },
    { title: 'Psychologist', icon: 'brain', interests: ['social'], areas: ['social', 'healthcare'], streams: [],
      skills: { communication: 4, 'problem-solving': 3, creativity: 2 },
      summary: 'Study behaviour and support people with their mental wellbeing.',
      degrees: ['BS Psychology', 'BS Applied Psychology'],
      learn: ['Read an introductory psychology text', 'Practise active listening through volunteering'] },
    { title: 'Lawyer', icon: 'scale', interests: ['social'], areas: ['law', 'social'], streams: [],
      skills: { communication: 4, 'problem-solving': 4, leadership: 3 },
      summary: 'Advise and represent people and organisations on legal matters.',
      degrees: ['LLB'],
      learn: ['Join debates or a moot society', 'Practise writing short, structured arguments'] },
    { title: 'Teacher and Education Specialist', icon: 'book-open', interests: ['social', 'arts'], areas: ['education', 'social'], streams: [],
      skills: { communication: 4, leadership: 3, creativity: 3 },
      summary: 'Help others learn, in classrooms or by designing better learning tools.',
      degrees: ['B.Ed', 'BS Education', 'BS in the subject you want to teach'],
      learn: ['Tutor a younger student each week', 'Create one short lesson and collect feedback'] }
  ];

  const SKILL_TIPS = {
    mathematics: 'Practise a small set of problems daily and review every mistake.',
    programming: 'Start with a free beginner course and write code several times a week.',
    communication: 'Present, debate or write something short each week and ask for feedback.',
    creativity: 'Keep an ideas notebook and finish one small creative project a month.',
    'problem-solving': 'Work through puzzles and past papers, explaining each step aloud.',
    leadership: 'Take responsibility for a class project, society or community activity.'
  };
  const STRENGTH_NOTES = {
    mathematics: 'Supports technical, financial and analytical paths.',
    programming: 'A practical head start for almost any technology path.',
    communication: 'Valuable in every career that works with people.',
    creativity: 'Useful wherever new ideas and design matter.',
    'problem-solving': 'A core ability for engineering, medicine, law and technology.',
    leadership: 'Helps you organise people and see projects through.'
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const label = (group, value) => PF.labels.of(group, value);
  const joinWords = (items) => (items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1]);

  /* Match = interests 35 + chosen career areas 25 + skills 25 + stream 15. */
  function score(career, a) {
    const sharedInterests = career.interests.filter((i) => a.interests.includes(i));
    const sharedAreas = career.areas.filter((x) => a.goals.careerAreas.includes(x));
    const needed = Object.entries(career.skills);
    const skillFit = needed.reduce((sum, [k, need]) => sum + Math.min(1, (a.skills[k] || 1) / need), 0) / needed.length;
    const streamFits = !career.streams.length || career.streams.includes(a.academic.stream);
    // Streams such as A Level or "other" do not tell us the subjects, so stay neutral.
    const streamUnknown = !PF.labels.specificStreams.includes(a.academic.stream);
    const streamPoints = streamFits ? 15 : streamUnknown ? 8 : career.strict ? -25 : 0;
    // The first listed interest and area are the career's main ones.
    const interestPoints = a.interests.includes(career.interests[0]) ? 35 : sharedInterests.length ? 20 : 0;
    const areaPoints = a.goals.careerAreas.includes(career.areas[0]) ? 25 : sharedAreas.length ? 15 : 0;
    return {
      career, sharedInterests, sharedAreas, streamFits, streamUnknown,
      match: Math.max(5, Math.min(99, Math.round(interestPoints + areaPoints + skillFit * 25 + streamPoints)))
    };
  }

  function buildCareer(s, a) {
    const { career } = s;
    const reasons = [];
    if (s.sharedInterests.length) reasons.push('You said you are interested in ' + joinWords(s.sharedInterests.map((i) => label('interests', i))) + '.');
    if (s.sharedAreas.length) reasons.push('It fits a career area you chose: ' + joinWords(s.sharedAreas.map((x) => label('careerAreas', x))) + '.');
    const met = Object.keys(career.skills).filter((k) => (a.skills[k] || 1) >= 3);
    if (met.length) reasons.push('You rated yourself well in ' + joinWords(met.map((k) => label('skills', k).toLowerCase())) + ', which this work relies on.');
    if (career.streams.length && s.streamFits) reasons.push('Your ' + label('streams', a.academic.stream) + ' background is a usual starting point.');
    if (!reasons.length) reasons.push('It is a broader option worth exploring alongside your main interests.');

    let caution = '';
    if (!s.streamFits) {
      caution = s.streamUnknown
        ? 'Eligibility can depend on your exact subjects. Confirm them with the university before you apply.'
        : 'Students usually enter this field from a different stream. Ask universities whether your subjects qualify, or whether a bridging route exists.';
    }
    return {
      title: career.title, icon: career.icon, match: s.match, summary: career.summary, reasons, degrees: career.degrees, caution,
      requiredSkills: Object.entries(career.skills).map(([k, required]) => ({ name: label('skills', k), current: a.skills[k] || 1, required }))
    };
  }

  function generate(a) {
    const top = CAREERS.map((c) => score(c, a)).sort((x, y) => y.match - x.match).slice(0, 3);
    const best = top[0].career;
    const rated = Object.keys(STRENGTH_NOTES).map((k) => ({ k, level: a.skills[k] || 1 }));
    // A skill below the top career's target belongs under improvements, never under both.
    const strong = rated.filter((s) => s.level >= 3 && s.level >= (best.skills[s.k] || 0)).sort((x, y) => y.level - x.level).slice(0, 3);
    // Biggest gap against the top career first, then any other low ratings.
    const gaps = rated
      .map((s) => Object.assign(s, { gap: (best.skills[s.k] || 0) - s.level }))
      .filter((s) => s.gap > 0 || s.level <= 2)
      .sort((x, y) => y.gap - x.gap).slice(0, 3);
    const firstGap = gaps.length ? label('skills', gaps[0].k).toLowerCase() : 'your strongest skill';

    return {
      id: 'demo-rec-' + Date.now(),
      createdAt: new Date().toISOString(),
      source: 'demo',
      summary: 'Your answers point most clearly towards ' + best.title + '. '
        + (strong.length
          ? 'You bring confidence in ' + joinWords(strong.map((s) => label('skills', s.k).toLowerCase())) + '. '
          : 'You are still building your core skills, which is normal at this stage. ')
        + (gaps.length ? 'The most useful thing to work on next is ' + firstGap + '.' : 'Your self-rated skills already cover what this path asks for, so focus on real projects.'),
      strengths: strong.length
        ? strong.map((s) => ({ title: label('skills', s.k), detail: STRENGTH_NOTES[s.k] }))
        : [{ title: 'Clear interests', detail: 'You know which areas interest you, which makes it easier to choose what to practise.' }],
      improvements: gaps.map((s) => ({ title: label('skills', s.k), detail: SKILL_TIPS[s.k] })),
      careers: top.map((s) => buildCareer(s, a)),
      roadmap: [
        { period: 'Month 1', title: 'Explore the path', items: ['Find out what a normal working day is like for this career: ' + best.title, 'Speak to one person working or studying in this field'] },
        { period: 'Months 2 to 3', title: 'Build the foundation', items: gaps.length ? gaps.slice(0, 2).map((s) => SKILL_TIPS[s.k]) : ['Go deeper in your strongest skill with an advanced course'] },
        { period: 'Months 4 to 6', title: 'Practise with real work', items: best.learn },
        { period: 'Before applications', title: 'Prepare to apply', items: ['Shortlist programmes that fit your budget and location', 'Confirm eligibility, deadlines and fees on each official university website'] }
      ],
      nextSteps: [
        'Compare the three careers in this report with a parent, teacher or counsellor.',
        'Check that your subjects are accepted for ' + best.degrees[0] + '.',
        'Set aside a fixed weekly time to work on ' + firstGap + '.',
        'Ask the assistant any question this report leaves open.'
      ]
    };
  }

  function chatReply(message) {
    const rec = PF.store.get('recommendation') || generate(sampleAssessment);
    const top = rec.careers[0];
    const gap = rec.improvements[0];
    const q = message.toLowerCase();
    if (/skill|learn/.test(q)) {
      return gap
        ? 'Start with ' + gap.title.toLowerCase() + '. ' + gap.detail + '\n\nFor ' + top.title + ', the main skills are:\n' + top.requiredSkills.map((s) => '- ' + s.name).join('\n')
        : 'Your ratings already cover the main skills for ' + top.title + '. Choose one real project and use it to go deeper.';
    }
    if (/degree|universit|study|program/.test(q)) {
      return 'For ' + top.title + ', these degrees are worth comparing:\n' + top.degrees.map((d) => '- ' + d).join('\n')
        + '\n\nI cannot confirm admission criteria or fees. Please check each university\'s official website.';
    }
    if (/why|recommend|reason|career/.test(q)) {
      return top.title + ' came out on top for these reasons:\n' + top.reasons.map((r) => '- ' + r).join('\n');
    }
    if (/improve|profile|grade|marks|academic/.test(q)) {
      return 'Three things help most:\n- Protect your core subjects with a weekly revision plan.\n- ' + (gap ? gap.detail : 'Go deeper in your strongest skill.')
        + '\n- Finish one project or activity you can describe in applications.';
    }
    if (/^\s*(hi|hello|hey|salam|assalam)/.test(q)) {
      return 'Hello! I can talk about your recommended careers, degrees, skills and next steps. What would you like to know?';
    }
    return 'In demo mode I can only answer from a few prepared topics: why a career was recommended, which skills to learn first, which degrees to compare, and how to improve your academic profile.';
  }

  /* Fictional student shown until a real assessment is submitted. */
  const sampleAssessment = {
    id: 'sample', createdAt: '2026-12-20T09:00:00.000Z',
    academic: { fullName: 'Ayesha Khan', educationLevel: 'intermediate', stream: 'pre-engineering', subjects: ['Mathematics', 'Physics', 'Chemistry', 'English'], gradeType: 'percentage', gradeValue: '82' },
    interests: ['technology', 'engineering'], otherInterest: '',
    skills: { mathematics: 4, programming: 2, communication: 2, creativity: 3, 'problem-solving': 3, leadership: 2 },
    goals: { careerAreas: ['technology', 'engineering'], studyPreference: 'university', budget: '100-300k', location: 'punjab', ambitions: 'Build technology that helps people in my city.' }
  };

  async function handle(method, path, body) {
    const route = method + ' ' + path;
    await wait(route === 'POST /recommendations/generate' ? 1800 : route === 'POST /ai/chat' ? 900 : 150);
    switch (route) {
      case 'POST /auth/register':
      case 'POST /auth/login':
        // Credentials are deliberately ignored and never stored.
        return { token: 'demo-token', user: { fullName: body.fullName || '', email: body.email } };
      case 'PUT /students/profile':
        PF.store.set('profile', body);
        return body;
      case 'POST /assessments': {
        const saved = Object.assign({}, body, { id: 'demo-' + Date.now(), createdAt: new Date().toISOString() });
        PF.store.set('assessment', saved);
        return saved;
      }
      case 'GET /assessments/latest':
        return PF.store.get('assessment');
      case 'POST /recommendations/generate': {
        const assessment = PF.store.get('assessment');
        if (!assessment) throw new PF.ApiError('Complete the assessment first.', 400);
        const rec = Object.assign(generate(assessment), { assessmentId: assessment.id });
        PF.store.set('recommendation', rec);
        return rec;
      }
      case 'GET /recommendations/latest':
        return PF.store.get('recommendation');
      case 'POST /ai/chat': {
        const now = new Date().toISOString();
        const reply = { role: 'assistant', content: chatReply(body.message), createdAt: now };
        PF.store.set('chat', (PF.store.get('chat') || []).concat({ role: 'user', content: body.message, createdAt: now }, reply).slice(-100));
        return reply;
      }
      case 'GET /ai/chat/history':
        return PF.store.get('chat') || [];
      default:
        throw new PF.ApiError('Not found: ' + route, 404);
    }
  }

  return { handle, generate, sampleAssessment };
})();
