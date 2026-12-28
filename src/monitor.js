// Monitor page: every restaurant at a glance, open alerts with "Call owner", and alerts on this phone.
import './monitor.css';
import { createAlarmPhones } from './alarm-phone.js';
import { createMonitorPeople } from './monitor-people.js';

const LEVEL = { red: 'Needs you now', amber: 'Look today', green: 'All good', off: 'Not reporting' };
const REFRESH_MS = 15e3;

export function createMonitor({ $, $$, esc, api, ago, fmt, toast, guard, setPage, waNumber }) {
  let data = null; let timer = null; let newKey = null;
  const alarmPhones = createAlarmPhones({ api, esc, ago, guard, toast });
  const people = createMonitorPeople({ api, esc, ago, guard, toast, dialog: () => dialog });
  const onPage = () => /^#\/monitor\b/.test(location.hash) && !$('#app').hidden;
  const tel = (p) => String(p || '').replace(/[^\d+]/g, '');
  const callBtn = (r) => (tel(r.phone) ? `<a class="btn btn--sm" href="tel:${esc(tel(r.phone))}">Call ${esc(r.owner || 'owner')}</a>` : `<a class="btn btn--sm btn--ghost" href="#/clients/${esc(r.clientId || r.id)}">Add owner's phone</a>`);
  const waBtn = (r, msg) => { const n = waNumber(r.phone); return n ? `<a class="btn btn--sm btn--ghost" target="_blank" rel="noopener" href="https://wa.me/${n}?text=${encodeURIComponent(msg)}">WhatsApp</a>` : ''; };

  function badge(d) {
    const red = d.alerts.filter((a) => a.level === 'red').length; const el = $('#nav-monitor');
    el.textContent = d.alerts.length || ''; el.classList.toggle('is-red', red > 0);
  }

  /* ---------- alerts on this device ---------- */
  const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIos = /iPhone|iPad/.test(navigator.userAgent);
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  let reg = null; let here = null;   // here = this device's subscription, if any
  async function readPush() {
    if (!canPush) return;
    try { reg = await navigator.serviceWorker.register('/admin-sw.js', { scope: '/admin' }); here = await reg.pushManager.getSubscription(); } catch (e) { console.warn('Phone alerts:', e.message); }
  }
  async function deviceId() {
    if (!here) return '';
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(here.endpoint));
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
  }
  async function turnOn() {
    if (!canPush || !reg) throw new Error(isIos ? 'On iPhone: tap Share, "Add to Home Screen", then open XTRIO from there.' : 'This browser can\'t get alerts. Use Chrome on your phone.');
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('Alerts are blocked. Allow notifications for this site in your phone settings.');
    await navigator.serviceWorker.ready.catch(() => {});
    here = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(data.push.publicKey) });
    await api('/api/admin/push', { method: 'POST', body: { subscription: here.toJSON() } });
    toast('Alerts are on for this device.'); await load();
  }

  /* ---------- page ---------- */
  const alertRow = (a) => `
    <li class="mon-alert is-${a.level} ${a.seen ? 'is-seen' : ''}">
      <div><small>${esc(a.client)} · ${esc(ago(a.createdAt))}</small><b>${esc(a.title)}</b><p>${esc(a.detail)}</p></div>
      <div class="mon-alert__acts">${a.own ? '' : callBtn(a)}${waBtn(a, `Hi${a.owner ? ` ${a.owner.split(' ')[0]}` : ''}, XTRIO here about ${a.client}: ${a.title}. Please can you check?`)}
        ${a.seen ? '<span class="muted small">Seen</span>' : `<button type="button" class="btn btn--sm btn--ghost" data-seen="${esc(a.id)}">${a.level === 'red' ? 'Seen, stop ringing' : 'Seen'}</button>`}</div>
    </li>`;
  // The SC Till phones of a restaurant: can each one ring right now?
  const since = (m) => (m < 1 ? 'just now' : ago(new Date(Date.now() - m * 60e3).toISOString()));
  const phoneState = (p) => (p.online ? (p.ok ? ['green', 'Connected, alerts allowed'] : ['amber', 'Connected, but alerts are blocked']) : ['off', p.ago === null ? 'Linked, not heard from yet' : `Not connected, last seen ${since(p.ago)}`]);
  const phones = (r) => (r.phones === null ? '' : `<div class="mon-phones"><h4>Till phones (SC Till app)</h4>${r.phones.length ? `<ul>${r.phones.map((p) => {
    const [color, label] = phoneState(p);
    return `<li class="is-${color}"><span class="mon-dot"></span><span><b>${esc(p.name)}</b><small>${esc([label, p.online && p.battery !== null ? `battery ${p.battery}%` : '', p.version ? `app ${p.version}` : ''].filter(Boolean).join(' · '))}</small></span></li>`;
  }).join('')}</ul>` : '<small class="muted">No phone has the app linked yet.</small>'}</div>`);
  const date = (t) => (t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'not known yet');
  const card = (r) => `
    <article class="card mon-card is-${r.level}">
      <header><span class="mon-dot"></span><div><h3><a href="#/clients/${esc(r.id)}">${esc(r.name)}</a></h3><small>${r.paused ? 'Paused' : r.lastReport ? LEVEL[r.level] : 'Waiting for its first report'}</small></div></header>
      <dl>
        <div><dt>Website</dt><dd>${r.siteOk === null ? '–' : r.siteOk ? 'Working' : 'Not answering'}</dd></div>
        <div><dt>Restaurant</dt><dd>${r.open === null ? '–' : r.open ? 'Open' : 'Closed'}</dd></div>
        <div><dt>Orders waiting</dt><dd>${r.orders ?? '–'}</dd></div>
        <div><dt>Bookings waiting</dt><dd>${r.bookings ?? '–'}</dd></div>
        ${r.backup ? `<div><dt>Last backup</dt><dd>${r.backup.hours === null ? 'None' : r.backup.hours < 1 ? 'Just now' : r.backup.hours < 48 ? `${r.backup.hours} h ago` : `${Math.floor(r.backup.hours / 24)} days ago`}</dd></div>` : ''}
        ${r.domainTo ? `<div><dt>Domain paid until</dt><dd>${esc(date(r.domainTo))}</dd></div>` : ''}
      </dl>
      ${phones(r)}
      <footer><small class="muted">${r.lastReport ? `Last report ${esc(ago(new Date(r.lastReport).toISOString()))}` : 'No report yet'}</small>
        <span>${tel(r.phone) ? `<a class="link" href="tel:${esc(tel(r.phone))}">Call</a>` : ''}<button type="button" class="link" data-settings="${esc(r.id)}">Settings</button></span></footer>
    </article>`;

  async function draw() {
    const d = data; const mine = await deviceId(); const on = d.push.devices.some((x) => x.id === mine);
    const warn = !d.email && !d.push.devices.length && !alarmPhones.works();
    $('#page').innerHTML = `
      ${d.alerts.length ? `<section class="card"><div class="card__head"><h2>Open alerts</h2></div><ul class="mon-alerts">${d.alerts.map(alertRow).join('')}</ul></section>`
      : d.restaurants.length ? '<section class="card mon-clear"><b>All clear</b><span class="muted">Nothing needs you right now.</span></section>' : ''}
      ${warn && d.restaurants.length ? '<section class="card card--warn" id="mon-warn"><p class="pad"><b>You will not hear about problems yet.</b> Turn on alerts on your phone below, or set up email alerts.</p></section>' : ''}
      ${d.restaurants.length ? `<section class="mon-grid">${d.restaurants.map(card).join('')}</section>`
      : '<div class="empty"><h2>No restaurant is connected yet</h2><p>Press "Connect a restaurant" to get a key, then paste it on that restaurant\'s Developer page.</p></div>'}
      <section class="card"><div class="card__head"><h2>XTRIO website</h2></div><p class="pad muted small">Domain paid until: ${esc(date(d.own.domainTo))}. Security certificate until: ${esc(date(d.own.certTo))}, it renews itself.</p></section>
      <section class="card"><div class="card__head"><h2>Alerts on your phone</h2></div>
        <p class="pad muted small">Red alerts sound every 2 minutes, for up to 30 minutes, until you press Seen. Amber alerts come once by email${d.email ? '' : ' (email is not set up, so they come to your phone)'}. On iPhone, first add this page to your Home Screen.</p>
        <div class="mon-push">${on ? '<span class="pill pill--active">On for this device</span>' : '<button type="button" class="btn btn--sm" data-push-on>Turn on alerts on this device</button>'}
          ${d.push.devices.length ? '<button type="button" class="btn btn--sm btn--ghost" data-push-test>Send a test alert</button>' : ''}</div>
        ${d.push.devices.length ? `<ul class="mon-devices">${d.push.devices.map((x) => `<li><span>${esc(x.name)}${x.id === mine ? ' (this one)' : ''}<small>Added ${esc(fmt(x.createdAt))}</small></span><button type="button" class="link link--danger" data-push-off="${esc(x.id)}">Remove</button></li>`).join('')}</ul>` : ''}
      </section>
      <section id="monitor-people"></section>
      <section id="alarm-phones"></section>
      ${d.history.length ? `<section class="card"><div class="card__head"><h2>Solved</h2></div><ul class="feed">${d.history.map((a) => `<li><span class="feed__dot"></span><span><b>${esc(a.client)}: ${esc(a.title)}</b><small>${esc(fmt(a.createdAt))} · solved ${esc(ago(a.resolvedAt))}</small></span></li>`).join('')}</ul></section>` : ''}`;
    if (window.XtrioApp) $('#alarm-phones').previousElementSibling.remove();   // the Android app has its own alarm
    $('#monitor-people').replaceWith(people.section); people.refresh();
    $('#alarm-phones').replaceWith(alarmPhones.section); alarmPhones.refresh().then(() => { if (alarmPhones.works()) $('#mon-warn')?.remove(); });
  }
  async function load() {
    data = await api('/api/admin/monitor'); badge(data);
    if (onPage() && !$('dialog[open]')) await draw();
  }
  async function render() {
    setPage('Monitor', 'Your restaurants, checked every minute', '<button class="btn btn--sm" data-connect>+ Connect a restaurant</button>');
    await readPush(); await load();
    clearInterval(timer);
    timer = setInterval(() => { if (!onPage()) { clearInterval(timer); return; } if (!document.hidden) load().catch(() => {}); }, REFRESH_MS);
  }

  /* ---------- connect and settings ---------- */
  const dialog = $('#mon-dialog');
  dialog.addEventListener('close', () => { newKey = null; if (onPage()) load().catch(() => {}); });
  const show = (html) => { dialog.innerHTML = `<div class="form">${html}</div>`; if (!dialog.open) dialog.showModal(); };
  function connectForm() {
    if (!data?.canConnect.length) { toast(data?.restaurants.length ? 'Every client is connected. Add the new restaurant under Clients first.' : 'Add the restaurant under Clients first.', true); return; }
    show(`<div class="ag-top"><h2>Connect a restaurant</h2><button type="button" class="btn btn--sm btn--ghost" data-close>Close</button></div>
      <form id="mon-connect" class="form">
        <label>Client<select name="client">${data.canConnect.map((c) => `<option value="${esc(c.id)}" data-web="${esc(c.website)}">${esc(c.name)}</option>`).join('')}</select></label>
        <label>Website<input name="url" required placeholder="example.co.uk" /></label>
        <div class="admin__actions"><span></span><button class="btn">Get the key</button></div></form>`);
    const f = $('#mon-connect'); const fill = () => { f.url.value = f.client.selectedOptions[0].dataset.web || ''; };
    f.client.addEventListener('change', fill); fill();
    f.addEventListener('submit', guard(async (e) => { e.preventDefault(); await makeKey(f.client.value, f.url.value); }));
  }
  async function makeKey(id, url) {
    const r = await api(`/api/admin/monitor/${id}/connect`, { method: 'POST', body: { url } }); newKey = r.key;
    show(`<div class="ag-top"><h2>Copy this key now</h2><button type="button" class="btn btn--sm btn--ghost" data-close>Close</button></div>
      <p>It is shown only once. Keep it private.</p><input class="mon-key" id="mon-key" readonly value="${esc(r.key)}" aria-label="Connection key" />
      <ol class="mon-steps"><li>Press Copy.</li><li>Open <a href="${esc(r.url)}/dev" target="_blank" rel="noopener">${esc(r.url.replace(/^https?:\/\//, ''))}/dev</a> and log in as developer.</li><li>Find <b>XTRIO monitoring</b>, paste the key and press Connect.</li></ol>
      <div class="admin__actions"><span></span><button type="button" class="btn" data-copy-key>Copy</button></div>`);
  }
  function settings(id) {
    const r = data.restaurants.find((x) => x.id === id); if (!r) return;
    show(`<div class="ag-top"><h2>${esc(r.name)}</h2><button type="button" class="btn btn--sm btn--ghost" data-close>Close</button></div>
      <form id="mon-set" class="form">
        <div class="form__row"><label>Alert me if an order is not accepted in (minutes)<input name="orderMin" type="number" min="1" max="240" required value="${r.limits.orderMin}" /></label>
          <label>Alert me if a booking is not confirmed in (minutes)<input name="bookingMin" type="number" min="1" max="240" required value="${r.limits.bookingMin}" /></label></div>
        <p class="ag-hint">Bookings count from 9am to 11pm only.</p>
        <label>Warn me if an order is late by (minutes)<input name="lateMin" type="number" min="1" max="240" required value="${r.limits.lateMin}" /></label>
        <p class="ag-hint">Past the time the customer was told. The alarm rings when it is 15 minutes later than this.</p>
        <label>Website<input name="url" required value="${esc(r.url)}" /></label>
        <label class="check"><input type="checkbox" name="paused" ${r.paused ? 'checked' : ''} /> Pause alerts for this restaurant</label>
        <div class="admin__actions"><button type="button" class="btn btn--danger" data-disconnect="${esc(r.id)}">Disconnect</button><button type="button" class="btn btn--ghost btn--sm" data-rekey="${esc(r.id)}">New key</button><span></span><button class="btn">Save</button></div></form>`);
    $('#mon-set').addEventListener('submit', guard(async (e) => {
      e.preventDefault(); const f = e.target;
      await api(`/api/admin/monitor/${id}`, { method: 'PUT', body: { orderMin: f.orderMin.value, bookingMin: f.bookingMin.value, lateMin: f.lateMin.value, url: f.url.value, paused: f.paused.checked } });
      dialog.close(); toast('Saved.');
    }));
  }
  dialog.addEventListener('click', guard(async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.close !== undefined) dialog.close();
    else if (b.dataset.copyKey !== undefined) { try { await navigator.clipboard.writeText(newKey); toast('Key copied.'); } catch { $('#mon-key').select(); } }
    else if (b.dataset.rekey) { if (confirm('Make a new key? The old one stops working at once.')) await makeKey(b.dataset.rekey); }
    else if (b.dataset.disconnect && confirm('Disconnect this restaurant? You will get no more alerts about it.')) { await api(`/api/admin/monitor/${b.dataset.disconnect}`, { method: 'DELETE' }); dialog.close(); toast('Disconnected.'); }
  }));
  document.addEventListener('click', guard(async (e) => {
    const b = e.target.closest('button'); if (!b || !onPage() || dialog.contains(b)) return;
    const s = b.dataset;
    if (s.connect !== undefined) connectForm();
    else if (s.settings) settings(s.settings);
    else if (s.seen) { await api(`/api/admin/monitor/alerts/${s.seen}/seen`, { method: 'POST' }); await load(); }
    else if (s.pushOn !== undefined) await turnOn();
    else if (s.pushTest !== undefined) { await api('/api/admin/push/test', { method: 'POST' }); toast('Test alert sent.'); }
    else if (s.pushOff && confirm('Stop alerts on this device?')) { if (s.pushOff === await deviceId()) { await here.unsubscribe().catch(() => {}); here = null; } await api(`/api/admin/push/${s.pushOff}`, { method: 'DELETE' }); await load(); }
  }));
  // Tapping an alert on the phone brings this page to the front
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data === 'monitor') { if (onPage()) load().catch(() => {}); else location.hash = '#/monitor'; } });

  return { render, refreshBadge: () => api('/api/admin/monitor').then((d) => { data = d; badge(d); }).catch(() => {}) };
}
