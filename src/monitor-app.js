// XTRIO Monitor: the live board for the people who watch the restaurants. Runs at /monitor and inside the Android app,
// where window.XtrioApp gives it the alarm for a locked phone. Data: server/monitor-app.js.
import '@fontsource-variable/manrope';
import './monitor-app.css';

const app = window.XtrioApp;
const REFRESH_MS = 5e3;
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(`mon.${k}`)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(`mon.${k}`, JSON.stringify(v)); } catch { /* private window */ } } };
const TABS = ['live', 'places', 'history', 'settings'];

let data = null; let tab = 'live'; let only = ''; let skew = 0; let okAt = 0; let timer = null; let known = null;
const now = () => Date.now() + skew;   // the server's clock, so a wrong phone clock doesn't matter

class Out extends Error {}
async function api(url, body) {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-XTRIO-Monitor': '1' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const j = await r.json().catch(() => null);
  if (r.status === 401) throw new Out('Enter your code.');
  if (!r.ok || !j) throw new Error(j?.error || 'XTRIO did not answer. Try again.');
  return j;
}
let toastTimer = null;
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500); }

/* ---------- words ---------- */
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const long = (m) => (m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : plural(Math.floor(m / 1440), 'day'));
const ago = (t) => { const m = Math.floor((now() - t) / 60e3); return m < 1 ? 'just now' : `${long(m)} ago`; };
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const time = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
const day = (t) => { const f = (x) => new Date(x).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' }); return f(t) === f(now()) ? 'Today' : f(t); };
const MODE = { delivery: 'Delivery', collection: 'Collection', table: 'Table' };
const STAGE = { new: 'Not accepted yet', cooking: 'Cooking', ready: 'Ready', out: 'On the way' };
const tel = (p) => String(p || '').replace(/[^\d+]/g, '');

/* ---------- how urgent is an order ---------- */
// bad = needs a person now, warn = getting close, ok = fine
function rate(o, r) {
  if (o.stage === 'new') { const w = (now() - o.since) / 60e3; return w >= r.limits.orderMin ? 'bad' : w >= r.limits.orderMin / 2 ? 'warn' : 'ok'; }
  if (o.late === null || (o.stage === 'ready' && o.mode !== 'delivery')) return 'ok';
  return o.late >= r.limits.lateMin ? 'bad' : o.late > 0 ? 'warn' : 'ok';
}
const LEVEL = { bad: 0, warn: 1, ok: 2 };
function allOrders() {
  return data.restaurants.filter((r) => !only || r.id === only).flatMap((r) => r.orders.map((o) => ({ ...o, r, how: rate(o, r) })))
    .sort((a, b) => LEVEL[a.how] - LEVEL[b.how] || (b.stage === 'new') - (a.stage === 'new') || (a.stage === 'new' ? a.since - b.since : (b.late ?? -9999) - (a.late ?? -9999)));
}

/* ---------- pieces ---------- */
const callBtns = (a, main) => `${tel(a.shop) ? `<a class="b ${main ? 'b--green' : ''}" href="tel:${esc(tel(a.shop))}">Call restaurant</a>` : ''}${tel(a.phone) ? `<a class="b ${main && !tel(a.shop) ? 'b--green' : ''}" href="tel:${esc(tel(a.phone))}">Call ${esc(a.owner ? a.owner.split(' ')[0] : 'owner')}</a>` : ''}`;
function alertCard(a) {
  return `<li class="alert alert--${a.level} ${a.seen ? 'is-seen' : ''}">
    <p class="alert__who">${esc(a.client)} <span>${esc(ago(a.at))}</span></p>
    <h3>${esc(a.title)}</h3><p>${esc(a.detail)}</p>
    ${a.seen ? `<p class="alert__on">${esc(a.who || 'Someone')} is on it since ${esc(time(a.seenAt))}</p>` : a.who && a.level === 'red' ? `<p class="alert__on">${esc(a.who)} was on it at ${esc(time(a.seenAt))}, but it is not solved</p>` : ''}
    <div class="acts">${callBtns(a, a.level === 'red' && !a.seen)}${a.seen ? '' : `<button type="button" class="b b--dark" data-seen="${esc(a.id)}">I'm on it</button>`}</div></li>`;
}
function timing(o) {
  if (o.stage === 'new') return `<b class="t" data-since="${o.since}">${clock(now() - o.since)}</b><small>waiting</small>`;
  if (o.stage === 'ready' && o.mode !== 'delivery') return '<b class="t">Ready</b><small>for the customer</small>';
  if (o.late === null) return `<b class="t">${esc(long(o.mins))}</b><small>since accepted</small>`;
  return o.late > 0 ? `<b class="t">${esc(long(o.late))}</b><small>late</small>` : `<b class="t">${o.late === 0 ? 'Now' : esc(long(-o.late))}</b><small>${o.late === 0 ? 'due' : 'left'}</small>`;
}
function stageText(o) {
  if (o.stage === 'new') return STAGE.new;
  if (o.stage === 'ready' && o.mode === 'delivery') return o.driver ? 'Ready, driver chosen' : 'Ready, no driver yet';
  return STAGE[o.stage];
}
const orderRow = (o) => `<li class="order order--${o.how}">
    <div class="order__main"><b>#${esc(o.id)}</b> <span>${esc(MODE[o.mode] || 'Order')}</span><small>${esc(o.r.name)}</small></div>
    <div class="order__stage">${esc(stageText(o))}${o.due ? `<small>Due ${esc(o.due)}</small>` : ''}</div>
    <div class="order__time">${timing(o)}</div>
    ${o.stage === 'new' ? `<i class="order__fill" data-from="${o.since}" data-limit="${o.r.limits.orderMin}" style="width:${fill(o.since, o.r.limits.orderMin)}%"></i>` : ''}</li>`;
const fill = (since, limit) => Math.min(100, Math.max(3, Math.round(((now() - since) / (limit * 60e3)) * 100)));

/* ---------- pages ---------- */
const PAGES = {
  live() {
    const list = allOrders(); const alerts = data.alerts.filter((a) => !only || a.clientId === only);
    const waiting = list.filter((o) => o.stage === 'new').length; const late = list.filter((o) => o.stage !== 'new' && o.how === 'bad').length;
    const quiet = data.restaurants.filter((r) => (!only || r.id === only) && !r.live && !r.paused);
    return `
      ${data.restaurants.length > 1 ? `<div class="pick" role="group" aria-label="Restaurant"><button type="button" data-only="" aria-pressed="${!only}">All restaurants</button>${data.restaurants.map((r) => `<button type="button" data-only="${esc(r.id)}" aria-pressed="${only === r.id}"><i class="dot dot--${r.level}"></i>${esc(r.name)}</button>`).join('')}</div>` : ''}
      ${app && data.alarm && data.alarm !== 'ok' ? `<div class="warnbar"><p><b>The alarm can't sound on this phone.</b> ${data.alarm === 'off' ? 'It is turned off or has lost its connection.' : 'A permission is missing or the sound is off.'}</p><button type="button" class="b" data-alarm>Fix it</button></div>` : ''}
      <dl class="sums">
        <div class="${waiting ? 'is-on' : ''}"><dt>Not accepted</dt><dd>${waiting}</dd></div>
        <div class="${late ? 'is-bad' : ''}"><dt>Late</dt><dd>${late}</dd></div>
        <div><dt>On time</dt><dd>${list.length - waiting - late}</dd></div>
      </dl>
      <div class="live">
        <section><h2>Needs you</h2>${alerts.length ? `<ul class="alerts">${alerts.map(alertCard).join('')}</ul>` : '<p class="calm">Nothing needs you right now.</p>'}</section>
        <section><h2>Live orders</h2>${list.length ? `<ul class="orders">${list.map(orderRow).join('')}</ul>` : `<p class="none">${data.restaurants.length ? 'No orders at the moment. New ones show here by themselves.' : 'No restaurant is connected yet. Connect one in the XTRIO admin, under Monitor.'}</p>`}
        ${quiet.length ? `<p class="none">Not reporting right now: ${esc(quiet.map((r) => r.name).join(', '))}.</p>` : ''}</section>
      </div>`;
  },
  places() {
    const yes = (v, a, b) => (v === null || v === undefined ? '–' : v ? a : `<span class="no">${b}</span>`);
    return `<h2 class="h">Restaurants</h2><ul class="places">${data.restaurants.map((r) => `<li class="place">
      <h3><i class="dot dot--${r.level}"></i>${esc(r.name)}</h3>
      <p class="place__sub">${r.paused ? 'Alerts are paused' : r.live ? (r.open ? (r.ordersOff ? 'Open, but online orders are switched off' : r.pausedTo ? `Open, online orders paused until ${esc(time(r.pausedTo))}` : 'Open now') : 'Closed now') : r.lastReport ? `Last report at ${esc(time(r.lastReport))}` : 'Waiting for the first report'}</p>
      <dl class="facts">
        <div><dt>Orders today</dt><dd>${r.today ? r.today.orders : '–'}</dd></div>
        <div><dt>Usually accepted in</dt><dd>${r.today?.accept != null ? clock(r.today.accept * 1000) : '–'}</dd></div>
        <div><dt>Cancelled today</dt><dd>${r.today ? r.today.cancelled : '–'}</dd></div>
        ${r.calls ? `<div><dt>Calls answered</dt><dd>${r.calls.answered} of ${r.calls.today}</dd></div>` : ''}
        <div><dt>Bookings waiting</dt><dd>${r.bookings ?? '–'}</dd></div>
        <div><dt>Website</dt><dd>${yes(r.siteOk, 'Working', 'Not answering')}</dd></div>
        ${r.printers?.length ? `<div><dt>Printer</dt><dd>${yes(!r.printers.some((p) => p.why || p.waiting), 'Working', 'Needs a look')}</dd></div>` : ''}
        <div><dt>Till</dt><dd>${yes(r.till, 'Connected', 'Not connected')}</dd></div>
      </dl>
      ${r.phones?.length ? `<ul class="phones">${r.phones.map((p) => `<li><i class="dot dot--${p.online ? (p.ok ? 'green' : 'amber') : 'off'}"></i>${esc(p.name)}<small>${p.online ? (p.ok ? 'can ring' : 'alerts blocked') : 'not connected'}${p.online && p.battery !== null ? `, ${p.battery}%` : ''}</small></li>`).join('')}</ul>` : ''}
      <div class="acts">${callBtns(r)}</div></li>`).join('') || '<li class="none">No restaurant is connected yet.</li>'}</ul>`;
  },
  history() {
    let last = '';
    return `<h2 class="h">Solved</h2>${data.history.length ? `<ul class="past">${data.history.map((a) => {
      const d = day(a.solvedAt); const head = d !== last ? `<li class="past__day">${esc(d)}</li>` : ''; last = d;
      return `${head}<li><i class="dot dot--${a.level}"></i><div><b>${esc(a.title)}</b><p>${esc(a.client)}, ${esc(time(a.at))}. Solved after ${esc(long(Math.max(1, Math.round((a.solvedAt - a.at) / 60e3))))}${a.who ? `, ${esc(a.who)} was on it` : ''}.</p></div></li>`;
    }).join('')}</ul>` : '<p class="none">Nothing yet. Solved alerts are kept here with who dealt with them.</p>'}`;
  },
  settings() {
    const sw = (k, title, text, on) => `<li><label><span><b>${title}</b><small>${text}</small></span><input type="checkbox" role="switch" data-set="${k}" ${on ? 'checked' : ''} /></label></li>`;
    return `<h2 class="h">Settings</h2><ul class="sets">
      ${sw('chime', 'Sound for every new order', 'A short sound while this page is open. Alarms sound either way in the app.', store.get('chime', false))}
      ${sw('awake', 'Keep the screen on', 'For a phone or tablet on a stand.', store.get('awake', false))}
      ${app ? '<li><button type="button" class="b" data-alarm>Alarm settings on this phone</button></li>' : ''}
      ${data.watching.length ? `<li><b>Who is watching</b><ul class="phones">${data.watching.map((p) => `<li><i class="dot dot--${p.online ? (p.rings || p.screen ? 'green' : 'amber') : 'off'}"></i>${esc(p.name)}<small>${p.online ? (p.screen ? 'in a browser, no alarm' : p.rings ? 'phone can ring' : 'alarm not set up') : 'not connected'}${p.online && p.battery != null ? `, ${p.battery}%` : ''}</small></li>`).join('')}</ul></li>` : ''}
      <li class="me"><span>You are signed in as <b>${esc(data.me)}</b></span><button type="button" class="b" data-leave>Sign out on this ${app ? 'phone' : 'screen'}</button></li></ul>`;
  },
};

let drawn = '';
function draw(force) {
  if (!data) return;
  const html = PAGES[tab](); document.title = data.alerts.some((a) => a.level === 'red' && !a.seen) ? 'Needs you · XTRIO Monitor' : 'XTRIO Monitor';
  for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false');
  if (!force && html === drawn) return;
  const x = $('.pick')?.scrollLeft || 0; const f = document.activeElement?.dataset || {}; const key = Object.entries(f)[0];
  $('#page').innerHTML = html; drawn = html;
  if ($('.pick')) $('.pick').scrollLeft = x;
  if (key) document.querySelector(`#page [data-${key[0]}="${CSS.escape(key[1])}"]`)?.focus({ preventScroll: true });
}
function live() {
  const el = $('#live'); const old = Date.now() - okAt > 20e3;
  el.textContent = old ? 'No connection' : 'Live'; el.classList.toggle('is-off', old);
}
setInterval(() => {   // timers tick between reports
  if (!data || document.hidden) return;
  live();
  for (const t of document.querySelectorAll('[data-since]')) t.textContent = clock(now() - Number(t.dataset.since));
  for (const i of document.querySelectorAll('[data-from]')) i.style.width = `${fill(Number(i.dataset.from), Number(i.dataset.limit))}%`;
}, 1000);

/* ---------- sound and screen ---------- */
let audio = null;
function chime() {
  try {
    audio ||= new AudioContext(); audio.resume();
    [[880, 0], [1175, 0.16]].forEach(([hz, at]) => { const o = audio.createOscillator(); const g = audio.createGain(); const t = audio.currentTime + at; o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.55); });
  } catch { /* no sound on this device */ }
}
let lock = null;
async function awake() {
  const on = store.get('awake', false);
  if (app?.keepOn) { app.keepOn(on); return; }
  try { if (on && !lock && !document.hidden) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else if (!on) await lock?.release(); } catch { /* not supported here */ }
}

/* ---------- loading ---------- */
async function load() {
  clearTimeout(timer);
  try {
    data = await api('/api/monitor-app/board'); okAt = Date.now(); skew = data.now - Date.now();
    if (only && !data.restaurants.some((r) => r.id === only)) only = '';
    const ids = new Set(data.restaurants.flatMap((r) => r.orders.filter((o) => o.stage === 'new').map((o) => `${r.id}:${o.id}`)));
    if (known && [...ids].some((i) => !known.has(i)) && store.get('chime', false)) chime();
    known = ids;
    if ($('#app').hidden) { $('#link').hidden = true; $('#app').hidden = false; awake(); }
    live(); draw();
  } catch (e) {
    if (e instanceof Out) { data = null; known = null; $('#app').hidden = true; $('#link').hidden = false; $('#code').focus(); return; }
    if (data) live(); else { $('#link').hidden = false; $('#link-err').textContent = e.message; }
  }
  timer = setTimeout(load, document.hidden ? 60e3 : REFRESH_MS);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && data) { load(); awake(); } });

$('#link-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; $('#link-err').textContent = '';
  try {
    const r = await api('/api/monitor-app/link', { code: $('#code').value, ...(app ? { device: app.device(), name: app.name() } : {}) });
    if (r.token) app.link(r.token);
    $('#code').value = ''; await load();
  } catch (x) { $('#link-err').textContent = x.message; } finally { b.disabled = false; }
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
  try {
    if (s.tab && TABS.includes(s.tab)) { tab = s.tab; draw(true); scrollTo(0, 0); }
    else if (s.only !== undefined) { only = s.only; draw(true); }
    else if (s.seen) { b.disabled = true; await api('/api/monitor-app/seen', { id: s.seen }); await load(); }
    else if (s.alarm !== undefined) app.setup();
    else if (s.leave !== undefined && confirm('Sign out? You need a new code to come back, and alarms stop here.')) { await api('/api/monitor-app/leave', {}); clearTimeout(timer); await load(); }
  } catch (x) { b.disabled = false; toast(x.message); }
});
document.addEventListener('change', (e) => {
  const k = e.target.dataset?.set; if (!k) return;
  store.set(k, e.target.checked); if (k === 'awake') awake(); else if (e.target.checked) chime();
});
load();
