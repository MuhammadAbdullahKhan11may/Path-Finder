document.addEventListener('DOMContentLoaded', () => {
  const root = document.querySelector('[data-content]');
  const { esc, icon, labels } = PF;

  const row = (term, detail) => '<div><dt>' + term + '</dt><dd>' + esc(detail) + '</dd></div>';

  function completion(assessment, isSample, hasReport) {
    const draft = PF.draft.get();
    const total = 4;
    let done = assessment ? total : 0;
    let title = 'Assessment complete';
    let action = '<a class="btn btn-ghost btn-sm" href="assessment.html">Update answers</a>';
    if (draft && (isSample || !assessment)) {
      done = Math.min(draft.step || 0, total);
      title = 'Assessment in progress';
      action = '<a class="btn btn-primary btn-sm" href="assessment.html">Continue</a>';
    } else if (draft && draft.sent) {
      // Everything was saved; only the report could not be created.
      if (!hasReport) {
        title = 'Answers saved, report not created yet';
        action = '<a class="btn btn-primary btn-sm" href="assessment.html">Try again</a>';
      }
    } else if (draft) {
      title = 'Complete, with unsent changes';
      action = '<a class="btn btn-primary btn-sm" href="assessment.html">Continue editing</a>';
    } else if (!assessment) {
      title = 'Assessment not started';
      action = '<a class="btn btn-primary btn-sm" href="assessment.html">Start</a>';
    }
    return '<section class="card completion"><div><h2>' + title + '</h2><p class="muted">' + done + ' of ' + total + ' steps done</p></div>'
      + '<div class="segments" aria-hidden="true">' + Array.from({ length: total }, (_, i) => '<span class="' + (i < done ? 'on' : '') + '"></span>').join('') + '</div>'
      + action + '</section>';
  }

  function careers(rec) {
    const looks = PF.careerLooks(rec);
    return '<section class="span-2"><div class="section-head"><h2>Recommended careers</h2><a href="recommendations.html">View full report</a></div><div class="career-cards">'
      + rec.careers.map((c, i) => '<a class="card career-card ' + looks[i].tone + '" href="recommendations.html#career-' + (i + 1) + '"><span class="career-icon">' + icon(looks[i].icon) + '</span><p class="career-rank">' + (i + 1) + '. ' + looks[i].rank + '</p>'
        + '<h3>' + esc(c.title) + '</h3><p>' + esc(c.summary || c.reasons[0]) + '</p>'
        + (c.match === null ? '' : '<p class="match"><strong>' + c.match + '%</strong> match with your answers</p>') + '</a>').join('')
      + '</div></section>';
  }

  function skills(assessment, rec) {
    const top = rec && rec.careers[0];
    const needed = {};
    if (top) top.requiredSkills.forEach((s) => { if (s.required) needed[s.name] = s.required; });
    return '<section class="card"><h2>Skill development</h2>'
      + (Object.keys(needed).length ? '<p class="muted">Target levels are for ' + esc(top.title) + '.</p>' : '')
      + '<ul class="skill-list">' + Object.entries(labels.skills).map(([key, name]) => {
        const level = Number(assessment.skills[key]) || 0;
        const need = needed[name];
        const note = !need ? '' : level >= need ? 'On target' : 'Aim for ' + labels.skillLevels[need];
        return '<li><div><span>' + name + '</span><span class="muted">' + (labels.skillLevels[level] || 'Not rated')
          + (note ? ' <em class="' + (level >= need ? 'ok' : 'todo') + '">' + note + '</em>' : '') + '</span></div>'
          + '<div class="meter" aria-hidden="true"><span style="width:' + level * 25 + '%"></span>' + (need ? '<b style="left:' + need * 25 + '%"></b>' : '') + '</div></li>';
      }).join('') + '</ul></section>';
  }

  PF.loadInto(root, async () => {
    if (!PF.session.isLoggedIn) return PF.goToLogin();
    const { assessment, recommendation, isSample } = await PF.loadStudent();
    const fullName = (assessment && assessment.academic.fullName) || PF.session.fullName;
    const firstName = fullName.split(' ')[0];

    let html = (isSample ? PF.sampleNotice() : '')
      + '<header class="page-head"><h1>Welcome' + (firstName ? ', ' + esc(firstName) : '') + '</h1><p class="muted">'
      + (recommendation ? 'Here is where you stand and what to look at next.' : 'Complete the assessment to unlock your recommendations.') + '</p></header>'
      + completion(isSample ? null : assessment, isSample, Boolean(recommendation));

    if (assessment) {
      const a = assessment.academic;
      html += '<div class="dash-grid">';
      html += recommendation && recommendation.careers.length ? careers(recommendation)
        : '<section class="card span-2"><h2>No recommendations yet</h2><p class="muted">Your assessment is saved, but no report has been created from it. Submit it again to create one.</p><a class="btn btn-primary btn-sm" href="assessment.html">Review and submit</a></section>';
      html += '<section class="card"><h2>Profile summary</h2><dl class="facts">'
        + row('Name', a.fullName || 'Not provided') + row('Education level', labels.of('educationLevels', a.educationLevel))
        + row('Stream', labels.of('streams', a.stream)) + row('Subjects', a.subjects.join(', ') || 'Not provided')
        + row('Result', PF.formatGrade(a)) + '</dl></section>';
      html += skills(assessment, recommendation);
      html += '<section class="card"><h2>Recent assessment</h2><dl class="facts">'
        + row('Submitted', isSample ? 'Sample data' : PF.formatDate(assessment.createdAt))
        + row('Interests', assessment.interests.map((i) => (i === 'other' && assessment.otherInterest) || labels.of('interests', i)).join(', ') || 'Not provided')
        + row('Career areas', assessment.goals.careerAreas.map((x) => labels.of('careerAreas', x)).join(', ') || 'Not provided')
        + row('Study location', labels.of('locations', assessment.goals.location))
        + row('Budget per year', labels.of('budgets', assessment.goals.budget)) + '</dl></section>';
      html += '<section class="card"><h2>Quick access</h2><div class="quick">'
        + [['recommendations.html', 'compass', 'Read your full report'], ['recommendations.html#roadmap', 'map', 'Open your learning roadmap'], ['assistant.html', 'message-circle', 'Ask the AI assistant']]
          .map(([href, i, t]) => '<a href="' + href + '">' + icon(i) + '<span>' + t + '</span>' + icon('chevron-right') + '</a>').join('')
        + '</div></section></div>';
    }
    PF.render(root, html);
  });
});
