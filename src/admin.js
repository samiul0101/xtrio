import '@fontsource-variable/inter';
import './style.css';
import './admin.css';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.endsWith('/login')) { showLogin(); throw new Error(data.error || 'Please log in.'); }
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

/* ---------- views ---------- */
function showLogin(msg = '') {
  $('#login-view').hidden = false;
  $('#plans-view').hidden = true;
  $('#logout').hidden = true;
  $('#login-form .form__note').textContent = msg;
  $('#login-form input').focus();
}
async function showPlans() {
  $('#login-view').hidden = true;
  $('#plans-view').hidden = false;
  $('#logout').hidden = false;
  await renderPlans();
}

let plans = [];
async function renderPlans() {
  plans = await api('/api/admin/plans');
  const rows = $('#plan-rows');
  if (!plans.length) { rows.innerHTML = '<p class="admin__empty">No plans yet. Add your first plan.</p>'; return; }
  rows.innerHTML = plans.map((p) => `
    <button class="admin__row" data-id="${esc(p.id)}">
      <span class="admin__name">${esc(p.name)}${p.highlighted ? ' <em>Highlighted</em>' : ''}</span>
      <span class="admin__cat">${p.category === 'custom' ? 'Custom' : 'Restaurant'}</span>
      <span class="admin__price">${esc(p.price)} <small>${esc(p.pricePeriod)}</small></span>
      <span class="admin__status ${p.visible ? 'is-on' : ''}">${p.visible ? 'Showing' : 'Hidden'}</span>
      <span class="admin__edit">Edit</span>
    </button>`).join('');
}

/* ---------- edit dialog ---------- */
const dialog = $('#plan-dialog');
const form = $('#plan-form');
const note = form.querySelector('.form__note');
let editingId = null;

function openDialog(plan) {
  editingId = plan?.id ?? null;
  $('#dialog-title').textContent = plan ? `Edit ${plan.name}` : 'New plan';
  $('#delete-plan').hidden = !plan;
  note.textContent = '';
  const p = plan ?? { category: 'restaurant', visible: true, highlighted: false, sortOrder: (plans.at(-1)?.sortOrder ?? 0) + 10, features: [] };
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') el.checked = Boolean(p[el.name]);
    else if (el.name === 'features') el.value = (p.features || []).join('\n');
    else el.value = p[el.name] ?? '';
  }
  dialog.showModal();
  form.elements.name.focus();
}

function formData() {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    out[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  out.features = out.features.split('\n').map((s) => s.trim()).filter(Boolean);
  return out;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!form.elements.name.value.trim()) { note.textContent = 'Please give the plan a name.'; return; }
  try {
    const body = formData();
    if (editingId) await api(`/api/admin/plans/${editingId}`, { method: 'PUT', body });
    else await api('/api/admin/plans', { method: 'POST', body });
    dialog.close();
    await renderPlans();
  } catch (err) { note.textContent = err.message; }
});
$('#cancel-plan').addEventListener('click', () => dialog.close());
$('#delete-plan').addEventListener('click', async () => {
  const name = form.elements.name.value;
  if (!confirm(`Delete "${name}"? This can't be undone. Tip: untick "Show on website" to hide it instead.`)) return;
  try {
    await api(`/api/admin/plans/${editingId}`, { method: 'DELETE' });
    dialog.close();
    await renderPlans();
  } catch (err) { note.textContent = err.message; }
});

$('#plan-rows').addEventListener('click', (e) => {
  const row = e.target.closest('[data-id]');
  if (row) openDialog(plans.find((p) => p.id === row.dataset.id));
});
$('#new-plan').addEventListener('click', () => openDialog(null));

/* ---------- auth ---------- */
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const n = e.target.querySelector('.form__note');
  try {
    await api('/api/admin/login', { method: 'POST', body: { password: e.target.password.value } });
    e.target.reset();
    await showPlans();
  } catch (err) { n.textContent = err.message; }
});
$('#logout').addEventListener('click', async () => {
  await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
  showLogin('Logged out.');
});

(async () => {
  try {
    const me = await api('/api/admin/me');
    if (!me.configured) return showLogin('Admin is not set up yet. Add an ADMIN_PASSWORD environment variable on the server.');
    $('#storage-note').textContent = me.storage === 'mysql'
      ? 'Plans are saved in your database.'
      : 'Plans are saved in a file on the server. Connect a database so they survive redeploys (see README).';
    if (me.loggedIn) await showPlans(); else showLogin();
  } catch (err) { showLogin(err.message); }
})();
