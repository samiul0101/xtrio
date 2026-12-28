// XTRIO website server: serves the built site from ./dist and a small plans API.
// Hostinger (Node.js web app): build command `npm run build`, entry file `server.js`.
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './server/store.js';
import { ADDED_PLANS } from './server/default-plans.js';
import { createAuth } from './server/auth.js';
import { lazyCollection } from './server/collection.js';
import { mountAdminRoutes } from './server/admin-routes.js';
import { mountQuoteRoutes } from './server/quotes.js';
import { mountAlarmPhones } from './server/alarm-phones.js';
import { mountMonitorApp } from './server/monitor-app.js';
import { mountBackupRoutes } from './server/backup.js';
import { mountMonitorRoutes } from './server/monitor.js';
import { createAgreementStore, newAgreement } from './server/agreements.js';
import { createFileStore, newFileRecord, sniffType, FILE_KINDS, MAX_FILE_BYTES, MAX_FILES_PER_AGREEMENT } from './server/agreement-files.js';
import { renderAgreement, cleanAgreement, missingFields, missingClientFields, CLIENT_FIELDS, AGREEMENT_VERSION, AGREEMENT_DEFAULTS, PRICE_FIELDS } from './server/agreement-template.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

// No top-level await: Hostinger's LiteSpeed runner loads this file with require().
let storeKind = 'starting';
const storeReady = createStore();
storeReady.then((s) => { storeKind = s.kind; }, (e) => console.error('Plan storage failed to start:', e));
const store = {
  get kind() { return storeKind; },
  list: async () => (await storeReady).list(),
  create: async (d) => (await storeReady).create(d),
  update: async (id, d) => (await storeReady).update(id, d),
  remove: async (id) => (await storeReady).remove(id),
};
// Add plans introduced after launch (e.g. Plan C) to an existing database, once.
const planSettings = lazyCollection('admin_settings');
storeReady.then(async (s) => {
  for (const p of ADDED_PLANS) {
    const key = `plan-added:${p.name}`;
    if (await planSettings.get(key)) continue;
    if (!(await s.list()).some((x) => x.name.toLowerCase() === p.name.toLowerCase())) await s.create(p);
    await planSettings.put({ id: key, createdAt: new Date().toISOString() });
  }
  // Once: move "Custom build" after the newer packages so it stays the catch-all at the end.
  if (!(await planSettings.get('custom-build-last'))) {
    const cb = (await s.list()).find((x) => x.name === 'Custom build' && x.sortOrder === 30);
    if (cb) await s.update(cb.id, { ...cb, sortOrder: 40 });
    await planSettings.put({ id: 'custom-build-last', createdAt: new Date().toISOString() });
  }
}).catch((e) => console.error('Adding new plans failed:', e.message));
const agreementsReady = createAgreementStore();
agreementsReady.catch((e) => console.error('Agreement storage failed to start:', e));
const filesReady = createFileStore();
filesReady.catch((e) => console.error('Agreement file storage failed to start:', e));

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
// Signing posts a drawn signature image, so it gets a bigger body limit.
app.use('/api/agreements', express.json({ limit: '400kb' }));
app.use(express.json({ limit: '50kb' }));

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
  });
  next();
});

// Watching the restaurants starts with the first visit on the real address (never on a preview copy).
let monitor = null;
app.use((req, res, next) => (monitor ? monitor.startWhenLive(req, res, next) : next()));

/* ---------- admin auth ---------- */
const activity = lazyCollection('admin_activity');
let logCount = 0;
/** Write an entry to the admin activity log. Never fails the request. */
async function log(type, { ip = '', detail = '', ref = '' } = {}) {
  try {
    await activity.put({ id: `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`, type, detail: String(detail).slice(0, 300), ref: String(ref).slice(0, 64), ip, createdAt: new Date().toISOString() });
    if (++logCount % 50 === 0) await activity.trim(2000);
  } catch (e) { console.error('Activity log failed:', e.message); }
}
const auth = createAuth({ log });
app.use('/api', auth.session);
const isAdmin = (req) => Boolean(req.session);
function requireAdmin(req, res, next) {
  if (!auth.configured) return res.status(503).json({ error: 'Admin is not set up. Add ADMIN_PASSWORD on the server.' });
  if (!req.session) return res.status(401).json({ error: 'Please log in.' });
  // Cross-site request protection on top of SameSite cookies: browsers can't add this header cross-site without CORS.
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.get('x-xtrio-admin') !== '1') return res.status(403).json({ error: 'Request blocked.' });
  next();
}

/* ---------- public API ---------- */
app.get('/api/plans', async (_req, res, next) => {
  try {
    const plans = (await store.list()).filter((p) => p.visible);
    res.set('Cache-Control', 'no-cache').json(plans);
  } catch (e) { next(e); }
});

/* ---------- admin API ---------- */
app.post('/api/admin/login', (req, res, next) => {
  if (req.get('x-xtrio-admin') !== '1') return res.status(403).json({ error: 'Request blocked.' });
  auth.login(req, res).catch(next);
});
app.post('/api/admin/logout', (req, res, next) => auth.logout(req, res).catch(next));
app.get('/api/admin/me', (req, res) => res.json({
  loggedIn: isAdmin(req), configured: auth.configured, storage: store.kind, passwordHashed: auth.usingHash,
  session: req.session ? { createdAt: req.session.createdAt, expiresAt: new Date(req.session.expiresAt).toISOString(), idleMinutes: auth.limits.IDLE_MS / 60e3 } : null,
}));

app.get('/api/admin/plans', requireAdmin, async (_req, res, next) => {
  try { res.json(await store.list()); } catch (e) { next(e); }
});
app.post('/api/admin/plans', requireAdmin, async (req, res, next) => {
  try { const p = await store.create(req.body); await log('plan.created', { ip: req.ip, ref: p.id, detail: p.name }); res.status(201).json(p); } catch (e) { next(e); }
});
app.put('/api/admin/plans/:id', requireAdmin, async (req, res, next) => {
  try {
    const p = await store.update(req.params.id, req.body);
    if (p) await log('plan.updated', { ip: req.ip, ref: p.id, detail: p.name });
    return p ? res.json(p) : res.status(404).json({ error: 'Plan not found.' });
  } catch (e) { next(e); }
});
app.delete('/api/admin/plans/:id', requireAdmin, async (req, res, next) => {
  try {
    const gone = await store.remove(req.params.id);
    if (gone) await log('plan.deleted', { ip: req.ip, ref: req.params.id });
    return gone ? res.json({ ok: true }) : res.status(404).json({ error: 'Plan not found.' });
  } catch (e) { next(e); }
});


/* ---------- clients, overview, activity, security ---------- */
const admin = mountAdminRoutes(app, { requireAdmin, auth, log, activity, plans: store, agreementsReady, filesReady });
mountQuoteRoutes(app, { requireAdmin, log });
mountBackupRoutes(app, { requireAdmin, log });
monitor = mountMonitorRoutes(app, { requireAdmin, log });
mountAlarmPhones(app, { requireAdmin, log, monitor });
mountMonitorApp(app, { requireAdmin, log, monitor });

/* ---------- client agreements ---------- */
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const agreementHtml = (rec) => renderAgreement(rec.data, { reference: rec.reference });
const summary = (r) => ({
  id: r.id, token: r.token, reference: r.reference, status: r.status, clientId: r.clientId || null,
  client: r.data.clientTradingName || r.data.clientLegalName || 'Untitled client',
  legalName: r.data.clientLegalName, plan: r.data.plan,
  createdAt: r.createdAt, updatedAt: r.updatedAt, sentAt: r.sentAt,
  signedAt: r.signature?.signedAt || null, signedBy: r.signature?.name || null,
});
const adminView = (r) => ({ ...summary(r), data: r.data, providerSignature: r.providerSignature, signature: r.signature ? { ...r.signature, html: undefined } : null, missing: missingFields(r.data) });
const withAgreement = (fn) => async (req, res, next) => {
  try {
    const s = await agreementsReady;
    const rec = await s.get(req.params.id);
    if (!rec) return res.status(404).json({ error: 'Agreement not found.' });
    await fn(req, res, rec, s);
  } catch (e) { next(e); }
};

app.get('/api/admin/agreements', requireAdmin, async (_req, res, next) => {
  try { res.json((await (await agreementsReady).list()).map(summary)); } catch (e) { next(e); }
});
// Default prices for new agreements, editable in admin.
async function agreementDefaults() {
  const saved = (await planSettings.get('agreement-defaults'))?.values || {};
  return Object.fromEntries(PRICE_FIELDS.map(([k]) => [k, saved[k] ?? AGREEMENT_DEFAULTS[k]]));
}
app.get('/api/admin/agreement-defaults', requireAdmin, async (_req, res, next) => {
  try { res.json({ fields: PRICE_FIELDS, values: await agreementDefaults(), original: Object.fromEntries(PRICE_FIELDS.map(([k]) => [k, AGREEMENT_DEFAULTS[k]])) }); } catch (e) { next(e); }
});
app.put('/api/admin/agreement-defaults', requireAdmin, async (req, res, next) => {
  try {
    const clean = cleanAgreement({ ...AGREEMENT_DEFAULTS, ...(req.body?.values || {}) });
    const values = Object.fromEntries(PRICE_FIELDS.map(([k]) => [k, clean[k]]));
    await planSettings.put({ id: 'agreement-defaults', values, updatedAt: new Date().toISOString() });
    await log('agreement.defaults', { ip: req.ip, detail: 'Default agreement prices changed' });
    res.json({ fields: PRICE_FIELDS, values });
  } catch (e) { next(e); }
});
app.post('/api/admin/agreements', requireAdmin, async (req, res, next) => {
  try {
    const s = await agreementsReady;
    // Carry your own details over from the latest agreement.
    const last = (await s.list())[0]?.data || {};
    const mine = Object.fromEntries(Object.entries(last).filter(([k]) => k.startsWith('provider')));
    const defaults = await agreementDefaults();
    const body = Object.fromEntries(Object.entries(req.body?.data || {}).filter(([, v]) => v !== '' && v !== null && v !== undefined));
    const rec = newAgreement({ ...defaults, ...mine, ...body });
    if (typeof req.body?.clientId === 'string' && await admin.clients.get(req.body.clientId)) rec.clientId = req.body.clientId;
    await s.put(rec);
    await log('agreement.created', { ip: req.ip, ref: rec.id, detail: rec.reference });
    res.status(201).json(adminView(rec));
  } catch (e) { next(e); }
});
app.get('/api/admin/agreements/:id', requireAdmin, withAgreement(async (_req, res, rec) => res.json({ ...adminView(rec), files: await (await filesReady).list(rec.id) })));
app.get('/api/admin/agreements/:id/files/:fileId', requireAdmin, withAgreement(async (req, res, rec) => {
  const f = await (await filesReady).get(req.params.fileId);
  if (!f || f.agreementId !== rec.id) return res.status(404).json({ error: 'File not found.' });
  res.set({
    'Content-Type': f.mime, 'Cache-Control': 'private, no-store',
    'Content-Disposition': `${req.query.download ? 'attachment' : 'inline'}; filename="${f.kind}-${rec.reference}${{ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' }[f.mime] || ''}"`,
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  }).send(f.data);
}));
app.delete('/api/admin/agreements/:id/files/:fileId', requireAdmin, withAgreement(async (req, res, rec) => {
  const fs = await filesReady; const f = (await fs.list(rec.id)).find((x) => x.id === req.params.fileId);
  if (!f) return res.status(404).json({ error: 'File not found.' });
  await fs.remove(f.id); res.json({ ok: true });
}));
app.put('/api/admin/agreements/:id', requireAdmin, withAgreement(async (req, res, rec, s) => {
  if (rec.status === 'signed' || rec.status === 'cancelled') return res.status(409).json({ error: `This agreement is ${rec.status} and can't be changed. Make a copy instead.` });
  rec.data = cleanAgreement({ ...rec.data, ...(req.body?.data || {}) });
  rec.updatedAt = new Date().toISOString();
  res.json(adminView(await s.put(rec)));
}));
app.post('/api/admin/agreements/:id/send', requireAdmin, withAgreement(async (req, res, rec, s) => {
  if (rec.status === 'signed' || rec.status === 'cancelled') return res.status(409).json({ error: `This agreement is ${rec.status}.` });
  const missing = missingFields(rec.data);
  if (missing.length) return res.status(400).json({ error: `Fill these in first: ${missing.join(', ')}.`, missing });
  const signer = String(req.body?.name || rec.data.providerName).trim().slice(0, 120);
  if (signer.length < 2) return res.status(400).json({ error: 'Type your full name to sign for XTRIO.' });
  rec.status = 'sent';
  rec.sentAt = rec.sentAt || new Date().toISOString();
  rec.providerSignature = { name: signer, signedAt: new Date().toISOString() };
  rec.updatedAt = new Date().toISOString();
  await s.put(rec);
  await log('agreement.sent', { ip: req.ip, ref: rec.id, detail: `${rec.reference} · ${summary(rec).client}` });
  res.json(adminView(rec));
}));
app.post('/api/admin/agreements/:id/cancel', requireAdmin, withAgreement(async (req, res, rec, s) => {
  if (rec.status === 'signed') return res.status(409).json({ error: 'A signed agreement can\'t be cancelled here. End it by written notice under clause 9.' });
  rec.status = 'cancelled'; rec.updatedAt = new Date().toISOString();
  await s.put(rec);
  await log('agreement.withdrawn', { ip: req.ip, ref: rec.id, detail: rec.reference });
  res.json(adminView(rec));
}));
app.post('/api/admin/agreements/:id/copy', requireAdmin, withAgreement(async (req, res, rec, s) => {
  const copy = newAgreement(rec.data);
  if (rec.clientId) copy.clientId = rec.clientId;
  await s.put(copy);
  await log('agreement.created', { ip: req.ip, ref: copy.id, detail: `${copy.reference} (copy of ${rec.reference})` });
  res.status(201).json(adminView(copy));
}));
app.delete('/api/admin/agreements/:id', requireAdmin, withAgreement(async (req, res, rec, s) => {
  if (rec.status === 'signed') return res.status(409).json({ error: 'Signed agreements are kept as your record and can\'t be deleted.' });
  const files = await filesReady;
  for (const f of await files.list(rec.id)) await files.remove(f.id);
  await s.remove(rec.id);
  await log('agreement.deleted', { ip: req.ip, detail: rec.reference });
  res.json({ ok: true });
}));

// Public: the client opens their link, reads and signs.
const signAttempts = new Map();
app.get('/api/agreements/:token', async (req, res, next) => {
  try {
    const rec = await (await agreementsReady).byToken(req.params.token);
    const admin = isAdmin(req);
    if (!rec || (rec.status === 'draft' && !admin)) return res.status(404).json({ error: 'This agreement link isn\'t valid or isn\'t ready yet. Please check with XTRIO.' });
    if (rec.status === 'cancelled' && !admin) return res.status(410).json({ error: 'This agreement has been withdrawn. Please contact XTRIO.' });
    const html = rec.signature?.html || agreementHtml(rec);
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).json({
      reference: rec.reference, status: rec.status, preview: rec.status === 'draft', html, hash: sha256(html),
      client: { name: rec.data.clientSignatoryName, position: rec.data.clientSignatoryPosition, email: rec.data.clientEmail, company: rec.data.clientLegalName || rec.data.clientTradingName },
      details: Object.fromEntries(CLIENT_FIELDS.map((k) => [k, rec.data[k]])),
      missing: rec.status === 'sent' ? missingClientFields(rec.data) : [],
      files: (await (await filesReady).list(rec.id)).map((f) => ({ id: f.id, kind: f.kind, name: f.name, size: f.size })),
      provider: { company: `${rec.data.providerName} trading as ${rec.data.providerTradingAs || 'XTRIO'}`, email: rec.data.providerEmail },
      providerSignature: rec.providerSignature,
      signature: rec.signature ? { name: rec.signature.name, position: rec.signature.position, email: rec.signature.email, signedAt: rec.signature.signedAt, image: rec.signature.image, hash: rec.signature.hash } : null,
    });
  } catch (e) { next(e); }
});
app.post('/api/agreements/:token/details', async (req, res, next) => {
  try {
    const s = await agreementsReady;
    const rec = await s.byToken(req.params.token);
    if (!rec || rec.status !== 'sent') return res.status(409).json({ error: 'These details can no longer be changed.' });
    const b = req.body || {};
    const patch = Object.fromEntries(CLIENT_FIELDS.filter((k) => b[k] !== undefined).map((k) => [k, b[k]]));
    rec.data = cleanAgreement({ ...rec.data, ...patch });
    rec.updatedAt = new Date().toISOString();
    await s.put(rec);
    const missing = missingClientFields(rec.data);
    res.json({ ok: true, missing });
  } catch (e) { next(e); }
});
app.post('/api/agreements/:token/files', express.raw({ type: () => true, limit: MAX_FILE_BYTES }), async (req, res, next) => {
  try {
    const rec = await (await agreementsReady).byToken(req.params.token);
    if (!rec || rec.status !== 'sent') return res.status(409).json({ error: 'Documents can no longer be added to this agreement.' });
    const kind = String(req.query.kind || '');
    if (!FILE_KINDS[kind]) return res.status(400).json({ error: 'Unknown document type.' });
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const mime = sniffType(buf);
    if (!mime) return res.status(415).json({ error: 'Please upload a photo (JPG, PNG or WebP) or a PDF.' });
    const files = await filesReady;
    if ((await files.list(rec.id)).length >= MAX_FILES_PER_AGREEMENT) return res.status(400).json({ error: 'Too many documents. Remove one first.' });
    const f = await files.add(newFileRecord(rec.id, kind, mime, req.query.name, buf.length), buf);
    await log('agreement.document', { ip: req.ip, ref: rec.id, detail: `${rec.reference} · client uploaded ${FILE_KINDS[kind]}` });
    res.status(201).json({ id: f.id, kind: f.kind, name: f.name, size: f.size });
  } catch (e) { next(e); }
});
app.delete('/api/agreements/:token/files/:fileId', async (req, res, next) => {
  try {
    const rec = await (await agreementsReady).byToken(req.params.token);
    if (!rec || rec.status !== 'sent') return res.status(409).json({ error: 'Documents can no longer be changed.' });
    const files = await filesReady; const f = (await files.list(rec.id)).find((x) => x.id === req.params.fileId);
    if (!f) return res.status(404).json({ error: 'File not found.' });
    await files.remove(f.id); res.json({ ok: true });
  } catch (e) { next(e); }
});
app.post('/api/agreements/:token/sign', async (req, res, next) => {
  try {
    const now = Date.now(); const a = signAttempts.get(req.ip) || { n: 0, t: now };
    if (now - a.t > 3600e3) { a.n = 0; a.t = now; }
    a.n += 1; signAttempts.set(req.ip, a);
    if (a.n > 20) return res.status(429).json({ error: 'Too many attempts. Please try again later.' });

    const s = await agreementsReady;
    const rec = await s.byToken(req.params.token);
    if (!rec || rec.status === 'draft') return res.status(404).json({ error: 'This agreement isn\'t ready to sign yet.' });
    if (rec.status === 'cancelled') return res.status(410).json({ error: 'This agreement has been withdrawn.' });
    if (rec.status === 'signed') return res.status(409).json({ error: 'This agreement has already been signed.' });
    const b = req.body || {};
    const missing = missingClientFields(rec.data);
    if (missing.length) return res.status(400).json({ error: `Please fill in your details first: ${missing.join(', ')}.` });
    const name = rec.data.clientSignatoryName;
    const position = rec.data.clientSignatoryPosition;
    const email = rec.data.clientEmail;
    const image = typeof b.image === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(b.image) && b.image.length < 350000 ? b.image : null;
    const docs = await (await filesReady).list(rec.id);
    if (!docs.some((d) => d.kind === 'id')) return res.status(400).json({ error: 'Please upload a photo of your passport or driving licence first.' });
    if (!b.agree || !b.authority || !b.privacy) return res.status(400).json({ error: 'Please tick all the boxes to confirm.' });
    if (!image) return res.status(400).json({ error: 'Please draw your signature in the box.' });
    const html = agreementHtml(rec);
    const hash = sha256(html);
    if (b.hash !== hash) return res.status(409).json({ error: 'The agreement was updated while you were reading it. Please reload the page and check it again.' });
    rec.signature = {
      name, position, email, image, hash, html, version: AGREEMENT_VERSION,
      documents: docs.map((d) => ({ id: d.id, kind: d.kind, size: d.size })),
      signedAt: new Date().toISOString(), ip: req.ip, userAgent: String(req.get('user-agent') || '').slice(0, 300),
    };
    rec.status = 'signed';
    rec.updatedAt = rec.signature.signedAt;
    await s.put(rec);
    await log('agreement.signed', { ip: req.ip, ref: rec.id, detail: `${rec.reference} · signed by ${name}` });
    await admin.onAgreementSigned(rec).catch((e) => console.error('Client update after signing failed:', e.message));
    res.json({ ok: true, signedAt: rec.signature.signedAt });
  } catch (e) { next(e); }
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

/* ---------- static site ---------- */
const dist = path.join(__dirname, 'dist');
app.use(express.static(dist, {
  extensions: ['html'],
  setHeaders: (res, file) => {
    if (file.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
  },
}));
app.get('/admin', (_req, res) => res.sendFile(path.join(dist, 'admin.html')));
app.get('/monitor', (_req, res) => res.set('X-Robots-Tag', 'noindex').sendFile(path.join(dist, 'monitor.html')));
app.get('/agreement/:token', (_req, res) => res.set('X-Robots-Tag', 'noindex').sendFile(path.join(dist, 'agreement.html')));
app.use((_req, res) => res.status(404).sendFile(path.join(dist, 'index.html')));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong.' });
});

app.listen(PORT, () => console.log(`XTRIO site listening on port ${PORT}`));
