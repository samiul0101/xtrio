// Admin API for the dashboard: overview, clients (with notes and documents),
// linking agreements to clients, activity log, login sessions and data export.
import express from 'express';
import { lazyCollection } from './collection.js';
import { sniffType, newFileRecord, MAX_FILE_BYTES } from './agreement-files.js';
import {
  CLIENT_STATUSES, INDUSTRIES, CLIENT_FILE_KINDS, cleanClient, cleanCategories, newClient, newNote,
  monthlyValue, clientFromAgreement, agreementFromClient,
} from './clients.js';

const DAY = 864e5;
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };
const ownerOf = (clientId) => `c:${clientId}`;

export function mountAdminRoutes(app, { requireAdmin, auth, log, activity, plans, agreementsReady, filesReady }) {
  const clients = lazyCollection('clients');
  const settings = lazyCollection('admin_settings');
  const categories = async () => (await settings.get('client-categories'))?.items || INDUSTRIES;

  // First run: make a client for each client already in the agreements, and link them.
  const imported = (async () => {
    const [ags, flag] = await Promise.all([(await agreementsReady).list(), settings.get('clients-imported')]);
    if (flag) return;
    const s = await agreementsReady;
    const byName = new Map();
    for (const a of [...ags].reverse()) {
      if (a.clientId) continue;
      const seed = clientFromAgreement(a);
      const key = String(seed.name || '').toLowerCase();
      if (!key) continue;
      let c = byName.get(key);
      if (!c) { c = newClient(seed); byName.set(key, c); await clients.put(c); }
      a.clientId = c.id; await s.put(a);
    }
    await settings.put({ id: 'clients-imported', createdAt: new Date().toISOString(), count: byName.size });
  })();
  imported.catch((e) => console.error('Client import failed:', e.message));
  const ready = async () => { await imported.catch(() => {}); };

  const agSummary = (a) => ({
    id: a.id, reference: a.reference, status: a.status, clientId: a.clientId || null,
    client: a.data?.clientTradingName || a.data?.clientLegalName || 'Untitled client',
    plan: a.data?.plan, createdAt: a.createdAt, sentAt: a.sentAt, signedAt: a.signature?.signedAt || null,
  });
  const latest = (ags) => ags.find((a) => a.status === 'signed') || ags.find((a) => a.status === 'sent') || ags.find((a) => a.status === 'draft') || ags[0] || null;
  const listView = (c, ags) => {
    const mine = ags.filter((a) => a.clientId === c.id);
    const lead = latest(mine);
    return {
      id: c.id, name: c.name, legalName: c.legalName, status: c.status, industry: c.industry,
      contactName: c.contactName, email: c.email, phone: c.phone, website: c.website,
      planName: c.planName, planFee: c.planFee, planFeePeriod: c.planFeePeriod, monthly: monthlyValue(c),
      startDate: c.startDate, renewalDate: c.renewalDate, contractEnd: c.contractEnd || '', businessPhone: c.businessPhone || '', nextAction: c.nextAction, nextActionDue: c.nextActionDue,
      tags: c.tags, createdAt: c.createdAt, updatedAt: c.updatedAt, notes: c.notes.length,
      agreements: mine.length, agreement: lead ? { id: lead.id, status: lead.status, reference: lead.reference } : null,
    };
  };
  const withClient = (fn) => async (req, res, next) => {
    try {
      await ready();
      const c = await clients.get(req.params.id);
      if (!c) return res.status(404).json({ error: 'Client not found.' });
      await fn(req, res, c);
    } catch (e) { next(e); }
  };
  async function fullClient(c) {
    const ags = (await (await agreementsReady).list()).filter((a) => a.clientId === c.id);
    const fs = await filesReady;
    const docs = (await fs.list(ownerOf(c.id))).map((f) => ({ ...f, source: 'client', url: `/api/admin/clients/${c.id}/files/${f.id}` }));
    for (const a of ags) {
      for (const f of await fs.list(a.id)) docs.push({ ...f, source: 'agreement', reference: a.reference, url: `/api/admin/agreements/${a.id}/files/${f.id}` });
    }
    docs.sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
    return { ...c, monthly: monthlyValue(c), agreements: ags.map(agSummary), documents: docs };
  }

  /* ---------- meta ---------- */
  app.get('/api/admin/meta', requireAdmin, async (_req, res, next) => {
    try { res.json({ statuses: CLIENT_STATUSES, industries: await categories(), fileKinds: CLIENT_FILE_KINDS }); } catch (e) { next(e); }
  });
  app.put('/api/admin/categories', requireAdmin, async (req, res, next) => {
    try {
      const items = cleanCategories(req.body?.items); const old = await categories();
      if (!Object.keys(items).length) return res.status(400).json({ error: 'Keep at least one category.' });
      const used = (await clients.list()).find((c) => c.industry && Object.hasOwn(old, c.industry) && !Object.hasOwn(items, c.industry));
      if (used) return res.status(409).json({ error: `"${old[used.industry]}" is used by ${used.name}. Change that client's category first.` });
      await settings.put({ id: 'client-categories', items, createdAt: new Date().toISOString() });
      await log('categories.updated', { ip: req.ip, detail: Object.values(items).join(', ') });
      res.json({ industries: items });
    } catch (e) { next(e); }
  });

  /* ---------- overview ---------- */
  app.get('/api/admin/overview', requireAdmin, async (_req, res, next) => {
    try {
      await ready();
      const [cs, ags, ps, log10] = await Promise.all([clients.list(), (await agreementsReady).list(), plans.list(), activity.list()]);
      const now = Date.now();
      const today = new Date().toISOString().slice(0, 10);
      const soon = (d, days) => d && d >= today && new Date(d).getTime() - now <= days * DAY;
      const byStatus = Object.fromEntries(Object.keys(CLIENT_STATUSES).map((k) => [k, cs.filter((c) => c.status === k).length]));
      const agBy = Object.fromEntries(['draft', 'sent', 'signed', 'cancelled'].map((k) => [k, ags.filter((a) => a.status === k).length]));
      const active = cs.filter((c) => c.status === 'active');
      const mrr = active.reduce((t, c) => t + monthlyValue(c), 0);
      const pipeline = cs.filter((c) => c.status === 'onboarding' || c.status === 'lead').reduce((t, c) => t + monthlyValue(c), 0);
      const name = (id) => cs.find((c) => c.id === id)?.name;

      const attention = [];
      for (const a of ags) {
        const who = name(a.clientId) || agSummary(a).client;
        if (a.status === 'sent') {
          const days = Math.floor((now - new Date(a.sentAt).getTime()) / DAY);
          attention.push({ level: days >= 3 ? 'warn' : 'info', kind: 'agreement', id: a.id, title: `${who}: agreement waiting for signature`, detail: days >= 1 ? `Sent ${days} day${days === 1 ? '' : 's'} ago` : 'Sent today' });
        } else if (a.status === 'draft' && now - new Date(a.updatedAt).getTime() > 2 * DAY) {
          attention.push({ level: 'info', kind: 'agreement', id: a.id, title: `${who}: draft agreement not sent yet`, detail: a.reference });
        }
      }
      for (const c of cs) {
        const mine = ags.filter((a) => a.clientId === c.id);
        if (c.status === 'active' && !mine.some((a) => a.status === 'signed')) attention.push({ level: 'warn', kind: 'client', id: c.id, title: `${c.name}: active but no signed agreement`, detail: 'Create one from the client page' });
        if (c.nextActionDue && (c.nextActionDue < today || soon(c.nextActionDue, 7))) attention.push({ level: c.nextActionDue < today ? 'warn' : 'info', kind: 'client', id: c.id, title: `${c.name}: ${c.nextAction || 'follow up'}`, detail: c.nextActionDue < today ? `Overdue since ${c.nextActionDue}` : `Due ${c.nextActionDue}` });
        if (c.contractEnd && c.status !== 'ended' && c.contractRenews !== 'no') {
          if (soon(c.contractEnd, 60)) attention.push({ level: 'info', kind: 'client', id: c.id, title: `${c.name}: contract carries on by itself soon`, detail: `First period ends ${c.contractEnd}. It continues unless it is cancelled.` });
        } else if (c.contractEnd && c.status !== 'ended' && (c.contractEnd < today || soon(c.contractEnd, 60))) attention.push({ level: c.contractEnd < today ? 'warn' : 'info', kind: 'client', id: c.id, title: `${c.name}: contract ${c.contractEnd < today ? 'has ended' : 'ends soon'}`, detail: `Valid until ${c.contractEnd}` });
        if (c.status === 'active' && soon(c.renewalDate, 30)) attention.push({ level: 'info', kind: 'client', id: c.id, title: `${c.name}: renewal coming up`, detail: `Renews ${c.renewalDate}` });
      }
      const newQuotes = (await lazyCollection('quote_requests').list()).filter((q) => q.status === 'new');
      if (newQuotes.length) attention.unshift({ level: 'warn', kind: 'quotes', title: `${newQuotes.length} new quote request${newQuotes.length === 1 ? '' : 's'} from the website`, detail: newQuotes.slice(0, 3).map((q) => q.business || q.name).join(', ') });
      const unlinked = ags.filter((a) => !a.clientId && a.status !== 'cancelled');
      if (unlinked.length) attention.push({ level: 'info', kind: 'agreements', title: `${unlinked.length} agreement${unlinked.length === 1 ? '' : 's'} not linked to a client`, detail: 'Open the agreement and pick a client' });
      attention.sort((a, b) => (a.level === b.level ? 0 : a.level === 'warn' ? -1 : 1));

      // Signed agreements and new clients per month, last 6 months
      const months = [];
      for (let i = 5; i >= 0; i -= 1) {
        const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i);
        const key = d.toISOString().slice(0, 7);
        months.push({
          month: key,
          label: d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }),
          signed: ags.filter((a) => String(a.signature?.signedAt || '').startsWith(key)).length,
          clients: cs.filter((c) => String(c.createdAt).startsWith(key)).length,
        });
      }
      res.json({
        clients: { total: cs.length, byStatus, mrr, arr: mrr * 12, pipeline },
        agreements: { total: ags.length, byStatus: agBy },
        plans: { total: ps.length, visible: ps.filter((p) => p.visible).length },
        attention: attention.slice(0, 12),
        months,
        recentClients: cs.slice(0, 5).map((c) => listView(c, ags)),
        activity: log10.slice(0, 10),
      });
    } catch (e) { next(e); }
  });

  /* ---------- clients ---------- */
  app.get('/api/admin/clients', requireAdmin, async (_req, res, next) => {
    try {
      await ready();
      const [cs, ags] = await Promise.all([clients.list(), (await agreementsReady).list()]);
      res.json(cs.map((c) => listView(c, ags)));
    } catch (e) { next(e); }
  });
  app.post('/api/admin/clients', requireAdmin, async (req, res, next) => {
    try {
      await ready();
      const c = newClient(req.body || {}, await categories());
      await clients.put(c);
      await log('client.created', { ip: req.ip, ref: c.id, detail: c.name });
      res.status(201).json(await fullClient(c));
    } catch (e) { next(e); }
  });
  app.get('/api/admin/clients/:id', requireAdmin, withClient(async (_req, res, c) => res.json(await fullClient(c))));
  app.put('/api/admin/clients/:id', requireAdmin, withClient(async (req, res, c) => {
    const before = c.status;
    Object.assign(c, cleanClient({ ...c, ...(req.body || {}) }, await categories()), { updatedAt: new Date().toISOString() });
    await clients.put(c);
    await log('client.updated', { ip: req.ip, ref: c.id, detail: before !== c.status ? `${c.name}: ${CLIENT_STATUSES[before]} → ${CLIENT_STATUSES[c.status]}` : c.name });
    res.json(await fullClient(c));
  }));
  app.delete('/api/admin/clients/:id', requireAdmin, withClient(async (req, res, c) => {
    const s = await agreementsReady;
    const mine = (await s.list()).filter((a) => a.clientId === c.id);
    if (mine.some((a) => a.status === 'signed')) return res.status(409).json({ error: 'This client has a signed agreement, so it\'s kept as your record. Set the status to Ended instead.' });
    for (const a of mine) { delete a.clientId; await s.put(a); }
    const fs = await filesReady;
    for (const f of await fs.list(ownerOf(c.id))) await fs.remove(f.id);
    await clients.remove(c.id);
    await log('client.deleted', { ip: req.ip, detail: c.name });
    res.json({ ok: true });
  }));

  // Notes
  app.post('/api/admin/clients/:id/notes', requireAdmin, withClient(async (req, res, c) => {
    const n = newNote(req.body?.text);
    if (!n.text) return res.status(400).json({ error: 'Write a note first.' });
    c.notes = [n, ...(c.notes || [])].slice(0, 500); c.updatedAt = n.at;
    await clients.put(c);
    await log('client.note', { ip: req.ip, ref: c.id, detail: c.name });
    res.status(201).json(await fullClient(c));
  }));
  app.delete('/api/admin/clients/:id/notes/:noteId', requireAdmin, withClient(async (req, res, c) => {
    const n = (c.notes || []).length;
    c.notes = (c.notes || []).filter((x) => x.id !== req.params.noteId);
    if (c.notes.length === n) return res.status(404).json({ error: 'Note not found.' });
    await clients.put(c);
    res.json(await fullClient(c));
  }));

  // Documents the admin uploads for a client (private, served only to a logged-in admin)
  app.post('/api/admin/clients/:id/files', requireAdmin, express.raw({ type: () => true, limit: MAX_FILE_BYTES }), withClient(async (req, res, c) => {
    const kind = String(req.query.kind || 'other');
    if (!CLIENT_FILE_KINDS[kind]) return res.status(400).json({ error: 'Unknown document type.' });
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const mime = sniffType(buf);
    if (!mime) return res.status(415).json({ error: 'Upload a photo (JPG, PNG or WebP) or a PDF, up to 6 MB.' });
    const fs = await filesReady;
    if ((await fs.list(ownerOf(c.id))).length >= 50) return res.status(400).json({ error: 'This client has 50 documents. Delete some first.' });
    await fs.add(newFileRecord(ownerOf(c.id), kind, mime, req.query.name, buf.length), buf);
    await log('client.document', { ip: req.ip, ref: c.id, detail: `${c.name} · ${CLIENT_FILE_KINDS[kind]}` });
    res.status(201).json(await fullClient(c));
  }));
  app.get('/api/admin/clients/:id/files/:fileId', requireAdmin, withClient(async (req, res, c) => {
    const f = await (await filesReady).get(req.params.fileId);
    if (!f || f.agreementId !== ownerOf(c.id)) return res.status(404).json({ error: 'File not found.' });
    const safe = c.name.replace(/[^\w-]+/g, '-').slice(0, 40);
    res.set({
      'Content-Type': f.mime, 'Cache-Control': 'private, no-store',
      'Content-Disposition': `${req.query.download ? 'attachment' : 'inline'}; filename="${f.kind}-${safe}${EXT[f.mime] || ''}"`,
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    }).send(f.data);
  }));
  app.delete('/api/admin/clients/:id/files/:fileId', requireAdmin, withClient(async (req, res, c) => {
    const fs = await filesReady;
    const f = (await fs.list(ownerOf(c.id))).find((x) => x.id === req.params.fileId);
    if (!f) return res.status(404).json({ error: 'File not found.' });
    await fs.remove(f.id);
    await log('client.document.deleted', { ip: req.ip, ref: c.id, detail: `${c.name} · ${f.name}` });
    res.json(await fullClient(c));
  }));

  // Agreement pre-filled from the client's details
  app.get('/api/admin/clients/:id/agreement-data', requireAdmin, withClient(async (_req, res, c) => res.json(agreementFromClient(c))));

  // Link an agreement to a client (or unlink with clientId: null). Works for signed ones too.
  app.put('/api/admin/agreements/:id/client', requireAdmin, async (req, res, next) => {
    try {
      await ready();
      const s = await agreementsReady;
      const a = await s.get(req.params.id);
      if (!a) return res.status(404).json({ error: 'Agreement not found.' });
      const id = req.body?.clientId || null;
      if (id && !(await clients.get(id))) return res.status(404).json({ error: 'Client not found.' });
      if (id) a.clientId = id; else delete a.clientId;
      await s.put(a);
      res.json({ ok: true, clientId: a.clientId || null });
    } catch (e) { next(e); }
  });

  /* ---------- activity, sessions, export ---------- */
  app.get('/api/admin/activity', requireAdmin, async (req, res, next) => {
    try {
      const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
      const type = String(req.query.type || '');
      res.json((await activity.list()).filter((e) => !type || e.type.startsWith(type)).slice(0, limit));
    } catch (e) { next(e); }
  });
  app.get('/api/admin/sessions', requireAdmin, async (req, res, next) => {
    try { res.json(await auth.list(req.session)); } catch (e) { next(e); }
  });
  app.post('/api/admin/sessions/revoke-others', requireAdmin, async (req, res, next) => {
    try {
      const n = await auth.revokeOthers(req.session);
      await log('sessions.revoked', { ip: req.ip, detail: `Signed out ${n} other session${n === 1 ? '' : 's'}` });
      res.json({ ok: true, count: n });
    } catch (e) { next(e); }
  });
  app.delete('/api/admin/sessions/:id', requireAdmin, async (req, res, next) => {
    try {
      if (!/^[a-f0-9]{12}$/.test(req.params.id)) return res.status(400).json({ error: 'Bad session id.' });
      const n = await auth.revoke(req.params.id, req.session);
      if (n) await log('sessions.revoked', { ip: req.ip, detail: 'Signed out 1 session' });
      res.json({ ok: true, count: n });
    } catch (e) { next(e); }
  });
  app.get('/api/admin/export', requireAdmin, async (req, res, next) => {
    try {
      await ready();
      const [cs, ags, ps] = await Promise.all([clients.list(), (await agreementsReady).list(), plans.list()]);
      await log('export', { ip: req.ip, detail: `${cs.length} clients, ${ags.length} agreements, ${ps.length} plans` });
      res.set({
        'Content-Disposition': `attachment; filename="xtrio-backup-${new Date().toISOString().slice(0, 10)}.json"`,
        'Cache-Control': 'private, no-store',
      }).json({ exportedAt: new Date().toISOString(), note: 'Uploaded documents are not included.', plans: ps, clients: cs, agreements: ags });
    } catch (e) { next(e); }
  });

  return {
    clients,
    /** When a client signs, move their linked client record on to Active. */
    async onAgreementSigned(a) {
      if (!a.clientId) return;
      const c = await clients.get(a.clientId);
      if (!c || !['lead', 'onboarding'].includes(c.status)) return;
      c.status = 'active';
      if (!c.startDate && a.data?.startDate) c.startDate = a.data.startDate;
      c.updatedAt = new Date().toISOString();
      await clients.put(c);
      await log('client.updated', { ref: c.id, detail: `${c.name}: now Active (agreement signed)` });
    },
  };
}
