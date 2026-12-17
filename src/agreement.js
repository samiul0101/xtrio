import '@fontsource-variable/inter';
import './style.css';
import './agreement.css';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London', timeZoneName: 'short' });
const token = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '');
const banner = $('#banner');
let current = null;

function setBanner(text, kind = '') {
  banner.textContent = text;
  banner.className = `sign-banner${kind ? ` is-${kind}` : ''}`;
}

function sigBlock(title, party, sig, fallback) {
  if (!sig) return `<div class="sig"><h3>${esc(title)}</h3><p>${esc(party)}</p><p class="sig-meta">${esc(fallback)}</p></div>`;
  const mark = sig.image ? `<img src="${esc(sig.image)}" alt="Signature of ${esc(sig.name)}" />` : `<span class="sig-typed">${esc(sig.name)}</span>`;
  return `<div class="sig"><h3>${esc(title)}</h3><p>${esc(party)}</p>${mark}
    <p><b>${esc(sig.name)}</b>${sig.position ? `, ${esc(sig.position)}` : ''}</p>
    <p class="sig-meta">Signed electronically on ${esc(when(sig.signedAt))}${sig.email ? ` · ${esc(sig.email)}` : ''}</p>
    ${sig.hash ? `<p class="sig-meta">Document fingerprint (SHA-256): ${esc(sig.hash.slice(0, 32))}…</p>` : ''}</div>`;
}

function render(d) {
  current = d;
  document.title = `Service agreement ${d.reference} | XTRIO`;
  $('#doc').innerHTML = d.html;
  $('#sigs').innerHTML =
    sigBlock('Signed for XTRIO', d.provider.company, d.providerSignature && { ...d.providerSignature, position: 'Owner' }, 'Not signed yet') +
    sigBlock('Signed for the Client', d.client.company, d.signature, 'Awaiting signature');
  $('#paper').hidden = false;
  $('#print').hidden = false;
  const form = $('#sign-form');
  if (d.status === 'signed') {
    setBanner(`Signed on ${when(d.signature.signedAt)}. Keep a copy for your records using "Download / print".`, 'ok');
    form.hidden = true; $('#details-form').hidden = true; $('#after').hidden = false;
  } else if (d.preview) {
    setBanner('Preview only: this draft can\'t be signed until it\'s sent from the admin.', 'warn');
    form.hidden = true;
  } else if (d.status === 'cancelled') {
    setBanner('This agreement has been withdrawn.', 'warn'); form.hidden = true;
  } else {
    const df = $('#details-form');
    df.hidden = false;
    if (!df.dataset.filled) {
      for (const [k, v] of Object.entries(d.details)) if (df.elements[k]) df.elements[k].value = v ?? '';
      if (!d.details.clientLegalName && d.details.clientType === 'individual') df.elements.clientLegalName.value = d.details.clientSignatoryName || '';
      df.dataset.filled = '1'; syncType();
    }
    const ready = !d.missing.length;
    form.hidden = !ready;
    setBanner(ready
      ? `Agreement ${d.reference}. Please read it, check your details, then sign in step 2 at the bottom.`
      : `Agreement ${d.reference}. Please read it, then fill in your business details at the bottom so you can sign.`);
    $('#authority-text').textContent = `I confirm I am entitled to sign this agreement for ${d.client.company || 'the client named above'}${d.details.clientType === 'individual' ? ' and that I will be personally responsible under it' : ''}.`;
    if (ready) setupPad();
  }
}

function syncType() {
  const df = $('#details-form'); const company = df.elements.clientType.value === 'company';
  df.querySelector('[data-company]').hidden = !company;
  df.querySelector('[data-label-legal]').textContent = company ? 'Company name (as registered)' : 'Your full legal name';
  df.querySelector('[data-label-address]').textContent = company ? 'Registered office address' : 'Your home or main address';
}
$('#details-form').elements.clientType.addEventListener('change', syncType);
$('#details-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const df = e.target; const note = df.querySelector('.form__note'); const btn = df.querySelector('button[type=submit]');
  const body = {}; for (const el of df.elements) if (el.name) body[el.name] = el.value;
  if (body.clientType === 'individual') body.clientCompanyNumber = '';
  btn.disabled = true; note.classList.remove('is-error'); note.textContent = 'Saving…';
  try {
    const res = await fetch(`/api/agreements/${encodeURIComponent(token)}/details`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
    await load();
    if (data.missing.length) { note.classList.add('is-error'); note.textContent = `Saved. Still needed: ${data.missing.join(', ')}.`; }
    else { note.textContent = 'Saved. The agreement above now shows your details. Please check it, then sign below.'; $('#sign-form').scrollIntoView({ behavior: 'smooth' }); }
  } catch (err) { note.classList.add('is-error'); note.textContent = err.message; }
  btn.disabled = false;
});

/* ---------- signature pad ---------- */
let drawn = false;
let padReady = false;
function setupPad() {
  if (padReady) return; padReady = true;
  const c = $('#pad'); const ctx = c.getContext('2d');
  const size = () => {
    const r = c.getBoundingClientRect(); const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0B1533';
    drawn = false;
  };
  size(); window.addEventListener('resize', () => { if (!drawn) size(); });
  let down = false; let last = null;
  const pt = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  c.addEventListener('pointerdown', (e) => { down = true; last = pt(e); c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.arc(last.x, last.y, 1.1, 0, Math.PI * 2); ctx.fill(); });
  c.addEventListener('pointermove', (e) => {
    if (!down) return; const p = pt(e);
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; drawn = true;
  });
  const up = () => { down = false; };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  $('#clear').addEventListener('click', () => { ctx.clearRect(0, 0, c.width, c.height); drawn = false; });
}

$('#sign-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target; const note = form.querySelector('.form__note'); note.classList.add('is-error');
  if (!drawn) { note.textContent = 'Please draw your signature in the box.'; return; }
  const btn = form.querySelector('button[type=submit]'); btn.disabled = true; note.classList.remove('is-error'); note.textContent = 'Signing…';
  try {
    const res = await fetch(`/api/agreements/${encodeURIComponent(token)}/sign`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agree: form.agree.checked, authority: form.authority.checked, hash: current.hash, image: $('#pad').toDataURL('image/png'),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
    await load(); window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) { note.classList.add('is-error'); note.textContent = err.message; btn.disabled = false; }
});
for (const id of ['#print', '#print2']) $(id).addEventListener('click', () => window.print());

async function load() {
  try {
    const res = await fetch(`/api/agreements/${encodeURIComponent(token)}`, { headers: { Accept: 'application/json' } });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || 'This agreement could not be loaded.');
    render(d);
  } catch (err) { setBanner(err.message, 'warn'); }
}
load();
