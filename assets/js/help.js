/* ==========================================================================
   Cadence Help: the chat in the corner of every page (2026-12-03).
   The rule it is built on: there is never a data leak from the chatbot.

   The thinking happens on the Cadence server (POST {API}/help). This file is
   only the window: it shows text, and turns the server's buttons into actions
   the site already has (buy, ask a parent, manage plan, sign in).

   Rules this file keeps:
   - What the server answers is shown as TEXT, never as HTML. A reply cannot
     put a link, a picture or a script on the page.
   - A button does only what its kind says (a fixed list below); a link button
     opens a page of THIS site and nothing else.
   - Nothing personal is kept in the browser: the conversation (12 hours) and
     the ids of messages sent to our team, so the answers can be shown here.
   - Google sign-in is loaded only when the chat is opened, never on a visit
     that does not use it.
   ========================================================================== */
(function () {
  'use strict';
  var CFG = window.CADENCE_CONFIG || {};
  var API = String(CFG.API || '').replace(/\/+$/, '');
  if (!API || window.__cadenceHelp) return;
  window.__cadenceHelp = true;
  var SCRIPT = document.currentScript && document.currentScript.src;
  var BASE = SCRIPT ? SCRIPT.replace(/[^/]*$/, '') : 'assets/js/';
  var PAGE = (location.pathname.split('/').pop() || 'index.html').replace(/[^a-z0-9.-]/gi, '') || 'index.html';
  var KEEP_MS = 12 * 3600 * 1000;
  var STORE = 'cadence-help';

  /* what the chat says first, the questions offered, and the line that pops up, by page */
  var HELLO = {
    'pricing.html': ['Hi! Not sure which one to get? Tell me what you make and I\'ll pick the cheapest one that fits.', ['Cadence or Pro?', 'Is the free week really free?', 'Can my parent pay?', 'Can I get my money back?'], 'Not sure which one? I\'ll pick the cheapest one that fits.'],
    'docs.html': ['Hi! Stuck on a step? Tell me what you are trying to do and what happens instead.', ['Windows blocked the installer', 'The Studio chip stays red', 'How do I send an animation to Roblox?', 'Cadence says it is locked'], null],
    'account.html': ['Hi! Something off with your plan or your account? Ask me and I\'ll check it with you.', ['I paid but it is still locked', 'Cancel my plan', 'Add someone to my Studio team', 'Can I get my money back?'], 'Trouble with your plan? I can check it with you.'],
    'parents.html': ['Hello! I can answer a parent\'s questions about Cadence: what it costs, what it is, and how paying works.', ['Is Cadence safe for my child?', 'What does it cost?', 'How do I cancel?', 'How does "Ask a parent" work?'], null],
    'thanks.html': ['Thank you for getting Cadence! If the app does not show your plan yet, ask me and I\'ll check.', ['My plan is not showing in the app', 'How do I start?'], null],
    '*': ['Hi! I\'m Cadence\'s helper. Ask me anything about the app, the prices, or a problem you hit.', ['Is it really free to try?', 'What can Cadence do?', 'Windows blocked the installer', 'How much is it?'], null]
  };
  var hello = HELLO[PAGE] || HELLO['*'];

  var ICON = {
    chat: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.3A8 8 0 1 1 20.5 11.5Z"/></svg>',
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    fresh: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5"/><path d="M20 4v4.5h-4.5"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5"/><path d="M4 20v-4.5h4.5"/></svg>',
    send: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
  };

  /* ---------------------------------------------------------------- what is remembered (this browser only) */
  var state = { conv: '', at: 0, messages: [], tickets: [] };
  function newConv() { var a = new Uint8Array(12), s = ''; crypto.getRandomValues(a); for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2); return s; }
  function load() {
    try {
      var j = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (j && Array.isArray(j.tickets)) state.tickets = j.tickets.filter(function (t) { return t && /^[a-z0-9]{24}$/.test(t.id); }).slice(-5);
      if (j && j.conv && Date.now() - j.at < KEEP_MS && Array.isArray(j.messages)) { state.conv = j.conv; state.at = j.at; state.messages = j.messages.slice(-40); }
    } catch (e) { /* a browser that refuses storage: the chat still works, it just forgets on the next page */ }
    if (!state.conv) { state.conv = newConv(); state.at = Date.now(); }
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { } }
  var wasOpen = function () { try { return sessionStorage.getItem(STORE + '-open') === '1'; } catch (e) { return false; } };
  var setOpen = function (v) { try { sessionStorage.setItem(STORE + '-open', v ? '1' : '0'); } catch (e) { } };

  /* ---------------------------------------------------------------- the window */
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = BASE.replace(/js\/$/, 'css/') + 'help.css'; document.head.appendChild(css);

  var root = el('div', 'help-root');
  var openBtn = el('button', 'help-open'); openBtn.type = 'button'; openBtn.setAttribute('aria-haspopup', 'dialog'); openBtn.setAttribute('aria-expanded', 'false');
  openBtn.innerHTML = ICON.chat + '<span>Help</span>';
  var panel = el('section', 'help-panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Cadence Help chat');
  var head = el('header', 'help-head');
  var face = el('span', 'help-face'); face.innerHTML = ICON.chat;
  var title = el('div', 'help-title'); title.appendChild(el('b', null, 'Cadence Help')); title.appendChild(el('span', null, 'AI helper. A human can step in.'));
  var freshBtn = el('button', 'help-icon'); freshBtn.type = 'button'; freshBtn.title = 'Start a new chat'; freshBtn.setAttribute('aria-label', 'Start a new chat'); freshBtn.innerHTML = ICON.fresh;
  var closeBtn = el('button', 'help-icon'); closeBtn.type = 'button'; closeBtn.title = 'Close'; closeBtn.setAttribute('aria-label', 'Close the chat'); closeBtn.innerHTML = ICON.close;
  head.appendChild(face); head.appendChild(title); head.appendChild(freshBtn); head.appendChild(closeBtn);
  var log = el('div', 'help-log'); log.setAttribute('aria-live', 'polite');
  var form = el('form', 'help-form');
  var box = document.createElement('textarea'); box.rows = 1; box.maxLength = 1200; box.placeholder = 'Type your question…'; box.setAttribute('aria-label', 'Your question');
  var sendBtn = el('button', 'help-send'); sendBtn.type = 'submit'; sendBtn.setAttribute('aria-label', 'Send'); sendBtn.innerHTML = ICON.send;
  form.appendChild(box); form.appendChild(sendBtn);
  var foot = el('div', 'help-foot');
  foot.appendChild(document.createTextNode('Never type a password or a card number here. Chats are kept 30 days, with no name on them. '));
  var pl = el('a', null, 'Privacy'); pl.href = 'privacy.html'; foot.appendChild(pl);
  panel.appendChild(head); panel.appendChild(log); panel.appendChild(form); panel.appendChild(foot);
  root.appendChild(panel); root.appendChild(openBtn);

  function scrollDown() { log.scrollTop = log.scrollHeight; }
  /* a reply's text: **bold** becomes bold, everything else stays exactly the characters it is */
  function fill(node, text) {
    var parts = String(text).split(/\*\*([^*\n]{1,120})\*\*/);
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      node.appendChild(i % 2 ? el('strong', null, parts[i]) : document.createTextNode(parts[i]));
    }
  }
  function bubble(kind, text, who) {
    var b = el('div', 'help-msg ' + kind);
    if (who) b.appendChild(el('span', 'help-who', who));
    fill(b, text);
    log.appendChild(b); scrollDown();
    return b;
  }
  function note(text) { return bubble('note', text); }

  /* ---------------------------------------------------------------- the account (loaded when first needed) */
  var acct = null;
  function account() { return acct || (acct = import(BASE + 'account.js').then(function (m) { return m.ready.then(function () { return m; }); })); }
  function token() {
    return account().then(function (m) { var u = m.currentUser(); return u ? u.getIdToken() : null; }).catch(function () { return null; });
  }
  function call(method, path, body, needAuth) {
    return (needAuth === false ? Promise.resolve(null) : token()).then(function (t) {
      var headers = {};
      if (body) headers['Content-Type'] = 'application/json';
      if (t) headers.Authorization = 'Bearer ' + t;
      return fetch(API + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        if (!res.ok) { var e = new Error(j.error || ('The help server answered ' + res.status + '.')); e.status = res.status; throw e; }
        return j;
      });
    });
  }

  /* ---------------------------------------------------------------- buttons under an answer */
  var busy = false;
  function act(b, btn) {
    if (b.kind === 'link') {
      // only pages of this site: a file name, an optional #place
      if (/^[a-z]+\.html(#[A-Za-z0-9_-]+)?$/.test(b.href)) location.href = b.href;
      return;
    }
    if (b.kind === 'human') { humanCard(); return; }
    var label = btn.textContent;
    btn.disabled = true;
    var done = function () { btn.disabled = false; btn.textContent = label; };
    if (b.kind === 'signin') {
      btn.textContent = 'Opening Google…';
      account().then(function (m) { return m.signIn(); }).then(function () {
        done(); note('You are signed in. I can see your plan now.');
        var last = lastUser(); if (last) ask(last, true);
      }).catch(function (e) { done(); note(/popup/i.test(String(e && e.code)) ? 'The sign-in window was closed.' : 'Sign-in did not work. Try again.'); });
    } else if (b.kind === 'buy') {
      btn.textContent = 'Opening checkout…';
      account().then(function (m) { return m.buy(b.plan, b.extra || 0); }).catch(function (e) { done(); note(e.message || 'The checkout did not open. Try again.'); });
    } else if (b.kind === 'manage') {
      btn.textContent = 'Opening…';
      account().then(function (m) { return m.currentUser() || m.signIn(); }).then(function () { return call('POST', '/portal', {}); })
        .then(function (r) { location.href = r.url; }).catch(function (e) { done(); note(e.message || 'That did not open. Try again.'); });
    } else if (b.kind === 'ask') {
      btn.textContent = 'Making the link…';
      account().then(function (m) { return m.currentUser() || m.signIn(); }).then(function () { return call('POST', '/ask', { plan: b.plan }); })
        .then(function (r) { done(); parentLink(r.url); }).catch(function (e) { done(); note(e.message || 'The link was not made. Try again.'); });
    } else done();
  }
  function actions(list) {
    if (!list || !list.length) return;
    var row = el('div', 'help-acts');
    list.slice(0, 3).forEach(function (b, i) {
      var btn = el('button', 'help-act' + ((b.kind === 'buy' || (b.kind === 'link' && /#download$/.test(b.href))) && i === 0 ? ' main' : ''), String(b.label || '').slice(0, 60));
      btn.type = 'button';
      btn.addEventListener('click', function () { act(b, btn); });
      row.appendChild(btn);
    });
    log.appendChild(row); scrollDown();
  }
  function parentLink(url) {
    var card = el('div', 'help-card');
    card.appendChild(el('b', null, 'Your link for a parent'));
    card.appendChild(el('span', null, 'Send this to your parent. It opens a page that shows what you asked for; they pay there with their own card. You never type a card.'));
    var t = document.createElement('textarea'); t.readOnly = true; t.value = url; t.style.minHeight = '52px'; card.appendChild(t);
    var row = el('div', 'help-row'); var copy = el('button', 'help-act main', 'Copy the link'); copy.type = 'button';
    copy.addEventListener('click', function () { t.select(); (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { copy.textContent = 'Copied'; }, function () { document.execCommand('copy'); copy.textContent = 'Copied'; }); });
    row.appendChild(copy); card.appendChild(row);
    log.appendChild(card); scrollDown();
  }

  /* ---------------------------------------------------------------- a message for our team */
  function humanCard(rating) {
    if (log.querySelector('.help-card[data-human]')) { log.querySelector('.help-card[data-human] textarea').focus(); return; }
    var card = el('div', 'help-card'); card.setAttribute('data-human', '1');
    card.appendChild(el('b', null, 'Talk to a human'));
    card.appendChild(el('span', null, 'A real person from the Cadence team reads this and answers when they are available. They see this chat, so you do not have to explain again.'));
    var t = document.createElement('textarea'); t.maxLength = 1500; t.placeholder = 'Anything to add? (you can leave this empty)'; card.appendChild(t);
    var where = el('small', null, 'The answer appears here, in this chat, on this browser.'); card.appendChild(where);
    var row = el('div', 'help-row');
    var go = el('button', 'help-act main', 'Send'); go.type = 'button';
    var no = el('button', 'help-act', 'Not now'); no.type = 'button';
    row.appendChild(go); row.appendChild(no); card.appendChild(row);
    token().then(function (tk) { if (tk) where.textContent = 'The answer appears here, and we can also write to your Google address.'; });
    no.addEventListener('click', function () { card.remove(); });
    go.addEventListener('click', function () {
      go.disabled = true; go.textContent = 'Sending…';
      call('POST', '/help/ticket', { messages: state.messages.filter(function (m) { return m.role === 'user' || m.role === 'bot'; }), page: PAGE, note: t.value, rating: rating || null })
        .then(function (r) {
          state.tickets.push({ id: r.id, seen: 0 }); save();
          card.remove();
          push('note', 'Sent. The answer from our team will appear right here: come back to this chat later.');
        })
        .catch(function (e) { go.disabled = false; go.textContent = 'Send'; note(e.message || 'It was not sent. Try again.'); });
    });
    log.appendChild(card); scrollDown(); t.focus();
  }
  /* The team's answers to earlier messages: asked for when the page loads (a dot on the button) and when the chat opens */
  function checkTickets(show) {
    if (!state.tickets.length) return Promise.resolve(0);
    return Promise.all(state.tickets.map(function (t) {
      return call('GET', '/help/ticket?id=' + t.id, null, false).then(function (r) {
        var fresh = (r.replies || []).slice(t.seen || 0);
        if (show && fresh.length) { fresh.forEach(function (x) { push('team', x.text); }); t.seen = (r.replies || []).length; }
        return fresh.length;
      }).catch(function () { return 0; });
    })).then(function (ns) { var n = ns.reduce(function (a, b) { return a + b; }, 0); if (show) save(); return n; });
  }

  /* ---------------------------------------------------------------- asking */
  function push(role, text, buttons) {
    state.messages.push({ role: role, text: text, buttons: buttons || undefined }); state.at = Date.now(); save();
    draw(state.messages[state.messages.length - 1], true);
  }
  function draw(m, live) {
    if (m.role === 'note') { note(m.text); return; }
    if (m.role === 'team') { bubble('team', m.text, 'Cadence team (a real person)'); return; }
    bubble(m.role === 'user' ? 'user' : 'bot', m.text);
    if (m.role === 'bot' && live) { actions(m.buttons); rate(); }
  }
  function rate() {
    var old = log.querySelector('.help-rate'); if (old) old.remove();
    var r = el('div', 'help-rate'); r.appendChild(el('span', null, 'Did that solve it?'));
    var yes = el('button', null, 'Yes'); yes.type = 'button'; var no = el('button', null, 'No'); no.type = 'button';
    yes.addEventListener('click', function () { r.textContent = 'Glad it helped.'; });
    no.addEventListener('click', function () { r.remove(); humanCard('bad'); });
    r.appendChild(yes); r.appendChild(no); log.appendChild(r); scrollDown();
  }
  function lastUser() { for (var i = state.messages.length - 1; i >= 0; i--) if (state.messages[i].role === 'user') return state.messages[i].text; return null; }
  function chips() {
    var row = el('div', 'help-chips');
    hello[1].forEach(function (q) { var c = el('button', 'help-chip', q); c.type = 'button'; c.addEventListener('click', function () { ask(q); }); row.appendChild(c); });
    log.appendChild(row);
  }
  function ask(text, again) {
    text = String(text || '').trim();
    if (!text || busy) return;
    busy = true; sendBtn.disabled = true;
    var c = log.querySelector('.help-chips'); if (c) c.remove();
    var r0 = log.querySelector('.help-rate'); if (r0) r0.remove();
    if (!again) push('user', text);
    var dots = el('div', 'help-dots'); dots.setAttribute('aria-label', 'Thinking'); dots.innerHTML = '<i></i><i></i><i></i>'; log.appendChild(dots); scrollDown();
    var messages = state.messages.filter(function (m) { return m.role === 'user' || m.role === 'bot'; }).map(function (m) { return { role: m.role, text: m.text }; });
    call('POST', '/help', { conv: state.conv, page: PAGE, messages: messages })
      .then(function (r) { dots.remove(); push('bot', r.reply, r.buttons); })
      .catch(function (e) {
        dots.remove();
        note(e.status === 429 || e.status === 413 || e.status === 400 ? e.message : 'I could not reach the help server. Check your internet, then try again.');
        if (!e.status || e.status >= 500) actions([{ kind: 'human', label: 'Talk to a human' }]);
      })
      .then(function () { busy = false; sendBtn.disabled = false; box.focus(); });
  }

  /* ---------------------------------------------------------------- open, close, start again */
  var drawn = false;
  function paint() {
    log.textContent = '';
    bubble('bot', hello[0]);
    if (!state.messages.length) chips();
    state.messages.forEach(function (m, i) { draw(m, i === state.messages.length - 1); });
    drawn = true;
  }
  function open() {
    root.classList.add('is-open'); openBtn.setAttribute('aria-expanded', 'true'); setOpen(true);
    var t = root.querySelector('.help-teaser'); if (t) t.remove();
    var d = openBtn.querySelector('.help-dot'); if (d) d.remove();
    if (!drawn) paint();
    checkTickets(true);
    scrollDown(); box.focus();
    account().catch(function () { });
  }
  function close() { root.classList.remove('is-open'); openBtn.setAttribute('aria-expanded', 'false'); setOpen(false); openBtn.focus(); }
  openBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  freshBtn.addEventListener('click', function () { state.conv = newConv(); state.messages = []; state.at = Date.now(); save(); paint(); box.focus(); });
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  form.addEventListener('submit', function (e) { e.preventDefault(); var v = box.value; box.value = ''; grow(); ask(v); });
  box.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : sendBtn.click(); } });
  function grow() { box.style.height = 'auto'; box.style.height = Math.min(120, box.scrollHeight + 2) + 'px'; }
  box.addEventListener('input', grow);

  /* the line that pops up beside the button: once per visit, only on pages where people get stuck choosing */
  function teaser(text) {
    if (root.classList.contains('is-open') || root.querySelector('.help-teaser')) return;
    try { if (sessionStorage.getItem(STORE + '-teased')) return; sessionStorage.setItem(STORE + '-teased', '1'); } catch (e) { }
    var t = el('div', 'help-teaser', text); t.setAttribute('role', 'status');
    var x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss');
    x.addEventListener('click', function (e) { e.stopPropagation(); t.remove(); });
    t.addEventListener('click', open);
    t.appendChild(x); root.insertBefore(t, openBtn);
  }

  function start() {
    load();
    document.body.appendChild(root);
    if (wasOpen()) open();
    else {
      if (hello[2]) setTimeout(function () { teaser(hello[2]); }, 20000);
      checkTickets(false).then(function (n) { if (n && !root.classList.contains('is-open')) { var d = el('span', 'help-dot'); d.setAttribute('aria-label', 'Our team answered'); openBtn.style.position = 'relative'; openBtn.appendChild(d); teaser('Our team answered your message. Open the chat to read it.'); } });
    }
  }
  /* the tests and the screenshots drive the window through this; it opens nothing by itself */
  window.CadenceHelp = { open: open, close: close, ask: ask };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
