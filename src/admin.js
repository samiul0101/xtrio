import '@fontsource-variable/manrope';
import './style.css';
import './admin.css';
import { linkThisPhone } from './alarm-phone.js';
import { createMonitor } from './monitor.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gbp = (n, dp = 0) => `£${Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const fmtDate = (d) => (d ? new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const ago = (iso) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return fmtDate(iso);
};
const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const waNumber = (phone) => {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `44${d.slice(1)}`;
  return /^447\d{9}$/.test(d) ? d : '';
};

/* ---------- API ---------- */
async function api(path, opts = {}) {
  const raw = opts.raw !== undefined;
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers: { 'X-XTRIO-Admin': '1', Accept: 'application/json', ...(raw ? { 'Content-Type': 'application/octet-stream' } : opts.body ? { 'Content-Type': 'application/json' } : {}) },
    body: raw ? opts.raw : opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.endsWith('/login')) { showLogin('Your session ended. Please sign in again.'); throw new Error(data.error || 'Please sign in.'); }
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

/* ---------- toast ---------- */
let toastTimer;
function toast(msg, error = false) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false; t.classList.toggle('is-error', error);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
}
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };

/* ---------- state ---------- */
const STATUS = { lead: 'Lead', onboarding: 'Onboarding', active: 'Active', paused: 'Paused', ended: 'Ended' };
const AG_STATUS = { draft: 'Draft', sent: 'Waiting for signature', signed: 'Signed', cancelled: 'Withdrawn' };
const ACTIVITY = {
  login: 'Signed in', 'login.failed': 'Failed sign-in', logout: 'Signed out', 'sessions.revoked': 'Sessions signed out', export: 'Backup downloaded', 'backup.made': 'Backup made',
  'client.created': 'Client added', 'client.updated': 'Client updated', 'client.deleted': 'Client deleted', 'client.note': 'Note added',
  'client.document': 'Document uploaded', 'client.document.deleted': 'Document deleted',
  'agreement.created': 'Agreement created', 'agreement.sent': 'Agreement signed for XTRIO and sent', 'agreement.signed': 'Agreement signed by client',
  'agreement.withdrawn': 'Agreement withdrawn', 'agreement.deleted': 'Agreement deleted', 'agreement.defaults': 'Default agreement prices changed', 'agreement.document': 'Client uploaded a document',
  'email.test': 'Test email', 'quote.received': 'Quote request received', 'quote.updated': 'Quote request updated', 'quote.deleted': 'Quote request deleted',
  'alarm.linked': 'Alarm phone linked', 'alarm.removed': 'Alarm phone removed',
  'categories.updated': 'Categories changed', 'monitor.connected': 'Restaurant connected to the monitor', 'monitor.disconnected': 'Restaurant disconnected from the monitor', 'monitor.settings': 'Monitor settings changed', 'monitor.person': 'Person signed in to XTRIO Monitor', 'monitor.device': 'Phone alerts',
  'plan.created': 'Plan added', 'plan.updated': 'Plan updated', 'plan.deleted': 'Plan deleted',
};
let meta = { statuses: STATUS, industries: {}, fileKinds: {} };
let me = null;
let clients = [];
let agreements = [];
let plans = [];
const pill = (status, label) => `<span class="pill pill--${esc(status)}">${esc(label || STATUS[status] || AG_STATUS[status] || status)}</span>`;

/* ---------- login ---------- */
function showLogin(msg = '') {
  $('#app').hidden = true;
  $('#login-view').hidden = false;
  for (const d of $$('dialog[open]')) d.close();
  $('#login-form .form__note').textContent = msg;
  $('#login-form input').focus();
}
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const n = e.target.querySelector('.form__note');
  const btn = e.target.querySelector('button'); btn.disabled = true;
  try {
    await api('/api/admin/login', { method: 'POST', body: { password: e.target.password.value } });
    e.target.reset();
    await start();
  } catch (err) { n.textContent = err.message; n.classList.add('is-error'); } finally { btn.disabled = false; }
});
$('#logout').addEventListener('click', async () => {
  await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
  showLogin('Signed out.');
});

/* ---------- layout ---------- */
$('#menu').addEventListener('click', () => document.body.classList.toggle('nav-open'));
$('#scrim').addEventListener('click', () => document.body.classList.remove('nav-open'));
function setPage(title, crumb = '', actions = '') {
  $('#page-title').textContent = title;
  $('#crumb').innerHTML = crumb;
  $('#top-actions').innerHTML = actions;
  document.title = `${title} · XTRIO admin`;
}
async function refreshCounts() {
  [clients, agreements] = await Promise.all([api('/api/admin/clients'), api('/api/admin/agreements')]);
  const waiting = agreements.filter((a) => a.status === 'sent').length;
  $('#nav-clients').textContent = clients.filter((c) => c.status !== 'ended').length || '';
  $('#nav-agreements').textContent = waiting || '';
  $('#nav-agreements').title = waiting ? `${waiting} waiting for signature` : '';
  monitor.refreshBadge();
  api('/api/admin/quotes').then((r) => { $('#nav-quotes').textContent = r.items.filter((q) => q.status === 'new').length || ''; }).catch(() => {});
}

const monitor = createMonitor({ $, $$, esc, api, ago, fmt, toast, guard, setPage, waNumber });

/* ---------- router ---------- */
const routes = {
  overview: renderOverview,
  monitor: () => monitor.render(),
  clients: (id) => (id ? renderClient(id) : renderClients()),
  quotes: renderQuotes,
  agreements: renderAgreements,
  plans: renderPlans,
  activity: renderActivity,
  security: renderSecurity,
};
async function route() {
  const [, name = 'overview', id] = location.hash.split('?')[0].replace(/^#?\/?/, '#/').split('/');
  const view = routes[name] ? name : 'overview';
  for (const a of $$('#side-nav a')) a.classList.toggle('is-active', a.dataset.nav === view);
  document.body.classList.remove('nav-open');
  const page = $('#page');
  page.innerHTML = '<div class="loading">Loading…</div>';
  try { await routes[view](id ? decodeURIComponent(id) : undefined); } catch (e) {
    page.innerHTML = `<div class="empty"><h2>Couldn't load this page</h2><p>${esc(e.message)}</p></div>`;
  }
  page.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { if (!$('#app').hidden) route(); });
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

/* ---------- overview ---------- */
async function renderOverview() {
  setPage('Overview', new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }),
    '<button class="btn btn--sm" data-act="new-client">+ New client</button>');
  const [o] = await Promise.all([api('/api/admin/overview'), refreshCounts()]);
  const c = o.clients; const a = o.agreements.byStatus;
  const max = Math.max(1, ...o.months.map((m) => m.signed));
  const total = Math.max(1, c.total);
  $('#page').innerHTML = `
    <section class="stats">
      <a class="stat" href="#/clients?status=active"><span>Active clients</span><b>${c.byStatus.active}</b><small>${c.total} client${c.total === 1 ? '' : 's'} in total</small></a>
      <div class="stat"><span>Recurring revenue</span><b>${gbp(c.mrr)}<i>/mo</i></b><small>${gbp(c.arr)} a year from plan fees</small></div>
      <a class="stat" href="#/agreements?status=sent"><span>Waiting for signature</span><b>${a.sent}</b><small>${a.draft} draft${a.draft === 1 ? '' : 's'} · ${a.signed} signed</small></a>
      <div class="stat"><span>In the pipeline</span><b>${gbp(c.pipeline)}<i>/mo</i></b><small>${c.byStatus.lead + c.byStatus.onboarding} leads and onboarding</small></div>
    </section>

    <div class="grid2">
      <section class="card">
        <div class="card__head"><h2>Needs attention</h2></div>
        ${o.attention.length ? `<ul class="todo">${o.attention.map((t) => `
          <li><button type="button" class="todo__item is-${t.level}" data-open="${esc(t.kind)}" data-id="${esc(t.id || '')}">
            <span class="todo__icon" aria-hidden="true">${t.level === 'warn' ? '!' : 'i'}</span>
            <span><b>${esc(t.title)}</b><small>${esc(t.detail)}</small></span><span class="todo__go">›</span>
          </button></li>`).join('')}</ul>` : '<p class="muted pad">All clear. Nothing needs your attention right now.</p>'}
      </section>

      <section class="card">
        <div class="card__head"><h2>Clients by stage</h2><a href="#/clients">All clients</a></div>
        <ul class="stages">${Object.entries(STATUS).map(([k, label]) => `
          <li><a href="#/clients?status=${k}"><span>${label}</span><span class="stages__bar"><i style="width:${(c.byStatus[k] / total) * 100}%"></i></span><b>${c.byStatus[k]}</b></a></li>`).join('')}
        </ul>
        <div class="card__head card__head--sub"><h2>Agreements signed</h2><span class="muted">Last 6 months</span></div>
        ${o.months.every((m) => !m.signed) ? '<p class="muted pad">No agreements signed in the last 6 months yet. Signed agreements show here month by month.</p>' : `<div class="bars" role="img" aria-label="Agreements signed per month: ${o.months.map((m) => `${m.label} ${m.signed}`).join(', ')}">
          ${o.months.map((m) => `<div class="bars__col" title="${esc(m.label)}: ${m.signed} signed, ${m.clients} new client${m.clients === 1 ? '' : 's'}">
            <span class="bars__val">${m.signed || ''}</span><i style="height:${(m.signed / max) * 100}%"></i><span class="bars__lbl">${esc(m.label)}</span></div>`).join('')}
        </div>`}
      </section>
    </div>

    <div class="grid2">
      <section class="card">
        <div class="card__head"><h2>Recent clients</h2><a href="#/clients">View all</a></div>
        ${o.recentClients.length ? `<ul class="list">${o.recentClients.map((x) => `
          <li><a href="#/clients/${esc(x.id)}"><span class="avatar">${esc(initials(x.name))}</span><span><b>${esc(x.name)}</b><small>${esc(x.contactName || x.email || meta.industries[x.industry] || '')}</small></span>${pill(x.status)}</a></li>`).join('')}</ul>`
          : '<p class="muted pad">No clients yet. <button class="link" data-act="new-client">Add your first client</button></p>'}
      </section>
      <section class="card">
        <div class="card__head"><h2>Recent activity</h2><a href="#/activity">Full log</a></div>
        ${activityList(o.activity)}
      </section>
    </div>
    <p class="muted small">Plans: ${o.plans.visible} of ${o.plans.total} showing on the website. <a href="#/plans">Manage plans</a></p>`;
}
function activityList(items) {
  if (!items.length) return '<p class="muted pad">Nothing yet.</p>';
  return `<ul class="feed">${items.map((e) => `
    <li class="${e.type === 'login.failed' ? 'is-bad' : ''}"><span class="feed__dot"></span><span><b>${esc(ACTIVITY[e.type] || e.type)}</b>${e.detail ? ` · ${esc(e.detail)}` : ''}<small>${esc(ago(e.createdAt))}${e.ip ? ` · ${esc(e.ip)}` : ''}</small></span></li>`).join('')}</ul>`;
}
$('#page').addEventListener('click', (e) => {
  const t = e.target.closest('[data-open]');
  if (!t) return;
  if (t.dataset.open === 'client') go(`#/clients/${t.dataset.id}`);
  else if (t.dataset.open === 'agreement') openAgreement(t.dataset.id).catch((err) => toast(err.message, true));
  else if (t.dataset.open === 'agreements') go('#/agreements');
  else if (t.dataset.open === 'quotes') go('#/quotes');
});
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  if (act === 'new-client') openClientDialog(null);
  if (act === 'categories') openCategories();
  if (act === 'new-agreement') newAgreement(t.dataset.client || null);
  if (act === 'new-plan') openPlanDialog(null);
  if (act === 'ag-defaults') openDefaults().catch((err) => toast(err.message, true));
});

/* ---------- default agreement prices ---------- */
const defDialog = $('#def-dialog');
const defForm = $('#def-form');
let defOriginal = {};
function fillDefaults(d) {
  defOriginal = d.original || defOriginal;
  $('#def-fields').innerHTML = d.fields.map(([k, label]) => `<label>${esc(label)}<input name="${esc(k)}" value="${esc(d.values[k] ?? '')}" inputmode="decimal" /></label>`).join('');
}
async function openDefaults() {
  fillDefaults(await api('/api/admin/agreement-defaults'));
  defForm.querySelector('.form__note').textContent = '';
  defDialog.showModal();
}
defForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const note = defForm.querySelector('.form__note');
  const values = {}; for (const el of defForm.querySelectorAll('[name]')) values[el.name] = el.value;
  try { fillDefaults(await api('/api/admin/agreement-defaults', { method: 'PUT', body: { values } })); note.classList.remove('is-error'); note.textContent = 'Saved. New agreements will use these prices.'; toast('Default prices saved'); }
  catch (err) { note.classList.add('is-error'); note.textContent = err.message; }
});
$('#def-reset').addEventListener('click', () => {
  for (const el of defForm.querySelectorAll('[name]')) if (el.name in defOriginal) el.value = defOriginal[el.name];
  defForm.querySelector('.form__note').textContent = 'Original prices filled in. Press Save to keep them.';
});
$('#def-close').addEventListener('click', () => defDialog.close());

/* ---------- clients list ---------- */
const query = () => new URLSearchParams(location.hash.split('?')[1] || '');
let clientFilter = { status: '', q: '', sort: 'updated', category: '' };
async function renderClients() {
  clientFilter.status = query().get('status') || clientFilter.status;
  setPage('Clients', '', '<a class="btn btn--sm btn--ghost" href="/api/admin/export" download>Export</a><button class="btn btn--sm btn--ghost" data-act="categories">Categories</button><button class="btn btn--sm" data-act="new-client">+ New client</button>');
  await refreshCounts();
  const counts = Object.fromEntries(Object.keys(STATUS).map((k) => [k, clients.filter((c) => c.status === k).length]));
  $('#page').innerHTML = `
    <div class="toolbar">
      <div class="chips" id="client-chips">
        <button type="button" data-status="" class="${clientFilter.status ? '' : 'is-on'}">All <b>${clients.length}</b></button>
        ${Object.entries(STATUS).map(([k, l]) => `<button type="button" data-status="${k}" class="${clientFilter.status === k ? 'is-on' : ''}">${l} <b>${counts[k]}</b></button>`).join('')}
      </div>
      <div class="toolbar__right">
        <input type="search" id="client-q" placeholder="Filter…" value="${esc(clientFilter.q)}" aria-label="Filter clients" />
        <select id="client-cat" aria-label="Category"><option value="">All categories</option>${Object.entries(meta.industries).map(([k, l]) => `<option value="${esc(k)}">${esc(l)} (${clients.filter((c) => c.industry === k).length})</option>`).join('')}</select>
        <select id="client-sort" aria-label="Sort">
          <option value="updated">Recently updated</option><option value="name">Name A–Z</option>
          <option value="value">Plan value</option><option value="due">Next action due</option>
        </select>
      </div>
    </div>
    <div class="card card--flush"><table class="table" id="client-table">
      <thead><tr><th>Client</th><th>Status</th><th class="hide-sm">Plan</th><th class="hide-sm">Agreement</th><th class="hide-md">Next action</th><th class="num hide-sm">Value / mo</th></tr></thead>
      <tbody></tbody>
    </table></div>`;
  $('#client-sort').value = clientFilter.sort;
  if (!Object.hasOwn(meta.industries, clientFilter.category)) clientFilter.category = '';
  $('#client-cat').value = clientFilter.category;
  drawClientRows();
  $('#client-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-status]'); if (!b) return;
    clientFilter.status = b.dataset.status;
    history.replaceState(null, '', clientFilter.status ? `#/clients?status=${clientFilter.status}` : '#/clients');
    for (const x of $$('#client-chips button')) x.classList.toggle('is-on', x === b);
    drawClientRows();
  });
  $('#client-q').addEventListener('input', (e) => { clientFilter.q = e.target.value; drawClientRows(); });
  $('#client-cat').addEventListener('change', (e) => { clientFilter.category = e.target.value; drawClientRows(); });
  $('#client-sort').addEventListener('change', (e) => { clientFilter.sort = e.target.value; drawClientRows(); });
  await openSetupLink();
}
// A link that fills in a client's form: #/clients?setup=1&name=…&phone=… Nothing is saved until you press Save.
async function openSetupLink() {
  const p = query(); if (!p.get('setup')) return;
  const fill = Object.fromEntries(p);
  history.replaceState(null, '', '#/clients');
  const norm = (s) => String(s || '').toLowerCase().trim(); const name = norm(fill.name);
  const same = clients.filter((c) => name && norm(c.name) && (name.startsWith(norm(c.name)) || norm(c.name).startsWith(name)));
  await openClientDialog(same.length === 1 ? await api(`/api/admin/clients/${same[0].id}`) : null, fill);
  cForm.querySelector('.form__note').textContent = 'Filled in for you. Check it, then press Save client.';
}
function drawClientRows() {
  const q = clientFilter.q.trim().toLowerCase();
  let rows = clients.filter((c) => (!clientFilter.status || c.status === clientFilter.status) && (!clientFilter.category || c.industry === clientFilter.category)
    && (!q || [c.name, c.legalName, c.contactName, c.email, c.phone, c.website, ...(c.tags || [])].join(' ').toLowerCase().includes(q)));
  const sorts = {
    updated: (a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)),
    name: (a, b) => a.name.localeCompare(b.name),
    value: (a, b) => b.monthly - a.monthly,
    due: (a, b) => (a.nextActionDue || '9999').localeCompare(b.nextActionDue || '9999'),
  };
  rows = rows.sort(sorts[clientFilter.sort]);
  const today = new Date().toISOString().slice(0, 10);
  $('#client-table tbody').innerHTML = rows.length ? rows.map((c) => `
    <tr data-href="#/clients/${esc(c.id)}" tabindex="0">
      <td><div class="who"><span class="avatar">${esc(initials(c.name))}</span><span><b>${esc(c.name)}</b><small>${esc([meta.industries[c.industry], c.contactName].filter(Boolean).join(' · '))}</small></span></div></td>
      <td>${pill(c.status)}</td>
      <td class="hide-sm">${esc(c.planName || '—')}${c.planFee ? `<small>${gbp(c.planFee, 0)} / ${esc(c.planFeePeriod)}</small>` : ''}</td>
      <td class="hide-sm">${c.agreement ? pill(c.agreement.status, AG_STATUS[c.agreement.status]) : '<span class="muted">None</span>'}</td>
      <td class="hide-md">${c.nextAction ? `${esc(c.nextAction)}${c.nextActionDue ? `<small class="${c.nextActionDue < today ? 'is-overdue' : ''}">${esc(fmtDate(c.nextActionDue))}</small>` : ''}` : '<span class="muted">—</span>'}</td>
      <td class="num hide-sm">${c.monthly ? gbp(c.monthly, 2) : '—'}</td>
    </tr>`).join('') : `<tr><td colspan="6" class="empty-row">${clients.length ? 'No clients match.' : 'No clients yet. Add your first client.'}</td></tr>`;
}
$('#page').addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-href]');
  if (tr && !e.target.closest('a, button')) go(tr.dataset.href);
});
$('#page').addEventListener('keydown', (e) => {
  const tr = e.target.closest('tr[data-href]');
  if (tr && e.key === 'Enter') go(tr.dataset.href);
});

/* ---------- client detail ---------- */
let client = null;
let clientTab = 'overview';
async function renderClient(id) {
  const [c] = await Promise.all([api(`/api/admin/clients/${encodeURIComponent(id)}`), plans.length ? null : loadPlans()]);
  if (client?.id !== c.id) clientTab = 'overview';
  client = c;
  drawClient();
}
function drawClient() {
  const c = client;
  setPage(c.name, '<a href="#/clients">Clients</a> ›',
    `<button class="btn btn--sm btn--ghost" id="c-edit">Edit</button><button class="btn btn--sm" data-act="new-agreement" data-client="${esc(c.id)}">+ Agreement</button>`);
  const wa = waNumber(c.phone);
  const signed = c.agreements.find((a) => a.status === 'signed');
  const tabs = { overview: 'Overview', agreements: `Agreements (${c.agreements.length})`, documents: `Documents (${c.documents.length})`, notes: `Notes (${c.notes.length})` };
  $('#page').innerHTML = `
    <section class="hero card">
      <span class="avatar avatar--lg">${esc(initials(c.name))}</span>
      <div class="hero__main">
        <div class="hero__title"><h2>${esc(c.name)}</h2>
          <select id="c-status" class="pill-select pill--${esc(c.status)}" aria-label="Status">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${k === c.status ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div>
        <p class="muted">${esc([c.legalName && c.legalName !== c.name ? c.legalName : '', meta.industries[c.industry], c.companyNumber ? `Company ${c.companyNumber}` : ''].filter(Boolean).join(' · '))}</p>
        <div class="hero__links">
          ${c.email ? `<a href="mailto:${esc(c.email)}">✉ ${esc(c.email)}</a>` : ''}
          ${c.phone ? `<a href="tel:${esc(c.phone.replace(/\s/g, ''))}">☎ ${esc(c.phone)}</a>` : ''}
          ${wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
          ${c.website ? `<a href="${esc(/^https?:/.test(c.website) ? c.website : `https://${c.website}`)}" target="_blank" rel="noopener">${esc(c.website)} ↗</a>` : ''}
        </div>
      </div>
      <div class="hero__kpis">
        <div><span>Plan</span><b>${esc(c.planName || '—')}</b></div>
        <div><span>Value</span><b>${c.monthly ? `${gbp(c.monthly, 2)}<i>/mo</i>` : '—'}</b></div>
        <div><span>Agreement</span><b>${signed ? 'Signed' : c.agreements[0] ? esc(AG_STATUS[c.agreements[0].status]) : 'None'}</b></div>
      </div>
    </section>
    <nav class="tabs" id="c-tabs">${Object.entries(tabs).map(([k, l]) => `<button type="button" data-tab="${k}" class="${k === clientTab ? 'is-on' : ''}">${l}</button>`).join('')}</nav>
    <div id="c-body"></div>`;
  drawClientTab();
  $('#c-body').addEventListener('click', guard(async (e) => {
    const doc = e.target.closest('[data-del-doc]');
    const note = e.target.closest('[data-del-note]');
    if (doc && confirm('Delete this document for good?')) {
      client = await api(`/api/admin/clients/${c.id}/files/${doc.dataset.delDoc}`, { method: 'DELETE' });
      toast('Document deleted.'); drawClient();
    } else if (note && confirm('Delete this note?')) {
      client = await api(`/api/admin/clients/${c.id}/notes/${note.dataset.delNote}`, { method: 'DELETE' });
      drawClient();
    }
  }));
  $('#c-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; clientTab = b.dataset.tab; for (const x of $$('#c-tabs button')) x.classList.toggle('is-on', x === b); drawClientTab(); });
  $('#c-status').addEventListener('change', guard(async (e) => {
    client = await api(`/api/admin/clients/${c.id}`, { method: 'PUT', body: { status: e.target.value } });
    toast(`Status set to ${STATUS[client.status]}.`); drawClient();
  }));
  $('#c-edit').addEventListener('click', () => openClientDialog(client));
}
const dl = (pairs) => `<dl class="dl">${pairs.filter(([, v]) => v).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('') || '<p class="muted">Nothing filled in yet.</p>'}</dl>`;
function drawClientTab() {
  const c = client; const body = $('#c-body');
  const today = new Date().toISOString().slice(0, 10);
  if (clientTab === 'overview') {
    body.innerHTML = `<div class="grid2">
      <section class="card"><div class="card__head"><h2>Business</h2><button class="link" data-edit>Edit</button></div>
        ${dl([['Category', esc(meta.industries[c.industry] || '')], ['Trading name', esc(c.name)], ['Legal name', esc(c.legalName)], ['Contract with', c.type === 'individual' ? 'A person (sole trader / operator)' : 'A limited company'], ['Company number', esc(c.companyNumber)], ['Address', esc(c.address)], ['Business phone', c.businessPhone ? `<a href="tel:${esc(c.businessPhone.replace(/\s/g, ''))}">${esc(c.businessPhone)}</a>` : ''], ['Website', esc(c.website)], ['Source', esc(c.source)], ['Tags', c.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join(' ')], ['Client since', esc(fmtDate(c.createdAt))]])}
      </section>
      <div class="stack">
        <section class="card"><div class="card__head"><h2>Owner or main contact</h2></div>
          ${dl([['Name', esc(c.contactName)], ['Position', esc(c.contactRole)], ['Email', c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : ''], ['Mobile', esc(c.phone)]])}
        </section>
        <section class="card"><div class="card__head"><h2>Plan and fees</h2></div>
          ${dl([['Plan', esc(c.planName)], ['Setup fee', c.setupFee ? gbp(c.setupFee, 2) : ''], ['Plan fee', c.planFee ? `${gbp(c.planFee, 2)} per ${esc(c.planFeePeriod)}` : ''], ['Order fee', esc(c.orderFee)], ['Contract starts', esc(fmtDate(c.startDate))], ['Contract valid until', c.contractEnd ? `${esc(fmtDate(c.contractEnd))}${c.contractRenews === 'no' ? '' : '<small class="muted">, then continues until cancelled</small>'}` : ''], ['Fee renewal', esc(fmtDate(c.renewalDate))]])}
        </section>
        <section class="card ${c.nextActionDue && c.nextActionDue < today ? 'card--warn' : ''}"><div class="card__head"><h2>Next action</h2></div>
          <p class="pad">${c.nextAction ? `<b>${esc(c.nextAction)}</b>${c.nextActionDue ? `<br><span class="muted">Due ${esc(fmtDate(c.nextActionDue))}${c.nextActionDue < today ? ' (overdue)' : ''}</span>` : ''}` : '<span class="muted">None set.</span>'}</p>
        </section>
      </div></div>`;
    body.querySelector('[data-edit]').addEventListener('click', () => openClientDialog(client));
  } else if (clientTab === 'agreements') {
    const unlinked = agreements.filter((a) => !a.clientId);
    body.innerHTML = `<section class="card card--flush">
      <div class="card__head pad"><h2>Agreements</h2><button class="btn btn--sm" data-act="new-agreement" data-client="${esc(c.id)}">+ New agreement</button></div>
      ${c.agreements.length ? `<table class="table"><thead><tr><th>Reference</th><th>Status</th><th class="hide-sm">Plan</th><th class="hide-sm">Created</th><th class="hide-sm">Signed</th></tr></thead><tbody>
        ${c.agreements.map((a) => `<tr data-open="agreement" data-id="${esc(a.id)}" tabindex="0"><td><b>${esc(a.reference)}</b></td><td>${pill(a.status, AG_STATUS[a.status])}</td><td class="hide-sm">Plan ${esc(a.plan)}</td><td class="hide-sm">${esc(fmtDate(a.createdAt))}</td><td class="hide-sm">${esc(fmtDate(a.signedAt))}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted pad">No agreements yet. "New agreement" fills it in from this client\'s details.</p>'}
      ${unlinked.length ? `<div class="pad link-row"><label>Link an existing agreement <select id="c-link"><option value="">Choose…</option>${unlinked.map((a) => `<option value="${esc(a.id)}">${esc(a.client)} · ${esc(a.reference)} · ${esc(AG_STATUS[a.status])}</option>`).join('')}</select></label></div>` : ''}
    </section>`;
    $('#c-link')?.addEventListener('change', guard(async (e) => {
      if (!e.target.value) return;
      await api(`/api/admin/agreements/${e.target.value}/client`, { method: 'PUT', body: { clientId: c.id } });
      await refreshCounts(); client = await api(`/api/admin/clients/${c.id}`); toast('Agreement linked.'); drawClient();
    }));
  } else if (clientTab === 'documents') {
    body.innerHTML = `<section class="card">
      <div class="card__head"><h2>Documents</h2><span class="muted small">Private. Only visible to you when signed in.</span></div>
      <form class="upload" id="c-upload">
        <select name="kind" aria-label="Document type">${Object.entries(meta.fileKinds).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
        <label class="upload__drop"><input type="file" name="file" accept="image/jpeg,image/png,image/webp,application/pdf" /><span>Choose a file or drop it here <small>JPG, PNG, WebP or PDF, up to 6 MB</small></span></label>
      </form>
      ${c.documents.length ? `<ul class="docs">${c.documents.map((f) => `
        <li><span class="docs__icon">${f.mime === 'application/pdf' ? 'PDF' : 'IMG'}</span>
          <span><b>${esc(meta.fileKinds[f.kind] || f.kind)}</b> · ${esc(f.name)}<small>${Math.max(1, Math.round(f.size / 1024))} KB · ${esc(fmt(f.createdAt))}${f.source === 'agreement' ? ` · uploaded by client with ${esc(f.reference)}` : ''}</small></span>
          <span class="docs__acts"><a href="${esc(f.url)}" target="_blank" rel="noopener">View</a><a href="${esc(f.url)}?download=1">Download</a>${f.source === 'client' ? `<button type="button" class="link link--danger" data-del-doc="${esc(f.id)}">Delete</button>` : ''}</span></li>`).join('')}</ul>`
      : '<p class="muted pad">No documents yet. ID the client uploads when signing an agreement shows here too.</p>'}
    </section>`;
    const form = $('#c-upload'); const input = form.file; const drop = form.querySelector('.upload__drop');
    const send = guard(async (file) => {
      if (!file) return;
      if (file.size > 6 * 1024 * 1024) throw new Error('That file is over 6 MB.');
      drop.classList.add('is-busy');
      try {
        client = await api(`/api/admin/clients/${c.id}/files?kind=${encodeURIComponent(form.kind.value)}&name=${encodeURIComponent(file.name)}`, { method: 'POST', raw: file });
        toast('Document uploaded.'); drawClient();
      } finally { drop.classList.remove('is-busy'); }
    });
    input.addEventListener('change', () => send(input.files[0]));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); send(e.dataTransfer.files[0]); });
  } else {
    body.innerHTML = `<section class="card">
      <form class="note-form" id="c-note"><textarea name="text" rows="3" maxlength="4000" placeholder="Add a note: a call, a meeting, what was agreed…" required></textarea><button class="btn btn--sm">Add note</button></form>
      ${c.notes.length ? `<ul class="notes">${c.notes.map((n) => `<li><p>${esc(n.text).replace(/\n/g, '<br>')}</p><small>${esc(fmt(n.at))} · <button type="button" class="link link--danger" data-del-note="${esc(n.id)}">Delete</button></small></li>`).join('')}</ul>` : '<p class="muted pad">No notes yet.</p>'}
    </section>`;
    $('#c-note').addEventListener('submit', guard(async (e) => {
      e.preventDefault();
      client = await api(`/api/admin/clients/${c.id}/notes`, { method: 'POST', body: { text: e.target.text.value } });
      drawClient();
    }));
  }
}

/* ---------- client dialog ---------- */
const cDialog = $('#client-dialog');
const cForm = $('#client-form');
let cEditing = null;
for (const b of $$('[data-close]', cDialog)) b.addEventListener('click', () => cDialog.close());
async function openClientDialog(c, fill = {}) {
  if (!plans.length) await loadPlans().catch(() => {});
  cEditing = c;
  $('#client-title').textContent = c ? `Edit ${c.name}` : 'New client';
  $('#client-delete').hidden = !c;
  cForm.querySelector('.form__note').textContent = '';
  for (const sel of $$('select[data-options]', cForm)) {
    const opts = sel.dataset.options === 'statuses' ? STATUS : meta.industries;
    sel.innerHTML = Object.entries(opts).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
  }
  $('#client-plan').innerHTML = `<option value="">No plan / custom</option>${plans.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.price ? ` · ${esc(p.price)} ${esc(p.pricePeriod)}` : ''}</option>`).join('')}`;
  const v = c || { status: 'lead', industry: Object.keys(meta.industries)[0], type: 'company', planFeePeriod: 'year', orderFee: '30p + 3%' };
  for (const el of cForm.elements) {
    if (!el.name) continue;
    el.value = el.name === 'tags' ? (v.tags || []).join(', ') : (v[el.name] ?? '');
    if (el.name === 'contractRenews' && !el.value) el.value = 'yes';
    if (fill[el.name] && (el.tagName !== 'SELECT' || [...el.options].some((o) => o.value === fill[el.name]))) el.value = fill[el.name];
  }
  cDialog.showModal();
  cForm.elements.name.focus();
}
$('#client-plan').addEventListener('change', (e) => {
  const p = plans.find((x) => x.id === e.target.value);
  if (p) cForm.elements.planName.value = p.name;
});
cForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const note = cForm.querySelector('.form__note');
  if (!cForm.elements.name.value.trim()) { note.textContent = 'Give the client a name.'; return; }
  const body = Object.fromEntries([...cForm.elements].filter((el) => el.name).map((el) => [el.name, el.value]));
  try {
    const saved = cEditing
      ? await api(`/api/admin/clients/${cEditing.id}`, { method: 'PUT', body })
      : await api('/api/admin/clients', { method: 'POST', body });
    cDialog.close();
    toast(cEditing ? 'Client saved.' : 'Client added.');
    if (cEditing && client?.id === saved.id) { client = saved; drawClient(); } else go(`#/clients/${saved.id}`);
  } catch (err) { note.textContent = err.message; note.classList.add('is-error'); }
});
$('#client-delete').addEventListener('click', guard(async () => {
  if (!confirm(`Delete ${cEditing.name}? Their notes and documents you uploaded are deleted too. Agreements are kept but unlinked.`)) return;
  await api(`/api/admin/clients/${cEditing.id}`, { method: 'DELETE' });
  cDialog.close(); toast('Client deleted.'); go('#/clients');
}));

/* ---------- business categories ---------- */
const catDialog = $('#cat-dialog');
const catRow = (key, label) => `<li><input data-key="${esc(key)}" value="${esc(label)}" maxlength="60" aria-label="Category name" /><button type="button" class="link link--danger" data-cat-del>Remove</button></li>`;
function openCategories() {
  $('#cat-list').innerHTML = Object.entries(meta.industries).map(([k, l]) => catRow(k, l)).join('');
  catDialog.querySelector('.form__note').textContent = '';
  catDialog.showModal();
}
$('#cat-close').addEventListener('click', () => catDialog.close());
$('#cat-add').addEventListener('click', () => { $('#cat-list').insertAdjacentHTML('beforeend', catRow('', '')); $('#cat-list li:last-child input').focus(); });
$('#cat-list').addEventListener('click', (e) => { if (e.target.closest('[data-cat-del]')) e.target.closest('li').remove(); });
$('#cat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const items = $$('#cat-list input').map((i) => ({ key: i.dataset.key, label: i.value }));
    meta.industries = (await api('/api/admin/categories', { method: 'PUT', body: { items } })).industries;
    catDialog.close(); toast('Categories saved.'); route();
  } catch (err) { const n = catDialog.querySelector('.form__note'); n.textContent = err.message; n.classList.add('is-error'); }
});

/* ---------- agreements list ---------- */
let agFilter = '';
async function renderAgreements() {
  agFilter = query().get('status') ?? agFilter;
  setPage('Agreements', '', '<button class="btn btn--sm btn--ghost" data-act="ag-defaults">Default prices</button> <button class="btn btn--sm" data-act="new-agreement">+ New agreement</button>');
  await refreshCounts();
  const counts = Object.fromEntries(Object.keys(AG_STATUS).map((k) => [k, agreements.filter((a) => a.status === k).length]));
  $('#page').innerHTML = `
    <p class="muted intro">Fill in the details, sign for XTRIO, then send the link by email or WhatsApp. The client fills in their details, uploads ID and signs online. The signed copy is saved here and can't be changed.</p>
    <div class="toolbar"><div class="chips" id="ag-chips">
      <button type="button" data-status="" class="${agFilter ? '' : 'is-on'}">All <b>${agreements.length}</b></button>
      ${Object.entries(AG_STATUS).map(([k, l]) => `<button type="button" data-status="${k}" class="${agFilter === k ? 'is-on' : ''}">${l} <b>${counts[k]}</b></button>`).join('')}
    </div></div>
    <div class="card card--flush"><table class="table" id="ag-table"><thead><tr><th>Client</th><th>Status</th><th class="hide-sm">Reference</th><th class="hide-sm">Plan</th><th class="hide-md">Updated</th></tr></thead><tbody></tbody></table></div>`;
  drawAgRows();
  $('#ag-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-status]'); if (!b) return;
    agFilter = b.dataset.status;
    history.replaceState(null, '', agFilter ? `#/agreements?status=${agFilter}` : '#/agreements');
    for (const x of $$('#ag-chips button')) x.classList.toggle('is-on', x === b);
    drawAgRows();
  });
}
function drawAgRows() {
  const tb = $('#ag-table tbody'); if (!tb) return;
  const rows = agreements.filter((a) => !agFilter || a.status === agFilter);
  const cname = (id) => clients.find((c) => c.id === id)?.name;
  tb.innerHTML = rows.length ? rows.map((a) => `
    <tr data-open="agreement" data-id="${esc(a.id)}" tabindex="0">
      <td><div class="who"><span class="avatar">${esc(initials(cname(a.clientId) || a.client))}</span><span><b>${esc(cname(a.clientId) || a.client)}</b><small>${a.clientId ? esc(a.legalName || '') : '<span class="is-overdue">Not linked to a client</span>'}</small></span></div></td>
      <td>${pill(a.status, AG_STATUS[a.status])}${a.signedAt ? `<small>${esc(fmtDate(a.signedAt))}</small>` : ''}</td>
      <td class="hide-sm">${esc(a.reference)}</td><td class="hide-sm">Plan ${esc(a.plan)}</td><td class="hide-md">${esc(ago(a.updatedAt))}</td>
    </tr>`).join('') : `<tr><td colspan="5" class="empty-row">${agreements.length ? 'None with this status.' : 'No agreements yet.'}</td></tr>`;
}
$('#page').addEventListener('keydown', (e) => {
  const tr = e.target.closest('tr[data-open]');
  if (tr && e.key === 'Enter') tr.click();
});

/* ---------- plans ---------- */
async function loadPlans() { plans = await api('/api/admin/plans'); return plans; }
async function renderPlans() {
  setPage('Plans & pricing', '', '<a class="btn btn--sm btn--ghost" href="/#plans" target="_blank" rel="noopener">View on site ↗</a><button class="btn btn--sm" data-act="new-plan">+ Add plan</button>');
  await loadPlans();
  $('#page').innerHTML = `
    <p class="muted intro">Changes show on the website straight away. Hidden plans stay here but don't show on the site. ${me?.storage === 'mysql' ? 'Saved in your database.' : '<b>Saved in a file on the server.</b> Connect a database so plans survive redeploys (see README).'}</p>
    ${plans.length ? `<div class="plans">${plans.map((p) => `
      <button type="button" class="plan ${p.highlighted ? 'plan--hi' : ''}" data-plan="${esc(p.id)}">
        <span class="plan__top">${pill(p.visible ? 'active' : 'ended', p.visible ? 'Showing' : 'Hidden')}<span class="muted small">${p.category === 'custom' ? 'Custom build' : 'Restaurant'}</span></span>
        ${p.badge ? `<span class="plan__badge">${esc(p.badge)}</span>` : ''}
        <b class="plan__name">${esc(p.name)}</b>
        <span class="plan__price">${esc(p.price || '—')} <small>${esc(p.pricePeriod)}</small></span>
        <small class="muted">${p.showPrice ? 'Price shown on website' : 'Website shows “Get a quote”'}</small>
        ${p.priceNote ? `<small class="muted">${esc(p.priceNote)}</small>` : ''}
        <span class="plan__feat">${p.features.length} feature${p.features.length === 1 ? '' : 's'} · order ${p.sortOrder}</span>
        <span class="plan__edit">Edit plan</span>
      </button>`).join('')}</div>` : '<div class="empty"><p>No plans yet.</p><button class="btn" data-act="new-plan">Add your first plan</button></div>'}`;
  $('#page').querySelector('.plans')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-plan]'); if (b) openPlanDialog(plans.find((p) => p.id === b.dataset.plan));
  });
}
const pDialog = $('#plan-dialog');
const pForm = $('#plan-form');
const pNote = pForm.querySelector('.form__note');
let pEditing = null;
function openPlanDialog(plan) {
  pEditing = plan?.id ?? null;
  $('#dialog-title').textContent = plan ? `Edit ${plan.name}` : 'New plan';
  $('#delete-plan').hidden = !plan;
  pNote.textContent = '';
  const p = plan ?? { category: 'restaurant', visible: true, highlighted: false, sortOrder: (plans.at(-1)?.sortOrder ?? 0) + 10, features: [] };
  for (const el of pForm.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') el.checked = Boolean(p[el.name]);
    else if (el.name === 'features') el.value = (p.features || []).join('\n');
    else el.value = p[el.name] ?? '';
  }
  pDialog.showModal();
  pForm.elements.name.focus();
}
pForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!pForm.elements.name.value.trim()) { pNote.textContent = 'Please give the plan a name.'; return; }
  const body = {};
  for (const el of pForm.elements) if (el.name) body[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  body.features = body.features.split('\n').map((s) => s.trim()).filter(Boolean);
  try {
    if (pEditing) await api(`/api/admin/plans/${pEditing}`, { method: 'PUT', body });
    else await api('/api/admin/plans', { method: 'POST', body });
    pDialog.close(); toast('Plan saved.');
    if (location.hash.startsWith('#/plans')) await renderPlans(); else await loadPlans();
  } catch (err) { pNote.textContent = err.message; }
});
$('#cancel-plan').addEventListener('click', () => pDialog.close());
$('#delete-plan').addEventListener('click', guard(async () => {
  if (!confirm(`Delete "${pForm.elements.name.value}"? This can't be undone. Tip: untick "Show on website" to hide it instead.`)) return;
  await api(`/api/admin/plans/${pEditing}`, { method: 'DELETE' });
  pDialog.close(); toast('Plan deleted.'); await renderPlans();
}));


/* ---------- quote requests ---------- */
let quoteFilter = '';
async function renderQuotes() {
  setPage('Quote requests', '', '<a class="btn btn--sm btn--ghost" href="/#quote" target="_blank" rel="noopener">View form ↗</a>');
  const [{ items, statuses }, mail] = await Promise.all([api('/api/admin/quotes'), api('/api/admin/email')]);
  const counts = Object.fromEntries(Object.keys(statuses).map((k) => [k, items.filter((q) => q.status === k).length]));
  const shown = items.filter((q) => !quoteFilter || q.status === quoteFilter);
  $('#nav-quotes').textContent = counts.new || '';
  $('#page').innerHTML = `
    <p class="muted intro">Requests sent from the "Get a quote" form on your website. Reply, set a status as you go, and turn a good lead into a client in one click.</p>
    <section class="card mailbar ${mail.configured ? 'is-on' : ''}">
      <span class="mailbar__dot" aria-hidden="true"></span>
      <div><b>Email alerts ${mail.configured ? 'on' : 'off'}</b>
        <small>${mail.configured ? `Every new request is emailed to ${esc(mail.to)} (sent through ${esc(mail.host)}).` : `Add SMTP settings on Hostinger to get an email at ${esc(mail.to)} for every new request. See README, "Email alerts".`}</small></div>
      ${mail.configured ? '<button type="button" class="btn btn--sm btn--ghost" id="mail-test">Send test email</button>' : ''}
    </section>
    <div class="toolbar"><div class="chips" id="quote-chips">
      <button type="button" data-status="" class="${quoteFilter ? '' : 'is-on'}">All <b>${items.length}</b></button>
      ${Object.entries(statuses).map(([k, l]) => `<button type="button" data-status="${k}" class="${quoteFilter === k ? 'is-on' : ''}">${l} <b>${counts[k]}</b></button>`).join('')}
    </div></div>
    ${shown.length ? `<div class="quotes">${shown.map((q) => {
      const wa = waNumber(q.phone);
      const subject = encodeURIComponent(`Your XTRIO quote${q.package ? `: ${q.package}` : ''}`);
      return `<article class="card quote" data-id="${esc(q.id)}">
        <header class="quote__head">
          <span class="avatar">${esc(initials(q.business || q.name))}</span>
          <div><b>${esc(q.business || q.name)}</b><small>${esc(q.business ? q.name : '')}${q.business ? ' · ' : ''}${esc(ago(q.createdAt))}${q.emailed === false ? ` · <span title="${esc(q.emailError)}">email alert failed</span>` : ''}</small></div>
          <select class="quote__status" aria-label="Status">${Object.entries(statuses).map(([k, l]) => `<option value="${k}" ${q.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </header>
        <dl class="quote__facts">
          ${q.package ? `<div><dt>Interested in</dt><dd>${esc(q.package)}</dd></div>` : ''}
          ${q.budget ? `<div><dt>Budget</dt><dd>${esc(q.budget)}</dd></div>` : ''}
          ${q.timeline ? `<div><dt>Timeline</dt><dd>${esc(q.timeline)}</dd></div>` : ''}
          <div><dt>Email</dt><dd><a href="mailto:${esc(q.email)}?subject=${subject}">${esc(q.email)}</a></dd></div>
          ${q.phone ? `<div><dt>Phone</dt><dd><a href="tel:${esc(q.phone)}">${esc(q.phone)}</a></dd></div>` : ''}
          ${q.website ? `<div><dt>Current website</dt><dd>${esc(q.website)}</dd></div>` : ''}
        </dl>
        <p class="quote__msg">${esc(q.message)}</p>
        <label class="quote__notes">Your notes<textarea rows="2" placeholder="Price discussed, next steps…">${esc(q.notes)}</textarea></label>
        <footer class="quote__actions">
          <a class="btn btn--sm" href="mailto:${esc(q.email)}?subject=${subject}">Reply by email</a>
          ${wa ? `<a class="btn btn--sm btn--ghost" href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
          ${q.clientId ? `<a class="btn btn--sm btn--ghost" href="#/clients/${esc(q.clientId)}">Open client</a>` : '<button type="button" class="btn btn--sm btn--ghost" data-q="client">Make client</button>'}
          <span></span>
          <button type="button" class="btn btn--sm btn--danger" data-q="delete">Delete</button>
        </footer>
      </article>`;
    }).join('')}</div>` : `<div class="empty"><h2>${items.length ? 'Nothing here' : 'No quote requests yet'}</h2><p>${items.length ? 'No requests with this status.' : 'When someone fills in the quote form on your website, it shows up here.'}</p></div>`}`;

  $('#mail-test')?.addEventListener('click', guard(async (e) => {
    e.target.disabled = true;
    try { const r = await api('/api/admin/email/test', { method: 'POST' }); toast(`Test email sent to ${r.to}.`); } finally { e.target.disabled = false; }
  }));
  $('#quote-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-status]'); if (!b) return;
    quoteFilter = b.dataset.status; renderQuotes().catch((err) => toast(err.message, true));
  });
  const list = $('#page .quotes');
  if (!list) return;
  list.addEventListener('change', guard(async (e) => {
    const card = e.target.closest('.quote');
    if (e.target.matches('.quote__status')) { await api(`/api/admin/quotes/${card.dataset.id}`, { method: 'PUT', body: { status: e.target.value } }); toast('Status updated.'); refreshCounts(); }
    if (e.target.matches('textarea')) { await api(`/api/admin/quotes/${card.dataset.id}`, { method: 'PUT', body: { notes: e.target.value } }); toast('Notes saved.'); }
  }));
  list.addEventListener('click', guard(async (e) => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    const card = b.closest('.quote'); const id = card.dataset.id;
    if (b.dataset.q === 'delete') {
      if (!confirm('Delete this quote request? This can\'t be undone.')) return;
      await api(`/api/admin/quotes/${id}`, { method: 'DELETE' }); toast('Quote request deleted.'); await renderQuotes();
    } else if (b.dataset.q === 'client') {
      const r = await api(`/api/admin/quotes/${id}/client`, { method: 'POST' });
      toast('Client added as a lead.'); go(`#/clients/${r.clientId}`);
    }
  }));
}

/* ---------- activity ---------- */
async function renderActivity() {
  setPage('Activity log');
  const type = query().get('type') || '';
  const items = await api(`/api/admin/activity?limit=300${type ? `&type=${encodeURIComponent(type)}` : ''}`);
  const filters = { '': 'Everything', login: 'Sign-ins', quote: 'Quotes', client: 'Clients', agreement: 'Agreements', plan: 'Plans' };
  $('#page').innerHTML = `
    <div class="toolbar"><div class="chips">${Object.entries(filters).map(([k, l]) => `<a href="#/activity${k ? `?type=${k}` : ''}" class="${type === k ? 'is-on' : ''}">${l}</a>`).join('')}</div></div>
    <section class="card">${activityList(items)}</section>
    <p class="muted small">The newest 2,000 entries are kept.</p>`;
}

/* ---------- security ---------- */
async function renderSecurity() {
  setPage('Security & backup');
  const [sessions, fails, saved] = await Promise.all([api('/api/admin/sessions'), api('/api/admin/activity?type=login.failed&limit=10'), api('/api/admin/backups')]);
  $('#page').innerHTML = `
    <div class="grid2">
      <section class="card card--flush">
        <div class="card__head pad"><h2>Signed-in devices</h2>${sessions.length > 1 ? '<button class="btn btn--sm btn--ghost" id="revoke-others">Sign out all others</button>' : ''}</div>
        <table class="table"><tbody>${sessions.map((s) => `
          <tr><td><b>${esc(s.device)}</b>${s.current ? ' <span class="pill pill--active">This device</span>' : ''}<small>IP ${esc(s.ip)} · signed in ${esc(fmt(s.createdAt))} · last active ${esc(ago(s.lastSeen))}</small></td>
          <td class="num">${s.current ? '' : `<button class="link link--danger" data-revoke="${esc(s.id)}">Sign out</button>`}</td></tr>`).join('')}</tbody></table>
      </section>
      <section class="card">
        <div class="card__head"><h2>Recent failed sign-ins</h2></div>
        ${fails.length ? activityList(fails) : '<p class="muted pad">None. 👍</p>'}
      </section>
    </div>
    <div class="grid2">
      <section class="card">
        <div class="card__head"><h2>How sign-in is protected</h2></div>
        <ul class="checks">
          <li>Each sign-in gets a random session key. Only a hash of it is stored, so the database alone can't be used to sign in.</li>
          <li>Sessions end after ${me.session?.idleMinutes || 120} minutes of no activity, and after 12 hours in any case.</li>
          <li>5 wrong passwords from one connection lock sign-in for 15 minutes, doubling each time. All attempts are logged.</li>
          <li>Cookies are HttpOnly, SameSite=Strict and Secure on HTTPS, and every change needs an admin-only request header.</li>
          <li>${me.passwordHashed ? '<b>Password is stored as a hash</b> (ADMIN_PASSWORD_HASH).' : '<b>Tip:</b> store the password as a hash instead of plain text. Run <code>npm run hash-password</code>, put the result in <code>ADMIN_PASSWORD_HASH</code> on Hostinger and remove <code>ADMIN_PASSWORD</code>.'}</li>
        </ul>
      </section>
      <section class="card">
        <div class="card__head"><h2>Backup</h2></div>
        ${saved.possible ? `<p class="pad">A locked copy of everything except uploaded documents is saved on the server every night. The newest ${saved.keep} are kept. Download one now and then, so you also have a copy if the server is lost, and keep it private.</p>
        ${saved.backups.length ? `<ul class="feed">${saved.backups.map((b) => `<li><span class="feed__dot"></span><span><b>${esc(fmt(new Date(b.at).toISOString()))}</b><small>${b.kb} KB · <a class="link" href="/api/admin/backups/${esc(b.name)}" download>Download</a></small></span></li>`).join('')}</ul>` : '<p class="pad muted">No nightly backup yet. The first one is made a few minutes after the website starts.</p>'}
        <p class="pad"><button type="button" class="btn btn--sm" id="backup-now">Make a backup now</button></p>` : ''}
        <p class="pad">Or download everything as a file you can read (clients, notes, agreements with signatures, plans) as JSON. Uploaded ID documents aren't included. Keep the file somewhere private.</p>
        <p class="pad"><a class="btn btn--sm" href="/api/admin/export" download>Download backup</a></p>
        <p class="pad muted small">Storage: ${me.storage === 'mysql' ? 'MySQL database' : 'files on the server (connect a database so data survives redeploys)'}.</p>
      </section>
    </div>`;
  $('#backup-now')?.addEventListener('click', guard(async (e) => {
    e.target.disabled = true;
    try { await api('/api/admin/backups', { method: 'POST' }); toast('Backup saved.'); await renderSecurity(); } finally { e.target.disabled = false; }
  }));
  $('#revoke-others')?.addEventListener('click', guard(async () => {
    const r = await api('/api/admin/sessions/revoke-others', { method: 'POST' });
    toast(`Signed out ${r.count} other session${r.count === 1 ? '' : 's'}.`); renderSecurity();
  }));
  $('#page').querySelector('table').addEventListener('click', guard(async (e) => {
    const b = e.target.closest('[data-revoke]'); if (!b) return;
    await api(`/api/admin/sessions/${b.dataset.revoke}`, { method: 'DELETE' });
    toast('Signed out.'); renderSecurity();
  }));
}

/* ---------- global search ---------- */
const search = $('#search'); const results = $('#search-results');
search.addEventListener('input', () => {
  const q = search.value.trim().toLowerCase();
  if (q.length < 2) { results.hidden = true; return; }
  const cs = clients.filter((c) => [c.name, c.legalName, c.contactName, c.email, c.phone, c.website, ...(c.tags || [])].join(' ').toLowerCase().includes(q)).slice(0, 6);
  const as = agreements.filter((a) => [a.client, a.legalName, a.reference].join(' ').toLowerCase().includes(q)).slice(0, 4);
  results.innerHTML = (cs.length || as.length)
    ? [...cs.map((c) => `<a href="#/clients/${esc(c.id)}"><span class="avatar">${esc(initials(c.name))}</span><span><b>${esc(c.name)}</b><small>Client · ${esc(STATUS[c.status])}</small></span></a>`),
      ...as.map((a) => `<button type="button" data-open="agreement" data-id="${esc(a.id)}"><span class="avatar avatar--doc">A</span><span><b>${esc(a.client)}</b><small>Agreement ${esc(a.reference)} · ${esc(AG_STATUS[a.status])}</small></span></button>`)].join('')
    : '<p class="muted pad">No matches.</p>';
  results.hidden = false;
});
results.addEventListener('click', (e) => {
  const b = e.target.closest('[data-open]');
  if (b) openAgreement(b.dataset.id).catch((err) => toast(err.message, true));
  results.hidden = true; search.value = '';
});
document.addEventListener('click', (e) => { if (!e.target.closest('.top__search')) results.hidden = true; });
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.closest('input, textarea, select') && !$('#app').hidden) { e.preventDefault(); search.focus(); }
  if (e.key === 'Escape') { results.hidden = true; }
});

/* ---------- agreement dialog ---------- */
const agDialog = $('#ag-dialog');
const agForm = $('#ag-form');
const agNote = agForm.querySelector('.form__note');
let ag = null;
const linkFor = (a) => `${location.origin}/agreement/${a.token}`;

function fillAgreement(a) {
  ag = a;
  const editable = a.status === 'draft' || a.status === 'sent';
  $('#ag-title').textContent = `${a.client} · ${AG_STATUS[a.status]}`;
  $('#ag-meta').textContent = `Ref. ${a.reference} · created ${fmt(a.createdAt)}${a.sentAt ? ` · sent ${fmt(a.sentAt)}` : ''}${a.providerSignature ? ` · signed for XTRIO by ${a.providerSignature.name}` : ''}`;
  $('#ag-client').innerHTML = `<option value="">Not linked</option>${clients.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}`;
  $('#ag-client').value = a.clientId || '';
  for (const el of agForm.querySelectorAll('#ag-fields [name]')) el.value = a.data[el.name] ?? '';
  $('#ag-fields').disabled = !editable;
  agNote.textContent = a.status === 'draft' && a.missing.length ? `Still to fill in before sending: ${a.missing.join(', ')}.` : '';
  agNote.classList.toggle('is-error', false);

  const shareable = a.status === 'sent' || a.status === 'signed';
  $('#ag-share').hidden = !shareable;
  if (shareable) {
    const link = linkFor(a);
    const who = a.data.clientSignatoryName ? a.data.clientSignatoryName.split(' ')[0] : 'there';
    const msg = a.status === 'signed'
      ? `Hi ${who}, here is your signed XTRIO service agreement (ref. ${a.reference}) for your records: ${link}`
      : `Hi ${who}, here is your XTRIO service agreement (ref. ${a.reference}) for ${a.data.clientTradingName || a.data.clientLegalName}. Please read it and sign online here: ${link}`;
    $('#ag-link').value = link;
    $('#ag-wa').href = `https://wa.me/${waNumber(a.data.clientPhone)}?text=${encodeURIComponent(msg)}`;
    $('#ag-mail').href = `mailto:${encodeURIComponent(a.data.clientEmail)}?subject=${encodeURIComponent(`XTRIO service agreement ${a.reference}`)}&body=${encodeURIComponent(`${msg}\n\nAny questions, just reply to this email.\n\n${a.data.providerName}\nXTRIO · ${a.data.providerWebsite}`)}`;
    $('#ag-open').href = link;
  }
  const sig = a.signature;
  $('#ag-signed').hidden = !sig;
  if (sig) {
    $('#ag-signed').innerHTML = `<p><b>Signed by ${esc(sig.name)}${sig.position ? `, ${esc(sig.position)}` : ''}</b> on ${esc(fmt(sig.signedAt))}</p>
      ${sig.image ? `<img src="${esc(sig.image)}" alt="Client signature" />` : ''}
      <p>Email ${esc(sig.email)} · IP ${esc(sig.ip)} · fingerprint ${esc(String(sig.hash).slice(0, 16))}…</p>
      <p>${esc(sig.userAgent)}</p>`;
  }
  const docs = a.files || [];
  const kinds = { id: 'Photo ID', address: 'Proof of address' };
  $('#ag-docs').hidden = !docs.length;
  $('#ag-docs').innerHTML = `<p><b>Client documents</b> (private, only visible here)</p>${docs.map((f) => `
    <div class="ag-doc"><span>${esc(kinds[f.kind] || f.kind)} · ${esc(f.name)} · ${Math.max(1, Math.round(f.size / 1024))} KB · ${esc(fmt(f.createdAt))}</span>
    <span><a href="/api/admin/agreements/${esc(a.id)}/files/${esc(f.id)}" target="_blank" rel="noopener">View</a>
    <a href="/api/admin/agreements/${esc(a.id)}/files/${esc(f.id)}?download=1">Download</a>
    <button type="button" data-del-file="${esc(f.id)}">Delete</button></span></div>`).join('')}`;
  $('#ag-delete').hidden = a.status === 'signed';
  $('#ag-cancel').hidden = !(a.status === 'draft' || a.status === 'sent');
  $('#ag-save').hidden = !editable;
  $('#ag-send').hidden = !editable;
  $('#ag-send').textContent = a.status === 'sent' ? 'Re-sign & update' : 'Sign & get link';
}
function agFormData() {
  const out = {};
  for (const el of agForm.querySelectorAll('#ag-fields [name]')) out[el.name] = el.value;
  return out;
}
let agChanged = false;
async function saveAgreement() {
  const a = await api(`/api/admin/agreements/${ag.id}`, { method: 'PUT', body: { data: agFormData() } });
  fillAgreement({ ...a, files: ag.files }); agChanged = true;
  return a;
}
const agTry = (fn) => async (e) => {
  agNote.classList.remove('is-error');
  try { await fn(e); } catch (err) { agNote.classList.add('is-error'); agNote.textContent = err.message; }
};
async function openAgreement(id) {
  if (!clients.length) await refreshCounts();
  fillAgreement(await api(`/api/admin/agreements/${id}`));
  agChanged = false;
  agDialog.showModal();
  agDialog.scrollTop = 0;
}
const newAgreement = guard(async (clientId) => {
  if (!clients.length) await refreshCounts();
  const data = clientId ? await api(`/api/admin/clients/${clientId}/agreement-data`) : {};
  const a = await api('/api/admin/agreements', { method: 'POST', body: { data, clientId } });
  fillAgreement({ ...a, files: [] }); agChanged = true;
  agDialog.showModal();
  agNote.textContent = clientId ? 'Filled in from the client\'s details. Check the fees and start date, then sign and get the link.' : agNote.textContent;
});
agDialog.addEventListener('close', () => { if (agChanged) route(); });
$('#ag-client').addEventListener('change', agTry(async (e) => {
  await api(`/api/admin/agreements/${ag.id}/client`, { method: 'PUT', body: { clientId: e.target.value || null } });
  ag.clientId = e.target.value || null; agChanged = true;
  agNote.textContent = e.target.value ? 'Linked to client.' : 'Unlinked.';
}));
$('#ag-close').addEventListener('click', () => agDialog.close());
$('#ag-save').addEventListener('click', agTry(async () => { await saveAgreement(); agNote.textContent = 'Saved.'; }));
$('#ag-preview').addEventListener('click', agTry(async () => {
  if (ag.status === 'draft' || ag.status === 'sent') await saveAgreement();
  window.open(linkFor(ag), '_blank', 'noopener');
}));
$('#ag-send').addEventListener('click', agTry(async () => {
  const a = await saveAgreement();
  if (a.missing.length) throw new Error(`Fill these in first: ${a.missing.join(', ')}.`);
  const name = prompt(`Sign for XTRIO: type your full name to sign this agreement for ${a.client}.`, a.data.providerName);
  if (name === null) return;
  fillAgreement({ ...(await api(`/api/admin/agreements/${a.id}/send`, { method: 'POST', body: { name } })), files: ag.files });
  agNote.textContent = 'Signed for XTRIO. Send the link below by WhatsApp or email.';
}));
$('#ag-docs').addEventListener('click', agTry(async (e) => {
  const b = e.target.closest('[data-del-file]'); if (!b) return;
  if (!confirm('Delete this document for good? Do this when you no longer need it, or if the client asks.')) return;
  await api(`/api/admin/agreements/${ag.id}/files/${b.dataset.delFile}`, { method: 'DELETE' });
  fillAgreement(await api(`/api/admin/agreements/${ag.id}`)); agChanged = true;
}));
$('#ag-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#ag-link').value); agNote.textContent = 'Link copied.'; } catch { $('#ag-link').select(); }
});
$('#ag-cancel').addEventListener('click', agTry(async () => {
  if (!confirm('Withdraw this agreement? The client link will stop working.')) return;
  fillAgreement({ ...(await api(`/api/admin/agreements/${ag.id}/cancel`, { method: 'POST' })), files: ag.files }); agChanged = true;
}));
$('#ag-dup').addEventListener('click', agTry(async () => {
  fillAgreement({ ...(await api(`/api/admin/agreements/${ag.id}/copy`, { method: 'POST' })), files: [] }); agChanged = true;
  agNote.textContent = 'Copy created as a new draft.';
}));
$('#ag-delete').addEventListener('click', agTry(async () => {
  if (!confirm(`Delete this agreement for ${ag.client}? This can't be undone.`)) return;
  await api(`/api/admin/agreements/${ag.id}`, { method: 'DELETE' }); agChanged = true; agDialog.close();
}));

/* ---------- start ---------- */
async function start() {
  me = await api('/api/admin/me');
  if (!me.configured) return showLogin('Admin is not set up yet. Add an ADMIN_PASSWORD environment variable on the server.');
  if (!me.loggedIn) return showLogin();
  meta = await api('/api/admin/meta');
  $('#login-view').hidden = true;
  $('#app').hidden = false;
  // Old links from the tabbed admin
  if (location.hash === '#agreements') history.replaceState(null, '', '#/agreements');
  linkThisPhone(api).catch((e) => toast(e.message, true));
  await route();
}
start().catch((err) => showLogin(err.message));
