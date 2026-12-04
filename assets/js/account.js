/* ==========================================================================
   Cadence accounts (2026-11-21): Google sign-in through Firebase, plans from
   the Cadence API (a Cloudflare Worker that asks Stripe). No licence keys.

   Loaded as a module on pricing, account, thanks, parents and signin. Every
   page works without it for reading; buying and signing in need it.
   The Firebase SDK is hosted here (assets/js/vendor), not loaded from a CDN.
   ========================================================================== */
import { initializeApp } from './vendor/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, browserLocalPersistence, setPersistence,
} from './vendor/firebase-auth.js';

const CFG = window.CADENCE_CONFIG || {};
const API = String(CFG.API || '').replace(/\/+$/, '');
const app = initializeApp(CFG.FIREBASE);
const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => { });

const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 1.0.0 (2026-11-28): the app $8 once after a free week; Pro and Studio include it; Studio is 5 accounts
// plus $5 a month ($50 a year) for each one more. services/cadence-api/src/plans.js is the source of truth.
const PLAN_NAMES = {
  app: 'Cadence, bought once', pro_monthly: 'Cadence Pro, monthly', pro_yearly: 'Cadence Pro, yearly',
  studio_monthly: 'Cadence Studio, monthly', studio_yearly: 'Cadence Studio, yearly', founder: 'Founders: Pro forever',
};
const TIER_NAMES = { free: 'No plan yet', trial: 'The free week', app: 'Cadence', pro: 'Pro', studio: 'Studio', founder: 'Founder · Pro forever' };
const SEAT_PRICE = { monthly: 5, yearly: 50 };
const STUDIO_PRICE = { monthly: 5, yearly: 50 };

export const ready = new Promise((resolve) => { const off = onAuthStateChanged(auth, (u) => { off(); resolve(u); }); });
export const currentUser = () => auth.currentUser;
export async function signIn() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const r = await signInWithPopup(auth, provider);
  return r.user;
}
export const signOutNow = () => signOut(auth);

async function api(method, path, body, needAuth = true) {
  if (!API) throw new Error('Payments are being switched on — try again in a little while.');
  const headers = { 'Content-Type': 'application/json' };
  if (needAuth) {
    const u = auth.currentUser || await signIn();
    headers.Authorization = 'Bearer ' + await u.getIdToken();
  }
  const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.error || `Error ${res.status}`), { status: res.status, body: j });
  return j;
}
export const me = () => api('GET', '/me');
export async function buy(plan, extraSeats = 0) {
  const { url } = await api('POST', '/checkout', { plan, extra_seats: extraSeats });
  location.href = url;
}

function billing() {
  const m = $('#billMonthly');
  return m && m.checked ? 'monthly' : 'yearly';
}
function planFor(family) {
  if (family === 'app') return 'app';
  return `${family}_${billing()}`;
}
const extraSeats = () => Math.max(0, Math.min(95, Math.floor(Number($('#studioExtra')?.value) || 0)));
function flash(el, html, kind) {
  if (!el) { alert(html.replace(/<[^>]+>/g, '')); return; }
  el.className = 'note status show ' + (kind || '');
  el.innerHTML = `<span>${html}</span>`;
}

/* ---------------------------------------------------------------- pricing: real buy buttons */
if (API) {
  for (const b of $$('[data-buy="app"], [data-buy="pro"], [data-buy="studio"]')) {
    b.classList.remove('btn-soon');
    b.classList.add('btn-primary');
    b.removeAttribute('aria-disabled');
    b.title = '';
    b.textContent = ({ app: 'Buy Cadence: $8', pro: 'Get Pro', studio: 'Get Studio' })[b.dataset.buy];
    b.addEventListener('click', async () => {
      const label = b.textContent;
      b.disabled = true; b.textContent = 'Opening checkout…';
      try { await buy(planFor(b.dataset.buy), b.dataset.buy === 'studio' ? extraSeats() : 0); }
      catch (e) { flash($('#buyStatus'), esc(e.message), 'note-warn'); b.disabled = false; b.textContent = label; }
    });
  }
  for (const el of $$('[data-pay="closed"]')) (el.closest('.status-note') || el).setAttribute('hidden', '');
  for (const el of $$('[data-pay="open"]')) el.hidden = false;
}

/* ---------------------------------------------------------------- pricing: Studio's accounts and total */
const extraBox = $('#studioExtra');
if (extraBox) {
  const show = () => {
    const n = extraSeats(), b = billing();
    const total = STUDIO_PRICE[b] + n * SEAT_PRICE[b];
    $('#studioSeats').textContent = String(5 + n);
    $('#studioTotal').textContent = `$${total} a ${b === 'yearly' ? 'year' : 'month'}`;
  };
  for (const el of [extraBox, $('#billMonthly'), $('#billYearly')]) el?.addEventListener('input', show);
  for (const el of $$('[data-extra-step]')) el.addEventListener('click', () => { extraBox.value = String(Math.max(0, Math.min(95, extraSeats() + Number(el.dataset.extraStep)))); show(); });
  show();
}

/* ---------------------------------------------------------------- the header: who is signed in */
const who = $('#whoChip');
if (who) {
  onAuthStateChanged(auth, (u) => {
    who.hidden = false;
    who.textContent = u ? (u.email || 'Signed in') : 'Sign in';
    who.href = 'account.html';
  });
}

/* ---------------------------------------------------------------- account.html */
const acct = $('#acct');
if (acct) {
  const out = $('#acctOut');
  const render = async (u) => {
    if (!u) {
      out.innerHTML = `<p class="lede" style="margin:0 0 16px">Sign in with the Google account you use in Cadence.</p>
        <button class="btn btn-primary" id="acctSignIn" type="button">Sign in with Google</button>`;
      $('#acctSignIn').addEventListener('click', () => signIn().catch((e) => flash($('#acctStatus'), esc(e.message), 'note-warn')));
      return;
    }
    out.innerHTML = `<p class="small muted" style="margin:0 0 8px">Signed in as <strong>${esc(u.email)}</strong></p><p>Checking your plan…</p>`;
    try {
      const m = await me();
      const paid = m.tier && m.tier !== 'free' && m.tier !== 'trial';
      const when = m.paid_until ? new Date(m.paid_until).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
      if (m.tier === 'trial' || m.tier === 'free') {
        const left = m.tier === 'trial' ? Math.max(0, Math.ceil((Date.parse(m.trial_until) - Date.now()) / 86400000)) : 0;
        out.innerHTML = `<p class="small muted" style="margin:0 0 8px">Signed in as <strong>${esc(m.email)}</strong></p>
          <h2 style="margin:0 0 6px">${m.tier === 'trial' ? `Your free week: ${left} day${left === 1 ? '' : 's'} left` : m.ended ? `Your ${esc(TIER_NAMES[m.ended.tier] || m.ended.tier)} plan ended` : m.left_team ? 'You are no longer on a Studio team' : (m.trial_used ? 'Your free week is over' : 'No plan yet')}</h2>
          <p class="muted" style="margin:0 0 18px">${m.tier === 'trial' ? 'Cadence works fully until then. Keep it with the app ($8 once) or a plan.'
            : m.ended ? `${m.ended.at ? `It ended on ${esc(dateText(m.ended.at))}. ` : ''}Your projects are all still on your PC, exactly as you left them. Take it again and everything opens as before${m.ended.tier === 'studio' ? ', with your team as you left it' : ''}.`
            : m.left_team ? `${esc(m.left_team.owner_hint)} took this account off their Studio team${m.left_team.at ? ` on ${esc(dateText(m.left_team.at))}` : ''}. Your projects are all still on your PC. Ask them to put you back, or choose a plan of your own.`
            : m.trial_used ? 'Your projects are safe on your PC. Buy Cadence or a plan and they open again.' : 'Open Cadence and sign in with this account: your free week starts there.'}</p>
          <div class="actions" style="display:flex;gap:10px;flex-wrap:wrap">
            <a class="btn btn-primary" href="pricing.html">See the prices</a>
            <button class="btn btn-ghost" id="acctOutBtn" type="button">Sign out</button>
          </div>`;
        $('#acctOutBtn').addEventListener('click', () => signOutNow());
        return;
      }
      out.innerHTML = `<p class="small muted" style="margin:0 0 8px">Signed in as <strong>${esc(m.email)}</strong></p>
        <h2 style="margin:0 0 6px">${esc(TIER_NAMES[m.tier] || m.tier)}</h2>
        <p class="muted" style="margin:0 0 18px">${paid ? (m.plan ? esc(PLAN_NAMES[m.plan] || m.plan) + '. ' : '') + (when ? (m.renews ? 'Renews on ' : 'Ends on ') + esc(when) + '.' : 'Nothing to renew, ever.') : 'The whole animator is yours, free. Pro adds the VFX simulation pack, procedural export and every new Pro tool.'}</p>
        <div class="actions" style="display:flex;gap:10px;flex-wrap:wrap">
          ${paid && !m.member && m.renews === false && m.paid_until ? '<button class="btn btn-primary" id="acctKeep" type="button">Keep my plan</button>' : ''}
          ${paid && m.tier !== 'founder' && (!m.member || (m.double || []).length) ? '<button class="btn btn-ghost" id="acctManage" type="button">Manage plan</button>' : ''}
          ${!paid ? '<a class="btn btn-primary" href="pricing.html">See the plans</a>' : ''}
          <button class="btn btn-ghost" id="acctOutBtn" type="button">Sign out</button>
        </div>
        ${paid && !m.member && m.renews === false && when ? `<p class="small muted" style="margin-top:14px">It stops on ${esc(when)}. Changed your mind? "Keep my plan" before then and nothing changes: no new payment today.</p>` : ''}
        ${m.member ? `<p class="small muted" style="margin-top:14px">You are in a Studio team${m.team_owner ? ` (paid by ${esc(m.team_owner)})` : ''}.</p>` : ''}
        ${(m.double || []).map((d, i) => `<div class="note note-warn" style="margin-top:14px"><div>You also pay for <strong>${esc(TIER_NAMES[d.tier] || d.tier)}</strong>, which your ${esc(TIER_NAMES[m.tier] || m.tier)} already includes. <button class="btn btn-ghost btn-sm" type="button" data-stop="${i}">Stop paying for ${esc(TIER_NAMES[d.tier] || d.tier)}</button><br><span class="small muted">It keeps running until the end of what is paid${d.paid_until ? ` (${esc(dateText(d.paid_until))})` : ''}, then stops. Nothing is charged.</span></div></div>`).join('')}
        <div id="teamBox"></div>
        <p class="small muted" style="margin-top:18px">In Cadence: open <em>Account</em> (top right) and sign in with this same Google account. Your plan follows you, on any PC.</p>`;
      $('#acctOutBtn').addEventListener('click', () => signOutNow());
      if (m.tier === 'studio' && !m.member) team($('#teamBox'), m);
      $('#acctKeep')?.addEventListener('click', async () => {
        try { await api('POST', '/plan/renew'); flash($('#acctStatus'), 'Your plan renews again. Nothing was charged today.', 'note-ok'); render(u); }
        catch (e) { flash($('#acctStatus'), esc(e.message), 'note-warn'); }
      });
      for (const b of $$('[data-stop]')) b.addEventListener('click', async () => {
        const d = m.double[Number(b.dataset.stop)];
        try { await api('POST', '/plan/cancel', { subscription: d.subscription }); flash($('#acctStatus'), `${esc(TIER_NAMES[d.tier] || d.tier)} stops at the end of what is paid. You will not pay twice.`, 'note-ok'); render(u); }
        catch (e) { flash($('#acctStatus'), esc(e.message), 'note-warn'); }
      });
      $('#acctManage')?.addEventListener('click', async () => {
        try { const { url } = await api('POST', '/portal'); location.href = url; }
        catch (e) { flash($('#acctStatus'), esc(e.message), 'note-warn'); }
      });
    } catch (e) {
      out.innerHTML += '';
      flash($('#acctStatus'), '<strong>Could not check your plan right now.</strong> ' + esc(e.message), 'note-warn');
    }
  };
  onAuthStateChanged(auth, render);
}

/* ---------------------------------------------------------------- account.html: a Studio owner's team */
// 2026-12-04: the owner must never pay for someone no longer on the team, and must be able to put someone
// back. The plan has exactly the places the team uses (5 included): taking someone off takes their place off the
// next bill; putting them back (or anyone else) this month is free; a place past what is paid asks first.
const dateText = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : ''; };
async function team(box, m) {
  box.innerHTML = '<h3 style="margin:22px 0 6px">Your team</h3><p class="muted">Loading…</p>';
  let t;
  try { t = await api('GET', '/team'); } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
  const money = (cents) => (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));
  const draw = () => {
    const people = t.members.length + 1;
    const until = t.paid_until ? dateText(t.paid_until) : '';
    const freeNow = t.fixed ? t.seats - people : t.paid_places - people; // places paid this period nobody uses
    const per = t.each ? `$${money(t.each)} a ${t.interval || 'month'}` : '';
    box.innerHTML = `<h3 style="margin:22px 0 6px">Your team: ${people} ${people === 1 ? 'person' : 'people'}</h3>
      <p class="small muted" style="margin:0 0 10px">You, plus everyone below. Each signs in to Cadence with their own Google account and keeps their own projects.
        ${t.fixed ? `This plan covers ${t.seats} accounts.` : `The plan includes ${t.included} people; each one more is ${esc(per)}. ${t.renews && until ? `Your next bill, on ${esc(until)}, is for the ${Math.max(t.included, people)} places the team uses.` : ''}${freeNow > 0 && until ? ` ${freeNow} place${freeNow === 1 ? ' is' : 's are'} paid until ${esc(until)} and free to fill.` : ''}`}</p>
      <ul class="team-list" style="list-style:none;padding:0;margin:0 0 10px;display:grid;gap:6px">${t.members.map((e, i) => `<li style="display:flex;gap:8px;align-items:center"><span style="flex:1">${esc(e)}</span><button class="btn btn-ghost btn-sm" type="button" data-rm="${i}">Take off</button></li>`).join('')}</ul>
      <form id="teamAdd" style="display:flex;gap:8px;flex-wrap:wrap"><input type="email" required placeholder="friend@example.com" aria-label="Their Google email" style="flex:1;min-width:200px"><button class="btn btn-primary btn-sm" type="submit">Add</button></form>
      <div id="teamAsk"></div>
      ${t.removed.length ? `<h4 style="margin:18px 0 6px">Taken off</h4>
        <p class="small muted" style="margin:0 0 8px">They lost Studio when you took them off, and their projects stayed on their own PC. Put someone back whenever you like${freeNow > 0 ? ': this month it costs nothing' : ''}.</p>
        <ul style="list-style:none;padding:0;margin:0;display:grid;gap:6px">${t.removed.map((r, i) => `<li style="display:flex;gap:8px;align-items:center"><span style="flex:1">${esc(r.email)} <span class="small muted">· ${esc(dateText(r.at))}</span></span><button class="btn btn-ghost btn-sm" type="button" data-back="${i}">Put back</button></li>`).join('')}</ul>` : ''}`;
    for (const b of $$('[data-rm]', box)) b.addEventListener('click', () => save(t.members.filter((_, i) => i !== Number(b.dataset.rm)), `${t.members[Number(b.dataset.rm)]} is off the team: they lost Studio now, and you stop paying for their place from your next bill.`));
    for (const b of $$('[data-back]', box)) b.addEventListener('click', () => save([...t.members, t.removed[Number(b.dataset.back)].email], 'Put back: they have Studio again.'));
    $('#teamAdd', box).addEventListener('submit', (e) => { e.preventDefault(); const v = $('input', e.target).value.trim(); if (v) save([...t.members, v], 'Added. They sign in to Cadence with that Google account.'); });
  };
  // a place past what is paid costs money: say how much, and only then add
  const ask = (members, done, need) => {
    const per = need.each ? `$${money(need.each)} a ${need.interval || 'month'}` : 'the price of a place';
    $('#teamAsk', box).innerHTML = `<div class="note" style="margin-top:12px"><div>That needs <strong>${need.more} more place${need.more === 1 ? '' : 's'}</strong> on your plan: ${esc(per)} each. For the rest of this ${esc(need.interval || 'month')}, only the days left go on your next bill.
      <div style="display:flex;gap:8px;margin-top:10px"><button class="btn btn-primary btn-sm" type="button" id="askYes">Add and pay</button><button class="btn btn-ghost btn-sm" type="button" id="askNo">Not now</button></div></div></div>`;
    $('#askYes', box).addEventListener('click', () => save(members, done, true));
    $('#askNo', box).addEventListener('click', () => { $('#teamAsk', box).innerHTML = ''; });
  };
  const save = async (members, done, confirm = false) => {
    try {
      t = await api('POST', '/team', { members, confirm });
      draw();
      flash($('#acctStatus'), t.warning ? esc(t.warning) : esc(done), t.warning ? 'note-warn' : 'note-ok');
    } catch (e) {
      if (e.status === 402 && e.body?.needs_confirm) return ask(members, done, e.body);
      flash($('#acctStatus'), esc(e.message), 'note-warn');
    }
  };
  draw();
}

/* ---------------------------------------------------------------- thanks.html (Stripe sends people back here) */
const thanks = $('#thanksAcct');
if (thanks) {
  ready.then(async (u) => {
    if (!u) { thanks.innerHTML = '<p>Payment received. <a href="account.html">Sign in to see your plan</a> with the Google account you bought with.</p>'; return; }
    for (let i = 0; i < 8; i++) {
      try {
        const m = await me();
        if (m.tier && m.tier !== 'free' && m.tier !== 'trial') {
          thanks.innerHTML = `<h2 style="margin:0 0 8px">You have ${esc(TIER_NAMES[m.tier])}.</h2><p>It is on your account <strong>${esc(m.email)}</strong>. In Cadence, open <em>Account</em> (top right) and sign in with the same Google account; the Pro tools switch on at once.</p>`;
          return;
        }
      } catch (_) { }
      await new Promise((r) => setTimeout(r, 2500));
    }
    thanks.innerHTML = `<p>Your payment went through, but the plan has not shown up yet. Reload this page in a minute. If it still is not there, write to <a href="mailto:help@corvexsa.com">help@corvexsa.com</a> with your Stripe receipt.</p>`;
  });
}

/* ---------------------------------------------------------------- signin.html: hand the sign-in to the app
   The app opens  signin.html?c=<code>#k=<key>. We sign in, encrypt the Firebase refresh token with the
   key (AES-GCM; the key is in the URL fragment, which browsers never send to any server) and drop the
   ciphertext at the API under the code. The app picks it up and decrypts it. */
const appLink = $('#appLink');
if (appLink) {
  const q = new URLSearchParams(location.search);
  const code = (q.get('c') || '').toUpperCase();
  const keyB64 = new URLSearchParams(location.hash.slice(1)).get('k') || '';
  const status = $('#appLinkStatus');
  const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  async function handOver(u) {
    const key = await crypto.subtle.importKey('raw', fromB64u(keyB64), 'AES-GCM', false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(JSON.stringify({ refreshToken: u.refreshToken, email: u.email, uid: u.uid }));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
    await api('POST', '/link', { c: code, data: b64u(iv) + '.' + b64u(ct) }, false);
    appLink.innerHTML = `<h2 style="margin:0 0 8px">You are signed in.</h2><p>Go back to Cadence: it shows <strong>${esc(u.email)}</strong> in a few seconds. You can close this tab.</p>`;
  }
  if (!/^[A-Z2-9]{20,64}$/.test(code) || !keyB64) {
    appLink.innerHTML = '<p>Open this page from Cadence (<em>Account</em>, top right, then <em>Sign in with Google</em>).</p>';
  } else {
    const btn = $('#appLinkBtn');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try { await handOver(await signIn()); }
      catch (e) { btn.disabled = false; flash(status, esc(e.message), 'note-warn'); }
    });
  }
}

/* ---------------------------------------------------------------- parents.html: pay for a child's request */
const ask = $('#askPay');
if (ask && API) {
  const q = new URLSearchParams(location.search);
  const c = q.get('c');
  if (c) {
    fetch(API + '/ask?c=' + encodeURIComponent(c)).then((r) => r.json().then((j) => ({ ok: r.ok, j }))).then(({ ok, j }) => {
      if (!ok) { ask.innerHTML = `<p>${esc(j.error || 'This request has expired.')}</p>`; return; }
      ask.hidden = false;
      const seats = j.plan && j.plan.startsWith('studio') ? ` with ${5 + (j.extra_seats || 0)} accounts` : '';
      ask.innerHTML = `<p style="margin:0 0 10px">Your child (<strong>${esc(j.email_hint)}</strong>) asked for <strong>${esc(PLAN_NAMES[j.plan] || j.plan)}${seats}</strong>.</p>
        <button class="btn btn-primary" type="button" id="askPayBtn">Pay for it with Stripe</button>
        <p class="small muted" style="margin-top:10px">Your card and email go to Stripe only. The plan appears on your child&rsquo;s account by itself.</p>`;
      $('#askPayBtn').addEventListener('click', async () => {
        try { const r = await api('POST', '/ask/checkout', { c }, false); location.href = r.url; }
        catch (e) { flash($('#askStatus'), esc(e.message), 'note-warn'); }
      });
    }).catch(() => { });
  }
}
