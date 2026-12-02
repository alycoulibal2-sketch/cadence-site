/* ==========================================================================
   Cadence Studio (2026-12-02): the owner's dashboard, laid out like YouTube Studio.
   Data: cadence-api GET /studio (services/cadence-api/src/studio.js in the remake repo), answered only to the
   owner's Google accounts. Refreshed every 30 seconds while the page is open ("Updating live").
   Opening this page also stops the site's visit counter for this browser (localStorage 'cadence-stats-me'),
   so the owner's own visits never count.
   ========================================================================== */
import { initializeApp } from './vendor/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, browserLocalPersistence, setPersistence } from './vendor/firebase-auth.js';

const CFG = window.CADENCE_CONFIG || {};
const API = String(CFG.API || '').replace(/\/+$/, '');
const auth = getAuth(initializeApp(CFG.FIREBASE));
setPersistence(auth, browserLocalPersistence).catch(() => { });

const RELEASE = '2026-11-28', COUNTER_START = '2026-10-02', REFRESH_MS = 30000;
const $ = (s, r) => (r || document).querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (d, n) => iso(Date.parse(d + 'T00:00:00Z') + n * 86400000);
const int = (n) => (n == null ? '—' : Math.round(n).toLocaleString('en-US'));
const usd = (n) => (n == null ? '—' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const usd0 = (n) => (n == null ? '—' : '$' + Number(n).toLocaleString('en-US', Number.isInteger(+n) || n >= 100 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
function dur(s) {
  s = Math.round(s || 0);
  if (s < 60) return s + ' s';
  if (s < 3600) return Math.floor(s / 60) + ' min' + (s % 60 && s < 600 ? ' ' + (s % 60) + ' s' : '');
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h + ' h' + (m ? ' ' + m + ' min' : '');
}
const dayName = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const regionName = (() => { try { const dn = new Intl.DisplayNames(['en'], { type: 'region' }); return (c) => (c && c !== '??' ? dn.of(c) : 'Unknown'); } catch { return (c) => c; } })();
const flag = (c) => (c && /^[A-Z]{2}$/.test(c) ? String.fromCodePoint(...[...c].map((ch) => 0x1f1a5 + ch.charCodeAt(0))) : '🌐');
const PLAN_NICE = { app: 'The app ($8)', pro: 'Pro', studio: 'Studio', 'pro-monthly': 'Pro monthly', 'pro-yearly': 'Pro yearly', 'studio-monthly': 'Studio monthly', 'studio-yearly': 'Studio yearly', founders: 'Founders' };
const TIER_NICE = { none: 'Not signed in', trial: 'In the free week', locked: 'Free week over, not bought', app: 'Bought the app', pro: 'Pro', studio: 'Studio', founder: 'Founder', '?': 'Unknown' };
const FEATURE_NICE = { save: 'Saved a project', 'open-project': 'Opened a project', 'new-project': 'New project', 'export-studio': 'Sent to Roblox Studio', 'import-studio': 'Took from Roblox Studio',
  'export-file': 'Exported a file', cutscene: 'Cutscene export', 'import-effect': 'Imported an effect', 'import-animation': 'Imported an animation', 'add-rig': 'Added a character',
  'add-camera': 'Added a camera', 'add-prop': 'Added a prop', key: 'Keyframes made', undo: 'Undo', play: 'Pressed play', 'sign-in': 'Signed in', checkout: 'Opened checkout',
  'host-together': 'Hosted a live session', 'join-together': 'Joined a live session', library: 'Used the library', layers: 'Used layers', physics: 'Used physics', sound: 'Added a sound',
  'reference-video': 'Reference video', theme: 'Changed the theme', 'plugin-install': 'Installed the Studio plugin' };

// ---------------------------------------------------------------- state
let user = null, data = null, view = 'dashboard', tab = 'overview', metricKey = { overview: 'visits', reach: 'visits', engagement: 'app_people', audience: 'visits', revenue: 'revenue_usd' };
let rangeSel = 'release', timer = null, lastError = null;

function rangeDates() {
  const to = iso(Date.now());
  if (rangeSel === 'release') return { from: RELEASE, to };
  if (rangeSel === 'life') return { from: COUNTER_START, to };
  return { from: addDays(to, -(Number(rangeSel) - 1)), to };
}
function rangeWords() {
  const n = data?.range?.days || 0;
  return { release: 'since 1.0 came out', life: 'since the counter started', 7: 'in the last 7 days', 28: 'in the last 28 days', 90: 'in the last 90 days' }[rangeSel] + (n ? '' : '');
}

// ---------------------------------------------------------------- the metrics (one per tab, like YouTube Studio's)
const sumDaily = (rows, f) => rows.reduce((s, r) => s + (r[f] || 0), 0);
const METRICS = {
  visits:          { label: 'Website visits', field: 'visits', fmt: int },
  avg_visit:       { label: 'Average visit', field: 'avg_visit', fmt: dur, avg: ['visit_seconds', 'visits'] },
  download_clicks: { label: 'Download clicks', field: 'download_clicks', fmt: int },
  buy_clicks:      { label: 'Buy clicks', field: 'buy_clicks', fmt: int },
  downloads:       { label: 'Downloads (GitHub)', field: 'downloads', fmt: int },
  app_people:      { label: 'People in the app', field: 'app_people', fmt: int, total: (t) => t.app_people },
  app_seconds:     { label: 'Time in the app', field: 'app_seconds', fmt: dur },
  app_opens:       { label: 'App opens', field: 'app_opens', fmt: int },
  new_installs:    { label: 'New installs', field: 'new_installs', fmt: int },
  trials:          { label: 'Free weeks started', field: 'trials', fmt: int },
  payments:        { label: 'Payments', field: 'payments', fmt: int },
  revenue_usd:     { label: 'Earnings', field: 'revenue_usd', fmt: usd0 },
  net_usd:         { label: 'After Stripe fees', field: 'net_usd', fmt: usd0 },
};
const TAB_METRICS = {
  overview: ['visits', 'downloads', 'app_people', 'revenue_usd'],
  reach: ['visits', 'avg_visit', 'download_clicks', 'buy_clicks'],
  engagement: ['app_people', 'app_seconds', 'app_opens', 'new_installs'],
  audience: ['visits', 'app_people', 'trials', 'payments'],
  revenue: ['revenue_usd', 'net_usd', 'payments', 'trials'],
};
function split() {
  const from = data.range.from;
  const cur = data.daily.filter((r) => r.day >= from), prev = data.daily.filter((r) => r.day < from);
  for (const rows of [cur, prev]) for (const r of rows) r.avg_visit = r.visits ? r.visit_seconds / r.visits : 0;
  return { cur, prev };
}
function metricValue(key, rows, isCur) {
  const m = METRICS[key];
  if (m.avg) { const a = sumDaily(rows, m.avg[0]), b = sumDaily(rows, m.avg[1]); return b ? a / b : 0; }
  if (m.total && isCur) return m.total(data.totals);
  return sumDaily(rows, m.field);
}
function delta(cur, prev, key) {
  const m = METRICS[key];
  const a = m.total ? sumDaily(split().cur, m.field) : cur, b = m.total ? sumDaily(split().prev, m.field) : prev;
  if (!b && !a) return '<span class="delta">no change</span>';
  if (!b) return '<span class="delta up"><b>▲ new</b> vs the period before</span>';
  const pc = Math.round(((a - b) / b) * 100);
  if (pc === 0) return '<span class="delta">about the same as before</span>';
  return `<span class="delta ${pc > 0 ? 'up' : 'down'}"><b>${pc > 0 ? '▲' : '▼'} ${Math.abs(pc)}%</b> vs the ${data.range.days} days before</span>`;
}

// ---------------------------------------------------------------- charts (SVG, hover = crosshair + tooltip)
function lineChart(el, cur, prev, key) {
  const m = METRICS[key];
  const W = Math.max(320, el.clientWidth || 800), H = 260, L = 44, R = 12, T = 12, B = 28;
  const vals = cur.map((r) => r[m.field]), pvals = prev.map((r) => r[m.field]);
  const max = Math.max(1, ...vals.filter((v) => v != null), ...pvals.filter((v) => v != null));
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); for (const f of [1, 2, 2.5, 5, 10]) if (f * p >= max) return f * p; return 10 * p; })();
  const n = cur.length, x = (i) => L + (n <= 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1)), y = (v) => T + (H - T - B) * (1 - v / nice);
  const path = (arr) => { let d = '', on = false; arr.forEach((v, i) => { if (v == null) { on = false; return; } d += (on ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1); on = true; }); return d; };
  const ticks = [0, nice / 2, nice];
  const labelEvery = Math.max(1, Math.ceil(n / Math.floor((W - L - R) / 70)));
  const area = (() => { const pts = vals.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean); if (pts.length < 2) return ''; return `M${pts[0][0]},${y(0)}` + pts.map((p) => `L${p[0]},${p[1]}`).join('') + `L${pts[pts.length - 1][0]},${y(0)}Z`; })();
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(m.label)} per day">
    <g class="grid">${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}</g>
    ${ticks.map((t) => `<text class="ax" x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${esc(m.fmt === usd0 ? '$' + (+t.toFixed(2)) : m.fmt === dur ? dur(t) : int(t))}</text>`).join('')}
    ${cur.map((r, i) => (i % labelEvery === 0 || i === n - 1 ? `<text class="ax" x="${x(i)}" y="${H - 8}" text-anchor="middle">${dayName(r.day)}</text>` : '')).join('')}
    <line class="base" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>
    ${area ? `<path d="${area}" fill="var(--series-1-soft)"/>` : ''}
    <path d="${path(pvals)}" fill="none" stroke="var(--prev)" stroke-width="1.5" stroke-dasharray="4 4"/>
    <path d="${path(vals)}" fill="none" stroke="var(--series-1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${n <= 45 ? vals.map((v, i) => (v == null ? '' : `<circle cx="${x(i)}" cy="${y(v)}" r="${n <= 14 ? 4 : 2.5}" fill="var(--series-1)" stroke="var(--surface-1)" stroke-width="2"/>`)).join('') : ''}
    <line id="xh" x1="0" x2="0" y1="${T}" y2="${y(0)}" stroke="var(--text-tertiary)" stroke-width="1" visibility="hidden"/>
    <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" id="hit"/>
  </svg><div class="tip"></div>
  <div class="legend"><span><i></i>${esc(dayName(cur[0]?.day || ''))} – ${esc(dayName(cur[n - 1]?.day || ''))}</span><span><i class="prev"></i>The ${n} days before</span></div>`;
  const svg = el.querySelector('svg'), tip = el.querySelector('.tip'), xh = el.querySelector('#xh');
  el.querySelector('#hit').addEventListener('mousemove', (e) => {
    const b = svg.getBoundingClientRect(), px = ((e.clientX - b.left) / b.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1))));
    xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.setAttribute('visibility', 'visible');
    const v = vals[i], pv = pvals[i];
    tip.innerHTML = `<span>${esc(dayName(cur[i].day))}</span><b>${esc(v == null ? 'not counted yet' : m.fmt(v))}</b>${pv != null && prev[i] ? `<span>${esc(dayName(prev[i].day))}: ${esc(m.fmt(pv))}</span>` : ''}`;
    tip.style.display = 'block';
    const left = (x(i) / W) * b.width;
    tip.style.left = Math.min(b.width - tip.offsetWidth, Math.max(0, left + 12)) + 'px';
    tip.style.top = ((y(v || 0) / H) * b.height - 54) + 'px';
  });
  el.querySelector('#hit').addEventListener('mouseleave', () => { tip.style.display = 'none'; xh.setAttribute('visibility', 'hidden'); });
}

function hourBars(el, rows, label) {
  // 48 bars, one per hour, oldest left (YouTube's realtime card)
  const map = Object.fromEntries((rows || []).map((r) => [r.hour, r.n]));
  const hours = [];
  const now = new Date(); now.setUTCMinutes(0, 0, 0);
  for (let i = 47; i >= 0; i--) { const d = new Date(now.getTime() - i * 3600000); const k = d.toISOString().slice(0, 13).replace('T', ' '); hours.push({ k, d, n: map[k] || 0 }); }
  const W = 300, H = 64, gap = 2, bw = (W - gap * 47) / 48, max = Math.max(1, ...hours.map((h) => h.n));
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(label)}">${hours.map((h, i) => {
    const bh = h.n ? Math.max(3, (h.n / max) * (H - 4)) : 1.5;
    return `<rect x="${i * (bw + gap)}" y="${H - bh}" width="${bw}" height="${bh}" rx="${Math.min(2, bw / 2)}" fill="${h.n ? 'var(--series-1)' : 'var(--line)'}" data-i="${i}"/>`;
  }).join('')}<rect x="0" y="0" width="${W}" height="${H}" fill="transparent" class="hit"/></svg><div class="tip"></div>`;
  const svg = el.querySelector('svg'), tip = el.querySelector('.tip');
  svg.querySelector('.hit').addEventListener('mousemove', (e) => {
    const b = svg.getBoundingClientRect(), i = Math.max(0, Math.min(47, Math.floor(((e.clientX - b.left) / b.width) * 48)));
    const h = hours[i];
    tip.innerHTML = `<span>${esc(h.d.toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }))}</span><b>${int(h.n)}</b>`;
    tip.style.display = 'block';
    tip.style.left = Math.min(b.width - tip.offsetWidth, Math.max(0, (i / 48) * b.width - 30)) + 'px';
    tip.style.top = '-48px';
  });
  svg.querySelector('.hit').addEventListener('mouseleave', () => { tip.style.display = 'none'; });
}

function rows(list, { name = (r) => r.name, value = (r) => r.n, fmt = int, extra = null, emptyText = 'Nothing yet.' } = {}) {
  if (!list || !list.length) return `<div class="empty">${esc(emptyText)}</div>`;
  const max = Math.max(1, ...list.map(value));
  return `<div class="rows">${list.map((r) => `<div class="row" title="${esc(name(r))}: ${esc(fmt(value(r)))}"><span class="nm">${name(r)}${extra ? `<span class="ex">${extra(r)}</span>` : ''}</span><span class="n num">${esc(fmt(value(r)))}</span><i class="bar" style="width:calc(${((value(r) / max) * 100).toFixed(1)}% - 16px)"></i></div>`).join('')}</div>`;
}
const country = (r) => esc(regionName(r.name));
const people = (n) => `${int(n)} ${n === 1 ? 'person' : 'people'}`;

// ---------------------------------------------------------------- the cards
function bigCard(t) {
  const { cur, prev } = split();
  const keys = TAB_METRICS[t];
  if (!keys.includes(metricKey[t])) metricKey[t] = keys[0];
  const html = `<div class="card"><div class="metrics">${keys.map((k) => {
    const cv = metricValue(k, cur, true), pv = metricValue(k, prev, false);
    return `<button class="metric ${k === metricKey[t] ? 'on' : ''}" data-metric="${k}"><span class="k">${esc(METRICS[k].label)}</span><span class="v num">${esc(METRICS[k].fmt(cv))}</span>${delta(cv, pv, k)}</button>`;
  }).join('')}</div><div class="chart" id="bigChart"></div></div>`;
  return html;
}
let bigRO = null;
function drawBig(t) {
  const el = $('#bigChart');
  if (!el) return;
  const draw = () => { const { cur, prev } = split(); lineChart(el, cur, prev, metricKey[t]); };
  draw();
  // drawn once the card has its real width: the first draw can come before the grid has laid out
  if (bigRO) bigRO.disconnect();
  let w = el.clientWidth;
  bigRO = new ResizeObserver(() => { if (Math.abs(el.clientWidth - w) > 4) { w = el.clientWidth; draw(); } });
  bigRO.observe(el);
}
function realtimeCard() {
  const rt = data.realtime;
  const web48 = (rt.web48 || []).reduce((s, r) => s + r.n, 0), app48 = (rt.app48 || []).reduce((s, r) => s + r.n, 0);
  return `<div class="card rt"><h2>Realtime</h2><p class="sub"><span class="live"><i></i>Updating live</span></p>
    <div class="big num">${int(rt.web_now)}</div><div class="lbl">on the website right now</div>
    <div class="big num" style="margin-top:10px">${int(rt.app_now)}</div><div class="lbl">in the app right now</div><hr>
    <div class="lbl"><b class="num" style="color:var(--text-primary)">${int(web48)}</b> website visits · last 48 hours</div>
    <div class="chart" id="rtWeb" style="margin-top:8px"></div>
    <div class="lbl" style="margin-top:14px"><b class="num" style="color:var(--text-primary)">${int(app48)}</b> app hours in use · last 48 hours</div>
    <div class="chart" id="rtApp" style="margin-top:8px"></div></div>`;
}
function drawRealtime() {
  if ($('#rtWeb')) hourBars($('#rtWeb'), data.realtime.web48, 'Website visits per hour');
  if ($('#rtApp')) hourBars($('#rtApp'), data.realtime.app48, 'App in use per hour');
}
function moneyTiles() {
  const lt = data.revenue.lifetime, subs = data.revenue.subscriptions;
  return `<div class="tiles">
    <div class="tile"><b class="num">${usd(lt.usd)}</b><span>Earned, all time (${int(lt.payments)} payment${lt.payments === 1 ? '' : 's'})</span></div>
    <div class="tile"><b class="num">${lt.net_usd ? usd(lt.net_usd) : '—'}</b><span>After Stripe's fees</span></div>
    <div class="tile"><b class="num">${lt.pending_net_usd ? usd(lt.pending_net_usd) : '$0.00'}</b><span>Still on its way (pending)</span></div>
    <div class="tile"><b class="num">${subs ? usd(subs.mrr_usd) : '—'}</b><span>Every month from plans (${subs ? int(subs.active) : '—'} active)</span></div></div>`;
}
function paymentsTable(list, limit, short) {
  const items = (list || []).slice(0, limit || 9999);
  if (!items.length) return '<div class="empty">No payments yet.</div>';
  const now = Date.now();
  if (short) return `<div class="rows">${items.map((p) => `<div class="row"><span class="nm">${esc(p.plan)}<span class="ex">${esc(regionName(p.country || '??'))} · ${esc(new Date(p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</span></span><span class="n num">${usd(p.usd)}<span class="ex">${p.net_usd != null ? 'you get ' + usd(p.net_usd) : ''}</span></span></div>`).join('')}</div>`;
  return `<div style="overflow-x:auto"><table><thead><tr><th>When</th><th>What</th><th>Country</th><th class="r">Paid</th><th class="r">Stripe fee</th><th class="r">You get</th><th>Status</th></tr></thead><tbody>${items.map((p) => {
    const st = p.disputed ? '<span class="pill bad">Disputed</span>' : p.refunded_usd ? `<span class="pill bad">Refunded ${usd(p.refunded_usd)}</span>` : p.available_on && p.available_on > now ? `<span class="pill wait">Pending · ${esc(new Date(p.available_on).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</span>` : '<span class="pill ok">Available</span>';
    return `<tr><td>${esc(new Date(p.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}</td><td>${esc(p.plan)}</td><td>${country({ name: p.country || '??' })}</td><td class="r num">${usd(p.usd)}</td><td class="r num">${p.fee_usd != null ? usd(p.fee_usd) : '—'}</td><td class="r num"><b>${p.net_usd != null ? usd(p.net_usd) : '—'}</b>${p.net_local ? `<br><span style="color:var(--text-tertiary)">${esc(p.net_local.currency)} ${esc(p.net_local.amount.toFixed(2))}</span>` : ''}</td><td>${st}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function funnelCard() {
  const f = data.reach.funnel;
  // a step not counted for the whole range (it started later) says so, and the next step compares with the
  // last step that WAS counted: reading "not counted" as 0 made "Downloaded 0%" then "Paid 100%"
  const cf = f.counted_from || {};
  const full = (k) => !cf[k] || data.range.from >= cf[k];
  const steps = [['Website visits', f.visits, true], ['Clicked download', f.download_clicks, true], ['Downloaded (GitHub)', f.downloads, full('downloads'), cf.downloads],
    ['Opened the app (new)', f.new_installs, full('new_installs'), cf.new_installs], ['Started the free week', f.trials, true], ['Paid', f.payments, true]];
  const max = Math.max(1, ...steps.filter((s) => s[2]).map((s) => s[1] || 0));
  let lastV = null;
  return `<div class="card funnel"><h2>From visit to buyer</h2><p class="sub">${esc(rangeWords())}. Each line is people who got that far.</p>${steps.map(([k, v, ok, since]) => {
    if (!ok) return `<div class="step"><span class="lb">${esc(k)}</span><div class="track"></div><span class="pc" title="This step is counted from ${esc(since ? dayName(since) : 'later')}">from ${esc(since ? dayName(since) : '—')}</span></div>`;
    const pc = lastV ? Math.round(((v || 0) / lastV) * 100) : null;
    lastV = v || 0;
    return `<div class="step"><span class="lb">${esc(k)}</span><div class="track"><div class="fill" style="width:${(((v || 0) / max) * 100).toFixed(1)}%"></div></div><span class="num"><b>${int(v || 0)}</b>${pc != null ? `<span class="pc">${pc}%</span>` : ''}</span></div>`;
  }).join('')}</div>`;
}
const card = (title, sub, body) => `<div class="card"><h2>${esc(title)}</h2>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}${body}</div>`;
const notes = () => (data.notes?.length ? `<ul class="notes">${data.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '');

// ---------------------------------------------------------------- the views
function renderDashboard() {
  const t = data.totals, last = data.revenue.payments[0];
  const { cur, prev } = split();
  const summary = ['visits', 'downloads', 'app_people', 'trials', 'revenue_usd'].map((k) => {
    const cv = metricValue(k, cur, true), pv = metricValue(k, prev, false);
    return `<div class="row"><span class="nm">${esc(METRICS[k].label)}</span><span class="n num">${esc(METRICS[k].fmt(cv))} <span class="ex">${delta(cv, pv, k).replace(/ vs the .* before/, '')}</span></span></div>`;
  }).join('');
  return `<h1>Your Cadence</h1><div class="grid g-dash">
    <div class="card"><h2>Money</h2><p class="sub">From Stripe: only Cadence payments, never your dad's business.</p>${moneyTiles()}
      ${last ? `<p class="sub" style="margin:14px 0 0">Latest: <b style="color:var(--text-primary)">${esc(last.plan)}</b>, ${usd(last.usd)} from ${country({ name: last.country || '??' })}, ${esc(new Date(last.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }))}</p>` : ''}
      <p style="margin:14px 0 0"><button class="btn" data-go="money">Open Money</button></p></div>
    <div class="card"><h2>Analytics summary</h2><p class="sub">${esc(rangeWords())}, compared with the ${data.range.days} days before</p><div class="rows">${summary}</div>
      <p style="margin:14px 0 0"><button class="btn" data-go="analytics">Go to analytics</button></p></div>
    ${realtimeCard()}
    ${card('Latest payments', 'Newest first', paymentsTable(data.revenue.payments, 5, true))}
    ${card('Where visits came from', rangeWords(), rows(data.reach.referrers.slice(0, 6), { name: (r) => esc(r.name) }))}
    ${card('Latest visits', 'The last 25 people on the website', `<div class="rows">${(data.recent_visits || []).slice(0, 8).map((v) => `<div class="row"><span class="nm">${esc(v.first_page || '/')}<span class="ex">${esc(regionName(v.country))} · ${esc(v.referrer || 'direct')} · ${esc(dur(v.seconds))}</span></span><span class="n num" style="font-weight:400;color:var(--text-secondary)">${esc(new Date(v.started * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</span></div>`).join('') || '<div class="empty">No visits yet.</div>'}</div>`)}
  </div>${notes()}`;
}
function renderAnalytics() {
  const tabs = [['overview', 'Overview'], ['reach', 'Reach'], ['engagement', 'The app'], ['audience', 'Audience'], ['revenue', 'Revenue']];
  let body = '';
  const r = data.reach, a = data.app;
  if (tab === 'overview') {
    body = `<div class="grid g-main">${bigCard('overview')}${realtimeCard()}</div><div class="grid g-cols" style="margin-top:16px">
      ${card('Top pages', 'First page of each visit', rows(r.pages, { name: (x) => esc(x.name), extra: (x) => `avg ${esc(dur(x.avg_seconds))}` }))}
      ${card('Traffic sources', 'Where visits came from', rows(r.referrers, { name: (x) => esc(x.name) }))}
      ${card('Top countries', 'Website visits', rows(r.countries.slice(0, 10), { name: country }))}</div>`;
  } else if (tab === 'reach') {
    body = `${bigCard('reach')}<div class="grid g-cols" style="margin-top:16px">${funnelCard()}
      ${card('Traffic sources', '', rows(r.referrers, { name: (x) => esc(x.name) }))}
      ${card('First pages', '', rows(r.pages, { name: (x) => esc(x.name), extra: (x) => `avg ${esc(dur(x.avg_seconds))}` }))}
      ${card('How long visits stay', '', rows(r.visit_length, { name: (x) => esc(x.name) }))}
      ${card('Buy buttons clicked', 'By plan', rows(r.buy_clicks, { name: (x) => esc(PLAN_NICE[x.name] || x.name), extra: (x) => people(x.people) }))}
      ${card('Download buttons clicked', '', rows(r.download_clicks, { name: (x) => esc(x.name === 'installer' ? 'Installer' : 'Portable'), extra: (x) => people(x.people) }))}
      ${card('Downloads on GitHub, all time', 'Every file of every release (counted by GitHub)', rows((data.downloads_all_time || []).filter((d) => d.asset !== 'latest.yml'), { name: (x) => `${esc(x.tag)} · ${esc(x.asset.replace(/^Cadence-Animator-/, ''))}`, value: (x) => x.count }))}</div>`;
  } else if (tab === 'engagement') {
    body = renderAppBody();
  } else if (tab === 'audience') {
    body = `${bigCard('audience')}<div class="grid g-cols" style="margin-top:16px">
      ${card('Website visitors by country', '', rows(r.countries, { name: country }))}
      ${card('App users by country', '', rows(a.countries, { name: country, emptyText: 'Starts with app 1.0.1.' }))}
      ${card('Buyers by country', '', rows(data.revenue.countries, { name: country, emptyText: 'No buyers in these dates.' }))}
      ${card('New and returning (app)', rangeWords(), `<div class="tiles"><div class="tile"><b class="num">${int(data.totals.app_people - data.totals.app_returning)}</b><span>Used it on one day</span></div><div class="tile"><b class="num">${int(data.totals.app_returning)}</b><span>Came back on another day</span></div></div>`)}</div>`;
  } else {
    body = renderMoneyBody(true);
  }
  return `<h1>Channel analytics</h1><div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>${body}${notes()}`;
}
function renderAppBody() {
  const a = data.app;
  return `${bigCard('engagement')}<div class="grid g-cols" style="margin-top:16px">
    ${card('What people do in the app', rangeWords(), rows(a.features, { name: (x) => esc(FEATURE_NICE[x.name] || x.name), extra: (x) => people(x.people), emptyText: 'Starts with app 1.0.1.' }))}
    ${card('Versions in use', '', rows(a.versions, { name: (x) => 'Cadence ' + esc(x.name), emptyText: 'Starts with app 1.0.1.' }))}
    ${card('Plans of the people using it', '', rows(a.plans, { name: (x) => esc(TIER_NICE[x.name] || x.name), emptyText: 'Starts with app 1.0.1.' }))}
    ${card('Countries', '', rows(a.countries, { name: country, emptyText: 'Starts with app 1.0.1.' }))}
    ${card('Coming back', rangeWords(), `<div class="tiles"><div class="tile"><b class="num">${int(data.totals.app_people)}</b><span>People in the app</span></div><div class="tile"><b class="num">${int(data.totals.app_returning)}</b><span>Came back another day</span></div><div class="tile"><b class="num">${data.totals.app_people ? esc(dur(data.totals.app_seconds / data.totals.app_people)) : '—'}</b><span>Time per person</span></div><div class="tile"><b class="num">${int(data.totals.update_checks)}</b><span>Update checks (installed copies)</span></div></div>`)}</div>`;
}
function renderMoneyBody(inAnalytics) {
  const rv = data.revenue, subs = rv.subscriptions;
  return `${bigCard('revenue')}<div class="grid g-cols" style="margin-top:16px">
    ${card('All time', '', moneyTiles())}
    ${card('Earnings by plan', rangeWords(), rows(rv.by_plan, { name: (x) => esc(x.name), value: (x) => x.usd, fmt: usd, extra: (x) => `${int(x.n)} payment${x.n === 1 ? '' : 's'}`, emptyText: 'No payments in these dates.' }))}
    ${card('Plans paying every month', subs ? `${int(subs.active)} active · ${int(subs.cancelling)} cancelling · ${int(subs.cancelled)} cancelled` : '', rows(subs?.by_plan || [], { name: (x) => esc(x.plan), emptyText: 'No Pro or Studio plans yet.' }))}
    ${card('Free weeks started', rangeWords(), `<div class="tiles"><div class="tile"><b class="num">${int(data.totals.trials)}</b><span>In these dates</span></div><div class="tile"><b class="num">${int(data.trials_all_time)}</b><span>All time</span></div><div class="tile"><b class="num">${data.totals.trials ? Math.round((data.totals.payments / data.totals.trials) * 100) + '%' : '—'}</b><span>Paid, per free week started</span></div></div>`)}
    </div>${inAnalytics ? '' : `<div style="margin-top:16px">${card('Payments', 'Newest first. Names and emails stay in Stripe.', paymentsTable(rv.payments, 25))}</div>`}`;
}
function render() {
  const main = $('#main');
  if (!data) { main.innerHTML = lastError ? `<p class="err">${esc(lastError)}</p>` : '<p class="sub">Loading…</p>'; return; }
  if (view === 'dashboard') main.innerHTML = renderDashboard();
  else if (view === 'analytics') main.innerHTML = renderAnalytics();
  else if (view === 'money') main.innerHTML = `<h1>Money</h1>${renderMoneyBody(false)}${notes()}`;
  else if (view === 'payments') main.innerHTML = `<h1>Payments</h1>${card('Every Cadence payment', 'From Stripe, newest first. Names and emails stay in Stripe.', paymentsTable(data.revenue.payments))}${notes()}`;
  else if (view === 'app') { tab = 'engagement'; main.innerHTML = `<h1>The app</h1>${renderAppBody()}${notes()}`; }
  const t = view === 'analytics' ? tab : view === 'money' ? 'revenue' : view === 'app' ? 'engagement' : null;
  if (t) drawBig(t);
  drawRealtime();
  if (lastError) main.insertAdjacentHTML('afterbegin', `<p class="err">${esc(lastError)} (showing the last numbers)</p>`);
}

// ---------------------------------------------------------------- loading
async function load(quiet) {
  const { from, to } = rangeDates();
  const live = $('#live'), liveTxt = $('#liveTxt');
  try {
    if (!API) throw new Error('The site has no Cadence API address (config.js).');
    const token = await user.getIdToken();
    const res = await fetch(`${API}/studio?from=${from}&to=${to}`, { headers: { Authorization: 'Bearer ' + token } });
    const j = await res.json().catch(() => ({}));
    if (res.status === 403) { stop(); showGate(`${user.email} is not the owner's account. Sign in with your own Google account.`, true); return; }
    // 404 means "no such door" only when the server says so; it also answers 404 to a sign-in it cannot read
    if (res.status === 404 && /not found/i.test(j.error || '')) throw new Error('The server does not have the Studio part yet (cadence-api needs one deploy).');
    if (!res.ok) { if (/sign.?in/i.test(j.error || '')) { stop(); await signOut(auth); showGate(j.error, false); return; } throw new Error(j.error || `Error ${res.status}`); }
    data = j; lastError = null;
    live.classList.remove('off');
    liveTxt.textContent = 'Updated ' + new Date().toLocaleTimeString('en-GB');
  } catch (e) {
    lastError = e.message || String(e);
    live.classList.add('off'); liveTxt.textContent = 'Not updating';
  }
  if (!quiet || view !== 'payments') render();
}
function start() { stop(); timer = setInterval(() => { if (document.visibilityState === 'visible') load(true); }, REFRESH_MS); }
function stop() { if (timer) clearInterval(timer); timer = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && user && data) load(true); });

function showGate(msg, signedIn) {
  $('#gate').hidden = false; $('#shell').hidden = true; $('#range').hidden = true;
  $('#gateMsg').innerHTML = msg ? `<span class="err">${esc(msg)}</span>` : '';
  $('#signin').textContent = signedIn ? 'Use another Google account' : 'Sign in with Google';
}
function showShell() {
  $('#gate').hidden = true; $('#shell').hidden = false; $('#range').hidden = false;
  const first = (user.displayName || user.email || 'A').trim()[0].toUpperCase();
  $('#av').innerHTML = user.photoURL ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer">` : esc(first);
  $('#meName').textContent = user.displayName || 'Your Cadence';
  $('#meSub').textContent = user.email || '';
  $('#who').innerHTML = `<button class="btn" id="out">Sign out</button>`;
  $('#out').onclick = () => { stop(); signOut(auth); };
}

// ---------------------------------------------------------------- wiring
$('#signin').onclick = async () => {
  try { if (auth.currentUser) await signOut(auth); const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await signInWithPopup(auth, p); }
  catch (e) { if (e?.code !== 'auth/popup-closed-by-user') $('#gateMsg').innerHTML = `<span class="err">${esc(e.message || e)}</span>`; }
};
$('#range').onchange = (e) => { rangeSel = e.target.value; data = null; render(); load(); };
$('#side').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-view]'); if (!b) return;
  view = b.dataset.view; for (const x of document.querySelectorAll('nav.side button')) x.classList.toggle('on', x === b);
  if (view === 'analytics' && tab === 'engagement') tab = 'overview';
  render(); window.scrollTo(0, 0);
});
$('#main').addEventListener('click', (e) => {
  const m = e.target.closest('[data-metric]');
  if (m) { const t = view === 'analytics' ? tab : view === 'money' ? 'revenue' : 'engagement'; metricKey[t] = m.dataset.metric; render(); return; }
  const tb = e.target.closest('[data-tab]');
  if (tb) { tab = tb.dataset.tab; render(); return; }
  const go = e.target.closest('[data-go]');
  if (go) { view = go.dataset.go; for (const x of document.querySelectorAll('nav.side button')) x.classList.toggle('on', x.dataset.view === view); render(); window.scrollTo(0, 0); }
});
let rz = null;
window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (data) render(); }, 150); });
$('#theme').onclick = () => {
  const now = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', now);
  try { localStorage.setItem('cadence-studio-theme', now); } catch { }
};
try { const t = localStorage.getItem('cadence-studio-theme'); if (t) document.documentElement.setAttribute('data-theme', t); } catch { }

onAuthStateChanged(auth, (u) => {
  user = u;
  if (!u) { stop(); data = null; showGate('', false); $('#live').classList.add('off'); $('#liveTxt').textContent = 'Not signed in'; return; }
  // the owner's own visits never count (assets/js/stats.js reads this)
  try { localStorage.setItem('cadence-stats-me', '1'); } catch { }
  showShell(); render(); load(); start();
});

// for the page's own test (test-output/studio-page-test): draw from a saved answer without signing in
window.__studioDraw = (j, opts = {}) => { data = j; user = user || { getIdToken: async () => '' }; if (opts.view) view = opts.view; if (opts.tab) tab = opts.tab; if (opts.range) rangeSel = opts.range; $('#gate').hidden = true; $('#shell').hidden = false; render(); };
