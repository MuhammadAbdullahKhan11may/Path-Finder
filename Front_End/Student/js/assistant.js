document.addEventListener('DOMContentLoaded', () => {
  const SUGGESTED = ['Why was this career recommended?', 'Which skills should I learn first?', 'What degree should I pursue?', 'How can I improve my academic profile?'];
  const messages = document.getElementById('messages');
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  const sendBtn = document.getElementById('send-btn');
  const suggestions = document.getElementById('suggestions');
  let busy = true; // until history has loaded, so nothing is sent or drawn out of order

  if (!PF.session.isLoggedIn) return PF.goToLogin();

  document.getElementById('chat-mode').hidden = !PF.config.USE_MOCK;
  suggestions.innerHTML = SUGGESTED.map((q) => '<button type="button" class="suggestion">' + q + '</button>').join('');

  const scrollDown = () => { messages.scrollTop = messages.scrollHeight; };

  /* Escapes first, then turns "- " lines into a list and **text** into bold. */
  function format(content) {
    let html = '';
    let inList = false;
    PF.esc(content).split('\n').forEach((line) => {
      const item = line.match(/^\s*[-*]\s+(.*)/);
      if (item && !inList) { html += '<ul>'; inList = true; }
      if (!item && inList) { html += '</ul>'; inList = false; }
      if (item) html += '<li>' + item[1] + '</li>';
      else if (line.trim()) html += '<p>' + line + '</p>';
    });
    return (html + (inList ? '</ul>' : '')).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }

  function add(role, html, extraClass) {
    const el = document.createElement('div');
    el.className = 'msg msg-' + role + (extraClass ? ' ' + extraClass : '');
    el.innerHTML = '<span class="sr-only">' + (role === 'user' ? 'You' : 'Assistant') + ':</span>' + html;
    messages.appendChild(el);
    PF.icons();
    scrollDown();
    return el;
  }

  const greet = () => add('assistant', '<p>Hello! Ask me about your recommended careers, degrees, skills or next steps.</p>');

  function setBusy(value) {
    busy = value;
    sendBtn.disabled = value;
    suggestions.querySelectorAll('button').forEach((b) => { b.disabled = value; });
  }

  function showError(error, retry) {
    if (error.status === 401) return PF.goToLogin();
    if (!(error instanceof PF.ApiError)) console.error(error);
    const el = add('assistant', '<p>' + PF.esc(error instanceof PF.ApiError ? error.message : 'Something went wrong. Please try again.')
      + '</p><button type="button" class="link-btn">' + PF.icon('rotate-ccw') + ' Try again</button>', 'msg-error');
    el.setAttribute('role', 'alert');
    el.querySelector('button').addEventListener('click', () => {
      if (busy) return;
      el.remove();
      retry();
    });
  }

  async function ask(text) {
    setBusy(true);
    const typing = add('assistant', '<div class="typing" role="status"><span></span><span></span><span></span><span class="sr-only">Assistant is replying</span></div>');
    try {
      const reply = await PF.api.sendChat(text);
      typing.remove();
      add('assistant', format(reply.content));
    } catch (error) {
      typing.remove();
      showError(error, () => ask(text));
    } finally {
      setBusy(false);
    }
  }

  function send(text) {
    const message = text.trim();
    if (!message || busy) return;
    add('user', format(message));
    ask(message);
  }

  const resize = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy || !input.value.trim()) return;
    send(input.value);
    input.value = '';
    resize();
    input.focus();
  });
  input.addEventListener('input', resize);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
  suggestions.addEventListener('click', (e) => {
    const button = e.target.closest('.suggestion');
    if (button) send(button.textContent);
  });

  async function loadHistory() {
    setBusy(true);
    const loading = document.createElement('div');
    loading.className = 'state';
    loading.innerHTML = '<div class="spinner"></div><p role="status">Loading your conversation</p>';
    messages.appendChild(loading);
    try {
      const history = await PF.api.getChatHistory();
      loading.remove();
      greet();
      history.forEach((m) => add(m.role, format(m.content)));
    } catch (error) {
      loading.remove();
      showError(error, loadHistory);
    } finally {
      setBusy(false);
    }
  }
  loadHistory();
});
