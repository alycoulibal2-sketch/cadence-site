/* ==========================================================================
   Cadence Help inbox (2026-12-03): the owner's view of the help chat.
   Data: cadence-api GET /help/inbox (services/cadence-api/src/help.js in the remake repo), answered only to the
   owner's Google accounts. Refreshed every 30 seconds while the page is open.
   Everything a visitor typed is shown as TEXT (textContent), never as HTML: a chat cannot put a link or a
   script on this page. What is here was already masked on the server (emails, cards, phones, passwords).
   ========================================================================== */
import { initializeApp } from './vendor/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, browserLocalPersistence, setPersistence } from './vendor/firebase-auth.js';

const CFG = window.CADENCE_CONFIG || {};
const API = String(CFG.API || '').replace(/\/+$/, '');
const auth = getAuth(initializeApp(CFG.FIREBASE));
setPersistence(auth, browserLocalPersistence).catch(() => { });
const REFRESH_MS = 30000;
// light or dark: the choice made in Cadence Studio (its button), so the two pages always match
try { const t = localStorage.getItem('cadence-studio-theme'); if (t) document.documentElement.setAttribute('data-theme', t); } catch { }
const $ = (s, r) => (r || document).querySelector(s);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const when = (ms) => {
  const d = (Date.now() - ms) / 1000;
  if (d < 90) return 'just now';
  if (d < 3600) return Math.round(d / 60) + ' min ago';
  if (d < 86400) return Math.round(d / 3600) + ' h ago';
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ', ' + new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
};
const PAGE = { 'index.html': 'Home', 'pricing.html': 'Prices', 'docs.html': 'Help page', 'account.html': 'Account', 'parents.html': 'For parents', 'privacy.html': 'Privacy', 'safety.html': 'Safety', 'changelog.html': 'What is new', 'thanks.html': 'After paying' };
const TIER = { free: 'nothing bought', trial: 'free week', app: 'bought the app', pro: 'Pro', studio: 'Studio', founder: 'Founder' };
// the order the requests are shown in: what to build first, then what to fix, then what to teach the chat
const KIND_ORDER = ['wish_app', 'wish_site', 'wish_chat', 'bug', 'unknown', 'unhappy'];

async function api(method, path, body) {
  const u = auth.currentUser;
  const res = await fetch(API + path, { method, headers: { Authorization: 'Bearer ' + await u.getIdToken(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.error || `The server answered ${res.status}.`), { status: res.status });
  return j;
}

function talk(turns, replies) {
  const box = el('div', 'talk');
  for (const m of turns || []) {
    box.appendChild(el('p', m.role === 'user' ? 'user' : 'bot', m.text));
    if (m.buttons && m.buttons.length) box.appendChild(el('p', 'btns', 'buttons: ' + m.buttons.join(' · ')));
  }
  for (const r of replies || []) box.appendChild(el('p', 'ours', 'You: ' + r.text));
  return box;
}

// what is being typed in an answer box survives the 30-second refresh
const drafts = new Map();
let openChats = new Set();

function draw(d) {
  const main = $('#main');
  const keepScroll = window.scrollY;
  main.textContent = '';
  const waiting = d.tickets.filter((t) => t.status === 'open');

  const tiles = el('div', 'tiles');
  const tile = (n, label, hot) => { const t = el('div', 'tile' + (hot ? ' hot' : '')); t.appendChild(el('b', null, String(n))); t.appendChild(el('span', null, label)); tiles.appendChild(t); };
  tile(waiting.length, waiting.length === 1 ? 'message waiting for your answer' : 'messages waiting for your answer', waiting.length > 0);
  tile(d.requests.length, 'things people asked for');
  tile(d.chats.length, 'chats in the last days');
  tile(`${d.today.answers} / ${d.today.max}`, 'AI answers used today');
  main.appendChild(tiles);

  const cols = el('div', 'cols');

  /* ---- 1. messages for the owner */
  const c1 = el('section', 'card');
  c1.appendChild(el('h2', null, 'Messages for you'));
  c1.appendChild(el('p', 'sub', 'People who pressed "Talk to a human". Your answer appears in their chat the next time they open it, signed "Cadence team".'));
  if (!d.tickets.length) c1.appendChild(el('p', 'empty', 'Nobody has written to you yet.'));
  for (const t of d.tickets) {
    const it = el('div', 'item');
    const meta = el('div', 'meta');
    meta.appendChild(el('span', 'chip ' + (t.status === 'open' ? 'open' : 'done'), t.status === 'open' ? 'Waiting for you' : t.status === 'answered' ? 'Answered' : 'Closed'));
    meta.appendChild(el('span', null, when(t.at)));
    meta.appendChild(el('span', 'chip', 'on ' + (PAGE[t.page] || t.page || 'the site')));
    if (t.rating === 'bad') meta.appendChild(el('span', 'chip open', 'said the chat did not solve it'));
    meta.appendChild(el('span', 'chip', t.contact ? 'signed in: ' + t.contact : 'not signed in'));
    it.appendChild(meta);
    if (t.note) it.appendChild(el('div', 'said', t.note));
    for (const line of t.account || []) it.appendChild(el('div', 'quote', line.replace(/^- /, '')));
    if (t.turns && t.turns.length) {
      const det = document.createElement('details'); det.open = t.status === 'open';
      det.appendChild(el('summary', null, `The chat (${t.turns.length} messages)`));
      det.appendChild(talk(t.turns, t.replies));
      it.appendChild(det);
    } else if (t.replies.length) it.appendChild(talk([], t.replies));
    if (t.status !== 'closed') {
      const form = el('div', 'answer');
      const ta = document.createElement('textarea'); ta.placeholder = 'Your answer (they read it in the chat)'; ta.maxLength = 3000; ta.value = drafts.get(t.id) || '';
      ta.addEventListener('input', () => drafts.set(t.id, ta.value));
      const row = el('div', 'row');
      const send = el('button', 'btn primary', 'Send answer'); send.type = 'button';
      const close = el('button', 'btn', 'Close without answering'); close.type = 'button';
      const say = el('span', 'muted');
      const go = async (body) => {
        send.disabled = close.disabled = true;
        try { await api('POST', '/help/inbox', body); drafts.delete(t.id); await load(); }
        catch (e) { say.textContent = e.message; send.disabled = close.disabled = false; }
      };
      send.addEventListener('click', () => { if (ta.value.trim()) go({ id: t.id, text: ta.value }); else say.textContent = 'Write your answer first.'; });
      close.addEventListener('click', () => go({ id: t.id, close: true }));
      row.appendChild(send); row.appendChild(close); row.appendChild(say);
      form.appendChild(ta); form.appendChild(row); it.appendChild(form);
    }
    c1.appendChild(it);
  }
  cols.appendChild(c1);

  /* ---- 2. what people asked for */
  const c2 = el('section', 'card');
  c2.appendChild(el('h2', null, 'What people ask for'));
  c2.appendChild(el('p', 'sub', 'Written down by the chat itself, in the visitor\'s own words: ideas for the app, the website and the chat, things that look broken, and questions it could not answer. Kept 180 days; "Done" takes one off.'));
  if (!d.requests.length) c2.appendChild(el('p', 'empty', 'Nothing yet.'));
  const kinds = [...KIND_ORDER, ...Object.keys(d.kinds || {}).filter((k) => !KIND_ORDER.includes(k))];
  for (const k of kinds) {
    const list = d.requests.filter((r) => r.kind === k);
    if (!list.length) continue;
    const g = el('div', 'group'); g.appendChild(el('span', null, (d.kinds && d.kinds[k]) || k)); g.appendChild(el('span', 'n', String(list.length))); c2.appendChild(g);
    for (const r of list) {
      const row = el('div', 'req');
      const body = el('div', 'said'); body.appendChild(document.createTextNode(r.q));
      const meta = el('div', 'meta'); meta.style.margin = '4px 0 0';
      meta.appendChild(el('span', null, when(r.at))); meta.appendChild(el('span', 'chip', PAGE[r.page] || r.page || 'site'));
      if (r.signed_in) meta.appendChild(el('span', 'chip', TIER[r.tier] || 'signed in'));
      body.appendChild(meta);
      if (r.a) { const det = document.createElement('details'); det.appendChild(el('summary', null, 'What the chat answered')); det.appendChild(el('div', 'quote', r.a)); body.appendChild(det); }
      const done = el('button', 'btn small', 'Done'); done.type = 'button';
      done.addEventListener('click', async () => { done.disabled = true; try { await api('POST', '/help/inbox', { done: r.key }); await load(); } catch (e) { done.disabled = false; done.textContent = 'Try again'; } });
      row.appendChild(body); row.appendChild(done); c2.appendChild(row);
    }
  }
  cols.appendChild(c2);

  /* ---- 3. every chat */
  const c3 = el('section', 'card');
  c3.appendChild(el('h2', null, 'Chats'));
  c3.appendChild(el('p', 'sub', 'Every conversation of the last days, newest first. No name is on a chat: only the page, and the plan if they were signed in. Kept 30 days.'));
  if (!d.chats.length) c3.appendChild(el('p', 'empty', 'No chats yet.'));
  for (const c of d.chats) {
    const it = el('div', 'item');
    const meta = el('div', 'meta');
    meta.appendChild(el('span', null, when(c.at)));
    meta.appendChild(el('span', 'chip', PAGE[c.page] || c.page || 'site'));
    meta.appendChild(el('span', 'chip', c.signed_in ? (TIER[c.tier] || 'signed in') : 'not signed in'));
    for (const n of c.notes || []) meta.appendChild(el('span', 'chip kind', (d.kinds && d.kinds[n]) || n));
    if (c.checker) meta.appendChild(el('span', 'chip open', 'checker stopped an answer: ' + c.checker));
    if (c.ms) meta.appendChild(el('span', null, (c.ms / 1000).toFixed(1) + ' s'));
    it.appendChild(meta);
    const first = (c.turns || []).find((m) => m.role === 'user');
    it.appendChild(el('div', 'said', first ? first.text : '(empty)'));
    const det = document.createElement('details'); det.open = openChats.has(c.id);
    det.addEventListener('toggle', () => { if (det.open) openChats.add(c.id); else openChats.delete(c.id); });
    det.appendChild(el('summary', null, `Read it (${(c.turns || []).length} messages)`));
    det.appendChild(talk(c.turns));
    it.appendChild(det);
    c3.appendChild(it);
  }
  cols.appendChild(c3);
  main.appendChild(cols);
  $('#when').textContent = 'Updated ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  window.scrollTo(0, keepScroll);
}

let timer = null;
async function load() {
  try { draw(await api('GET', '/help/inbox?days=7')); }
  catch (e) {
    if (e.status === 403 || e.status === 401) { clearInterval(timer); gate(e.status === 403 ? 'This page is only for the owner of Cadence. You are signed in with another account.' : 'Sign in again.'); return; }
    $('#when').textContent = e.status === 404 ? 'The help chat is not on the server yet (deploy cadence-api).' : 'Could not refresh: ' + e.message;
  }
}
function gate(msg) {
  const main = $('#main'); main.textContent = '';
  const g = el('div', 'gate'); g.appendChild(el('h1', null, 'Cadence Help inbox'));
  g.appendChild(el('p', 'muted', 'What visitors said to the help chat. Only the owner of Cadence can open it.'));
  const b = el('button', 'btn primary', 'Sign in with Google'); b.type = 'button';
  const err = el('p', 'err', msg || '');
  b.addEventListener('click', async () => { try { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await signInWithPopup(auth, p); } catch (e) { err.textContent = 'Sign-in did not work. Try again.'; } });
  const p = el('p'); p.appendChild(b); g.appendChild(p); g.appendChild(err); main.appendChild(g);
}
$('#out').addEventListener('click', () => signOut(auth));
$('#in')?.addEventListener('click', async () => { try { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await signInWithPopup(auth, p); } catch (e) { $('#gateErr').textContent = 'Sign-in did not work. Try again.'; } });
onAuthStateChanged(auth, (u) => {
  clearInterval(timer);
  $('#who').textContent = u ? u.email : '';
  $('#out').hidden = !u;
  if (!u) { gate(''); return; }
  // the owner's own visits to the site never count in the site's visit numbers (same as studio.html)
  try { localStorage.setItem('cadence-stats-me', '1'); } catch (_) { }
  $('#main').textContent = 'Loading…';
  load();
  timer = setInterval(() => { if (!document.hidden && !document.querySelector('.answer textarea:focus')) load(); }, REFRESH_MS);
});
// the screenshots draw saved answers through this (no sign-in, no server)
window.__inboxDraw = draw;
