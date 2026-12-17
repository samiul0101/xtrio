// Quote requests from the website's "Get a quote" form, managed in the admin dashboard.
import { lazyCollection, newId } from './collection.js';
import { newClient, newNote } from './clients.js';
import { emailStatus, sendQuoteAlert, sendMail } from './mailer.js';

export const QUOTE_STATUSES = { new: 'New', contacted: 'Contacted', quoted: 'Quote sent', won: 'Won', lost: 'Lost' };
export const BUDGETS = ['Not sure yet', 'Under £1,000', '£1,000 to £3,000', '£3,000 to £7,500', '£7,500 to £15,000', 'Over £15,000', 'Monthly plan'];
export const TIMELINES = ['As soon as possible', 'Within a month', '1 to 3 months', 'Just exploring'];

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const oneOf = (v, list) => (list.includes(v) ? v : '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanQuote(input = {}) {
  return {
    name: str(input.name, 120),
    business: str(input.business, 160),
    email: str(input.email, 160),
    phone: str(input.phone, 40),
    package: str(input.package, 80),
    budget: oneOf(input.budget, BUDGETS),
    timeline: oneOf(input.timeline, TIMELINES),
    website: str(input.website, 160),
    message: str(input.message, 4000),
  };
}

// Simple per-IP throttle: 5 requests per hour.
const hits = new Map();
function throttled(ip) {
  const now = Date.now();
  const h = (hits.get(ip) || []).filter((t) => now - t < 3600e3);
  h.push(now); hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return h.length > 5;
}

export function mountQuoteRoutes(app, { requireAdmin, log }) {
  const quotes = lazyCollection('quote_requests');
  const clients = lazyCollection('clients');

  /* ---------- public ---------- */
  app.post('/api/quote', async (req, res, next) => {
    try {
      // Honeypot: real visitors never see or fill this field.
      if (str(req.body?.company_url, 10)) return res.json({ ok: true });
      if (throttled(req.ip)) return res.status(429).json({ error: 'Too many requests. Please email us instead.' });
      const q = cleanQuote(req.body);
      if (!q.name || !EMAIL_RE.test(q.email) || !q.message) return res.status(400).json({ error: 'Please add your name, a valid email and a short message.' });
      const now = new Date().toISOString();
      const rec = { id: newId(), ...q, status: 'new', notes: '', clientId: null, ip: req.ip, createdAt: now, updatedAt: now };
      await quotes.put(rec);
      await log('quote.received', { ip: req.ip, ref: rec.id, detail: `${q.business || q.name}: ${q.package || 'general enquiry'}` });
      res.status(201).json({ ok: true });
      // Email alert after replying, so a slow mail server never holds up the visitor.
      if (emailStatus().configured) {
        const r = await sendQuoteAlert(rec, `${req.protocol}://${req.get('host')}`);
        rec.emailed = r.sent; rec.emailError = r.error || '';
        await quotes.put(rec).catch(() => {});
      }
    } catch (e) { next(e); }
  });

  /* ---------- admin ---------- */
  app.get('/api/admin/quotes', requireAdmin, async (_req, res, next) => {
    try { res.json({ items: await quotes.list(), statuses: QUOTE_STATUSES, email: emailStatus().configured }); } catch (e) { next(e); }
  });
  app.get('/api/admin/email', requireAdmin, (_req, res) => {
    const st = emailStatus();
    res.json({ configured: st.configured, host: st.host, user: st.user, to: st.to });
  });
  app.post('/api/admin/email/test', requireAdmin, async (req, res) => {
    const r = await sendMail({ subject: 'XTRIO test email', text: 'Email alerts are working. You will get an email like this whenever someone sends a quote request from xtrio.co.uk.' });
    await log('email.test', { ip: req.ip, detail: r.sent ? `Sent to ${emailStatus().to}` : r.error });
    res.status(r.sent ? 200 : 400).json(r.sent ? { ok: true, to: emailStatus().to } : { error: r.error });
  });
  app.put('/api/admin/quotes/:id', requireAdmin, async (req, res, next) => {
    try {
      const q = await quotes.get(req.params.id);
      if (!q) return res.status(404).json({ error: 'Quote request not found.' });
      if (req.body.status !== undefined) q.status = Object.hasOwn(QUOTE_STATUSES, req.body.status) ? req.body.status : q.status;
      if (req.body.notes !== undefined) q.notes = str(req.body.notes, 4000);
      q.updatedAt = new Date().toISOString();
      await quotes.put(q);
      await log('quote.updated', { ip: req.ip, ref: q.id, detail: `${q.business || q.name}: ${QUOTE_STATUSES[q.status]}` });
      res.json(q);
    } catch (e) { next(e); }
  });
  app.delete('/api/admin/quotes/:id', requireAdmin, async (req, res, next) => {
    try {
      const q = await quotes.get(req.params.id);
      if (!q || !(await quotes.remove(q.id))) return res.status(404).json({ error: 'Quote request not found.' });
      await log('quote.deleted', { ip: req.ip, ref: q.id, detail: q.business || q.name });
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  // Turn a quote request into a client (status Lead), keeping the request as the first note.
  app.post('/api/admin/quotes/:id/client', requireAdmin, async (req, res, next) => {
    try {
      const q = await quotes.get(req.params.id);
      if (!q) return res.status(404).json({ error: 'Quote request not found.' });
      if (q.clientId && await clients.get(q.clientId)) return res.json({ clientId: q.clientId });
      const c = newClient({
        name: q.business || q.name, contactName: q.name, email: q.email, phone: q.phone, website: q.website,
        status: 'lead', source: 'Website quote request', industry: /plan [abc]|restaurant|takeaway/i.test(q.package) ? 'restaurant' : 'other',
      });
      const lines = [`Quote request from the website (${new Date(q.createdAt).toLocaleDateString('en-GB')})`];
      if (q.package) lines.push(`Interested in: ${q.package}`);
      if (q.budget) lines.push(`Budget: ${q.budget}`);
      if (q.timeline) lines.push(`Timeline: ${q.timeline}`);
      lines.push('', q.message);
      c.notes.push(newNote(lines.join('\n')));
      await clients.put(c);
      q.clientId = c.id; q.status = q.status === 'new' ? 'contacted' : q.status; q.updatedAt = new Date().toISOString();
      await quotes.put(q);
      await log('client.created', { ip: req.ip, ref: c.id, detail: `${c.name} (from quote request)` });
      res.status(201).json({ clientId: c.id });
    } catch (e) { next(e); }
  });

  return { quotes };
}
