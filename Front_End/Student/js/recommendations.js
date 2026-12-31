document.addEventListener('DOMContentLoaded', () => {
  const root = document.querySelector('[data-content]');
  const { esc, icon, labels } = PF;

  /* Regulators and official bodies only; no criteria are quoted because they change. */
  const OFFICIAL_SOURCES = [
    ['Higher Education Commission (HEC)', 'https://www.hec.gov.pk', 'Recognised universities and degree programmes'],
    ['Pakistan Engineering Council (PEC)', 'https://www.pec.org.pk', 'Accredited engineering programmes'],
    ['Pakistan Medical and Dental Council (PMDC)', 'https://pmdc.pk', 'Recognised medical and dental colleges']
  ];

  /* Fixed advice for reports that come without their own next steps. */
  const GENERAL_STEPS = [
    'Compare the careers in this report with a parent, teacher or counsellor.',
    'Check that your subjects are accepted for the degrees you like.',
    'Start the first task on your learning roadmap this week.',
    'Ask the assistant any question this report leaves open.'
  ];

  const bullets = (items) => '<ul class="bullets">' + items.map((i) => '<li>' + esc(i) + '</li>').join('') + '</ul>';
  const points = (items, iconName) => '<ul class="points">' + items.map((p) => '<li>' + icon(iconName) + '<div><strong>' + esc(p.title) + '</strong>'
    + (p.detail ? '<p>' + esc(p.detail) + '</p>' : '') + '</div></li>').join('') + '</ul>';

  function skillRow(s) {
    const known = s.current && s.required;
    return '<li><div><span>' + esc(s.name) + '</span>' + (known ? '<span class="muted">You: ' + esc(labels.skillLevels[s.current] || s.current)
      + ' <em class="' + (s.current >= s.required ? 'ok' : 'todo') + '">' + (s.current >= s.required ? 'On target' : 'Needs ' + esc(labels.skillLevels[s.required] || s.required)) + '</em></span>' : '') + '</div>'
      + (known ? '<div class="meter" aria-hidden="true"><span style="width:' + Math.min(100, s.current * 25) + '%"></span><b style="left:' + Math.min(100, s.required * 25) + '%"></b></div>' : '') + '</li>';
  }

  function careerCard(c, i, look) {
    const named = c.requiredSkills.every((s) => !s.current || !s.required);
    const detail = (c.requiredSkills.length ? '<div><h4>Required skills</h4><ul class="' + (named ? 'skill-tags' : 'skill-list') + '">' + (named ? c.requiredSkills.map((s) => '<li>' + esc(s.name) + '</li>') : c.requiredSkills.map(skillRow)).join('') + '</ul></div>' : '')
      + (c.degrees.length ? '<div><h4>Degree options to compare</h4>' + bullets(c.degrees) + '</div>' : '');
    // On a phone, the long parts of the second and third careers start folded.
    const folds = i > 0 && (!named || c.degrees.length);
    return '<article class="card career-detail ' + look.tone + '" id="career-' + (i + 1) + '"><header><span class="career-icon">' + icon(look.icon) + '</span><div><p class="career-rank">' + (i + 1) + '. ' + look.rank + '</p><h3>'
      + esc(c.title) + '</h3>' + (c.summary ? '<p>' + esc(c.summary) + '</p>' : '') + '</div>'
      + (c.match === null ? '' : '<p class="match-big"><strong>' + c.match + '%</strong><span>match</span></p>') + '</header>'
      + '<div class="career-cols">'
      + (c.reasons.length ? '<div><h4>Why it fits you</h4>' + (c.reasons.length === 1 ? '<p>' + esc(c.reasons[0]) + '</p>' : bullets(c.reasons)) + '</div>' : '')
      + (folds ? '<details class="career-more" open><summary>Skills and degrees ' + icon('chevron-down') + '</summary><div>' + detail + '</div></details>' : detail)
      + '</div>' + (c.caution ? '<p class="notice notice-warn">' + icon('triangle-alert') + '<span>' + esc(c.caution) + '</span></p>' : '') + '</article>';
  }

  function foldOnPhones() {
    const phone = window.matchMedia('(max-width: 760px)');
    const apply = () => root.querySelectorAll('.career-more').forEach((d) => { d.open = !phone.matches; });
    phone.addEventListener('change', apply);
    apply();
  }

  /* Marks the section being read in the bar at the top. */
  function trackSections() {
    const nav = root.querySelector('.report-nav');
    const list = nav.querySelector('ul');
    const more = nav.querySelector('button');
    const links = [...nav.querySelectorAll('a')];
    const sections = links.map((a) => document.getElementById(a.hash.slice(1)));
    let current;
    // Shows an arrow while there are more sections to the right.
    const updateMore = () => { more.hidden = list.scrollLeft + list.clientWidth >= list.scrollWidth - 4; };
    list.addEventListener('scroll', updateMore, { passive: true });
    more.addEventListener('click', () => list.scrollBy({ left: list.clientWidth * .7, behavior: 'smooth' }));
    const update = () => {
      updateMore();
      const line = nav.getBoundingClientRect().bottom + 48;
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const index = atEnd ? links.length - 1 : Math.max(0, sections.findLastIndex((s) => s.getBoundingClientRect().top <= line));
      if (index === current) return;
      current = index;
      links.forEach((a, i) => { if (i === index) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
      // On a phone the bar scrolls sideways, so keep the current link in view.
      list.scrollTo({ left: links[index].offsetLeft - (list.clientWidth - links[index].offsetWidth) / 2 });
    };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  PF.loadInto(root, async () => {
    if (!PF.session.isLoggedIn) return PF.goToLogin();
    const { assessment, recommendation: rec, isSample } = await PF.loadStudent();
    if (!assessment || !rec) {
      return PF.render(root, '<div class="state">' + icon('compass') + '<h1>No recommendations yet</h1><p>'
        + (assessment ? 'Your assessment is saved, but no report has been created from it. Submit it again to create one.' : 'Complete the assessment and your report will appear here.')
        + '</p><a class="btn btn-primary" href="assessment.html">' + (assessment ? 'Review and submit' : 'Start the assessment') + '</a></div>');
    }

    const a = assessment.academic;
    const isDemo = rec.source === 'demo';
    const degrees = rec.degreeOptions || [];
    const nextSteps = rec.nextSteps.length ? rec.nextSteps : GENERAL_STEPS;
    const looks = PF.careerLooks(rec);
    const first = rec.roadmap[0];
    // Repeated only on the two sections that other pages link to directly.
    const tag = '<span class="tag">' + icon(isDemo ? 'flask-conical' : 'sparkles') + (isDemo ? 'Demo suggestion' : 'AI-generated suggestion') + '</span>';
    const sections = [['overview', 'Overview', true], ['careers', 'Careers', true], ['skills', 'Skills', true], ['degrees', 'Degrees', degrees.length], ['roadmap', 'Roadmap', first], ['next-steps', 'Next steps', true]]
      .filter(([, , shown]) => shown);

    PF.render(root, '<div class="report">' + (isSample ? PF.sampleNotice() : '')
      + '<header class="page-head"><h1>' + (a.fullName ? 'Career report for ' + esc(a.fullName) : 'Your career report') + '</h1><p class="muted">'
      + (isSample ? 'Sample report' : 'Created ' + PF.formatDate(rec.createdAt)) + '</p></header>'
      + '<nav class="report-nav" aria-label="Report sections"><ul>' + sections.map(([id, name]) => '<li><a href="#' + id + '">' + name + '</a></li>').join('') + '</ul>'
      + '<button type="button" tabindex="-1" aria-hidden="true" hidden>' + icon('chevron-right') + '</button></nav>'

      + '<section class="overview" id="overview" aria-label="Overview">'
      + '<div class="notice">' + icon(isDemo ? 'flask-conical' : 'sparkles') + '<p>' + (isDemo
        ? '<strong>Demo report.</strong> These suggestions come from simple matching rules, not an AI model. Match shows how closely your answers fit a career. It is not a chance of admission.'
        : '<strong>AI-generated guidance.</strong> Treat these as suggestions to explore, not verified facts. AI can make mistakes.') + '</p></div>'
      + '<ol class="career-tiles">' + rec.careers.map((c, i) => '<li><a class="career-tile ' + looks[i].tone + '" href="#career-' + (i + 1) + '"><span class="career-icon">' + icon(looks[i].icon) + '</span><span><span class="career-rank">'
        + looks[i].rank + '</span><strong>' + esc(c.title) + '</strong></span></a></li>').join('') + '</ol>'
      + '<div class="card summary">' + (rec.summary ? '<h2>Overall analysis</h2><p class="analysis">' + esc(rec.summary) + '</p>' : '')
      + (first ? '<p class="first-step">' + icon('flag') + '<span><strong>Your first step:</strong> ' + esc(isDemo ? first.items[0] : first.title) + '. <a href="#roadmap">See the roadmap</a></span></p>' : '') + '</div></section>'

      + '<section id="careers"><div class="section-head"><h2>Top recommended careers</h2>' + tag + '</div><div class="career-list">' + rec.careers.map((c, i) => careerCard(c, i, looks[i])).join('') + '</div></section>'

      + '<div class="two-col" id="skills"><section class="card strengths"><h2>Your strengths</h2>' + (rec.strengths.length ? points(rec.strengths, 'circle-check') : '<p class="muted">None listed in this report.</p>') + '</section>'
      + '<section class="card improve"><h2>Areas to improve</h2>' + (rec.improvements.length ? points(rec.improvements, 'trending-up') : '<p class="muted">No major gaps found. Keep building on your strengths.</p>') + '</section></div>'

      + (degrees.length ? '<section class="card" id="degrees"><h2>Suitable degree options</h2>' + points(degrees, 'graduation-cap') + '</section>' : '')

      + (first ? '<section class="card" id="roadmap"><div class="section-head"><h2>Your learning roadmap</h2>' + tag + '</div><ol class="timeline">'
        + rec.roadmap.map((s) => '<li><p class="period">' + esc(s.period) + '</p><h3>' + esc(s.title) + '</h3>' + bullets(s.items) + '</li>').join('') + '</ol></section>' : '')

      + '<div class="two-col" id="next-steps">' + '<section class="card"><h2>Recommended next steps</h2><ol class="numbered">' + nextSteps.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>'
        + '<a class="btn btn-ghost btn-sm" href="assistant.html">' + icon('message-circle') + ' Ask the assistant</a></section>'
      + '<section class="card official"><h2>Check with official sources</h2><p class="muted">This report does not include admission criteria, fees or scholarships. Confirm those here and on each university\'s own website.</p><ul>'
      + OFFICIAL_SOURCES.map(([name, url, what]) => '<li><a href="' + url + '" target="_blank" rel="noopener noreferrer">' + name + ' ' + icon('external-link') + '</a><p>' + what + '</p></li>').join('')
      + '</ul></section></div>'

      + '<details class="card answers"><summary><h2>Your answers</h2><span class="muted">The academic profile this report is based on</span>' + icon('chevron-down') + '</summary><dl class="facts facts-wide">'
      + [['Education level', labels.of('educationLevels', a.educationLevel)], ['Stream', labels.of('streams', a.stream)], ['Result', PF.formatGrade(a)],
        ['Subjects', a.subjects.join(', ') || 'Not provided'], ['Study preference', labels.of('studyPreferences', assessment.goals.studyPreference)], ['Location', labels.of('locations', assessment.goals.location)]]
        .map(([t, d]) => '<div><dt>' + t + '</dt><dd>' + esc(d) + '</dd></div>').join('') + '</dl></details></div>');
    foldOnPhones();
    trackSections();

    // The content did not exist when the browser first looked for the #anchor.
    const target = location.hash && document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView();
  });
});
