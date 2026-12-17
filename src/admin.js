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
  $('#agreements-view').hidden = true;
  $('#tabs').hidden = true;
  $('#logout').hidden = true;
  $('#login-form .form__note').textContent = msg;
  $('#login-form input').focus();
}
async function showPlans() {
  $('#login-view').hidden = true;
  $('#logout').hidden = false;
  $('#tabs').hidden = false;
  await showTab(location.hash === '#agreements' ? 'agreements' : 'plans');
}
async function showTab(tab) {
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('is-active', b.dataset.tab === tab);
  $('#plans-view').hidden = tab !== 'plans';
  $('#agreements-view').hidden = tab !== 'agreements';
  history.replaceState(null, '', tab === 'agreements' ? '#agreements' : location.pathname);
  if (tab === 'agreements') await renderAgreements(); else await renderPlans();
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab).catch(() => {}); });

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

/* ---------- client agreements ---------- */
const STATUS = { draft: 'Draft', sent: 'Waiting for signature', signed: 'Signed', cancelled: 'Withdrawn' };
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
let agreements = [];
async function renderAgreements() {
  agreements = await api('/api/admin/agreements');
  const rows = $('#agreement-rows');
  if (!agreements.length) { rows.innerHTML = '<p class="admin__empty">No agreements yet. Create your first one.</p>'; return; }
  rows.innerHTML = agreements.map((a) => `
    <button class="admin__row admin__row--ag" data-id="${esc(a.id)}">
      <span class="admin__name">${esc(a.client)}<br><small class="admin__cat">${esc(a.reference)}</small></span>
      <span class="admin__cat">${esc(a.legalName || '')}</span>
      <span class="admin__price">Plan ${esc(a.plan)}</span>
      <span class="admin__status is-${esc(a.status)}">${STATUS[a.status] || esc(a.status)}${a.status === 'signed' ? `<br><small>${esc(fmt(a.signedAt))}</small>` : ''}</span>
      <span class="admin__edit">Open</span>
    </button>`).join('');
}

const agDialog = $('#ag-dialog');
const agForm = $('#ag-form');
const agNote = agForm.querySelector('.form__note');
let ag = null;
const linkFor = (a) => `${location.origin}/agreement/${a.token}`;
const waNumber = (phone) => {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = `44${d.slice(1)}`;
  return /^447\d{9}$/.test(d) ? d : '';
};

function fillAgreement(a) {
  ag = a;
  const editable = a.status === 'draft' || a.status === 'sent';
  $('#ag-title').textContent = `${a.client} · ${STATUS[a.status]}`;
  $('#ag-meta').textContent = `Ref. ${a.reference} · created ${fmt(a.createdAt)}${a.sentAt ? ` · sent ${fmt(a.sentAt)}` : ''}${a.providerSignature ? ` · signed for XTRIO by ${a.providerSignature.name}` : ''}`;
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
  $('#ag-docs').innerHTML = `<p><b>Client documents</b> (private, only visible here)</p>` + docs.map((f) => `
    <div class="ag-doc"><span>${esc(kinds[f.kind] || f.kind)} · ${esc(f.name)} · ${Math.max(1, Math.round(f.size / 1024))} KB · ${esc(fmt(f.createdAt))}</span>
    <span><a href="/api/admin/agreements/${esc(a.id)}/files/${esc(f.id)}" target="_blank" rel="noopener">View</a>
    <a href="/api/admin/agreements/${esc(a.id)}/files/${esc(f.id)}?download=1">Download</a>
    <button type="button" data-del-file="${esc(f.id)}">Delete</button></span></div>`).join('');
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
async function saveAgreement() {
  const a = await api(`/api/admin/agreements/${ag.id}`, { method: 'PUT', body: { data: agFormData() } });
  fillAgreement(a); renderAgreements().catch(() => {});
  return a;
}
const agTry = (fn) => async (e) => {
  agNote.classList.remove('is-error');
  try { await fn(e); } catch (err) { agNote.classList.add('is-error'); agNote.textContent = err.message; }
};

async function openAgreement(id) {
  fillAgreement(await api(`/api/admin/agreements/${id}`));
  agDialog.showModal();
  agDialog.scrollTop = 0;
}
$('#agreement-rows').addEventListener('click', (e) => {
  const row = e.target.closest('[data-id]');
  if (row) openAgreement(row.dataset.id).catch((err) => alert(err.message));
});
$('#new-agreement').addEventListener('click', async () => {
  try { const a = await api('/api/admin/agreements', { method: 'POST', body: { data: {} } }); await renderAgreements(); fillAgreement(a); agDialog.showModal(); } catch (err) { alert(err.message); }
});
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
  fillAgreement(await api(`/api/admin/agreements/${a.id}/send`, { method: 'POST', body: { name } }));
  await renderAgreements();
  agNote.textContent = 'Signed for XTRIO. Send the link below by WhatsApp or email.';
}));
$('#ag-docs').addEventListener('click', agTry(async (e) => {
  const b = e.target.closest('[data-del-file]'); if (!b) return;
  if (!confirm('Delete this document for good? Do this when you no longer need it, or if the client asks.')) return;
  await api(`/api/admin/agreements/${ag.id}/files/${b.dataset.delFile}`, { method: 'DELETE' });
  fillAgreement(await api(`/api/admin/agreements/${ag.id}`));
}));
$('#ag-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#ag-link').value); agNote.textContent = 'Link copied.'; } catch { $('#ag-link').select(); }
});
$('#ag-cancel').addEventListener('click', agTry(async () => {
  if (!confirm('Withdraw this agreement? The client link will stop working.')) return;
  fillAgreement(await api(`/api/admin/agreements/${ag.id}/cancel`, { method: 'POST' })); await renderAgreements();
}));
$('#ag-dup').addEventListener('click', agTry(async () => {
  fillAgreement(await api(`/api/admin/agreements/${ag.id}/copy`, { method: 'POST' })); await renderAgreements();
  agNote.textContent = 'Copy created as a new draft.';
}));
$('#ag-delete').addEventListener('click', agTry(async () => {
  if (!confirm(`Delete this agreement for ${ag.client}? This can't be undone.`)) return;
  await api(`/api/admin/agreements/${ag.id}`, { method: 'DELETE' }); agDialog.close(); await renderAgreements();
}));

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
