// Monitor: watches every restaurant XTRIO supplies and alerts you when something needs you.
//   - Each restaurant's website sends a small report every minute (POST /api/monitor/beat) with its own secret key.
//   - We also open each website every minute, so a website that is completely down is noticed too.
//   - server/monitor-rules.js decides what is wrong. This file keeps the alerts and sends them.
// Reports hold order numbers, times and counts, never customer details.
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { lazyCollection, newId } from './collection.js';
import { sendMail, emailStatus, NOTIFY_TO } from './mailer.js';
import { pushAll, pushInfo, mountPushRoutes } from './push.js';
import { startBackups, backupHours } from './backup.js';
import { lookExpiry, expiryProblems } from './site-expiry.js';
import { LIMITS, FRESH_MIN, BACKUP_HOURS, cleanReport, judge, isUnknown, levelOf } from './monitor-rules.js';

const MIN = 60e3;
const SWEEP_MS = 20e3;
const RING_EVERY = 2 * MIN; const RING_MAX = 15;   // a red alert rings again until "Seen", for up to half an hour
const QUIET_AFTER = 6 * 60 * MIN;                  // an amber problem that comes and goes is not emailed again within this time
const KEEP = 1000;
// "I'm dealing with it" runs out for these if the order is still stuck: the alarm sounds again, so nothing is forgotten.
const seenFor = (key) => (key.startsWith('printer:') ? 10 * MIN : SEEN_FOR[key] || Infinity);
const SEEN_FOR = { orders: 5 * MIN, late: 10 * MIN };
const SITE = 'https://xtrio.co.uk';
const OWN = { id: 'xtrio', name: 'XTRIO website', contactName: '', phone: '' };   // our own website: its certificate, domain and backup are checked here
const LIVE_HOST = /^(www\.)?xtrio\.co\.uk$/i;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const KEY_RE = /^xm_([a-f0-9]{12})\.[A-Za-z0-9_-]{43}$/;

export function siteUrl(v) {
  try {
    const u = new URL(/^https?:\/\//i.test(String(v)) ? String(v).trim() : `https://${String(v).trim()}`);
    if (process.env.MONITOR_ALLOW_HTTP !== '1' && (u.protocol !== 'https:' || u.port || !/\.[a-z]{2,}$/i.test(u.hostname))) return '';
    return u.origin;
  } catch { return ''; }
}
const limit = (v, dflt) => { const n = Math.round(Number(v)); return n >= 1 && n <= 240 ? n : dflt; };

export function mountMonitorRoutes(app, { requireAdmin, log }) {
  const clients = lazyCollection('clients');
  const settings = lazyCollection('admin_settings');
  // Each is written in one place only, so two writers never overwrite each other's work:
  const links = lazyCollection('monitor_links');     // admin: key, website, limits
  const states = lazyCollection('monitor_states');   // the report handler
  const checks = lazyCollection('monitor_checks');   // the sweep: our own look at the website
  const expiry = lazyCollection('monitor_expiry');   // the sweep: certificate and domain end dates
  const alerts = lazyCollection('monitor_alerts');   // the sweep
  const seen = lazyCollection('monitor_seen');       // the "Seen" button (id = alert id)
  mountPushRoutes(app, { requireAdmin, log });

  /* ---------- reports from the restaurants ---------- */
  const badKeys = new Map();
  const tooMany = (ip) => {
    const now = Date.now(); const b = badKeys.get(ip) || { n: 0, t: now };
    if (now - b.t > 10 * MIN) { b.n = 0; b.t = now; }
    if (badKeys.size > 5000) badKeys.clear();
    badKeys.set(ip, b);
    return b;
  };
  app.post('/api/monitor/beat', async (req, res, next) => {
    try {
      const bad = tooMany(req.ip);
      if (bad.n >= 30) return res.status(429).json({ error: 'Too many wrong keys.' });
      const key = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
      const id = KEY_RE.exec(key)?.[1];
      const link = id ? await links.get(id) : null;
      if (!link || !crypto.timingSafeEqual(Buffer.from(sha256(key)), Buffer.from(link.keyHash))) { bad.n += 1; return res.status(401).json({ error: 'Unknown key.' }); }
      const now = Date.now(); const report = cleanReport(req.body || {}); const old = await states.get(id);
      // When did we first hear about each waiting order? Our own clock, so a wrong clock at the restaurant doesn't matter.
      const first = report.orders ? Object.fromEntries(report.orders.map((o) => [o.id, old?.seen?.[o.id] ?? now])) : old?.seen || {};
      await states.put({ id, at: now, report, seen: first, createdAt: old?.createdAt || new Date(now).toISOString() });
      res.json({ ok: true, tell: NOTIFY_TO() });   // who the restaurant's website emails when it can't reach us
      if (timer) sweep();   // an accepted order stops the alarm at once, not at the next sweep
    } catch (e) { next(e); }
  });

  /* ---------- our own look at each website ---------- */
  async function look(url) {
    try {
      const r = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(15e3), headers: { 'User-Agent': 'XTRIO-Monitor' } });
      if (r.status >= 500) return `It answers with error ${r.status}`;
      const j = await r.json().catch(() => null);
      return j && j.db === false ? 'Its database is not answering' : '';
    } catch (e) { return e.name === 'TimeoutError' ? 'It takes over 15 seconds to answer' : 'It does not answer'; }
  }
  async function checkSite(link) {
    const old = await checks.get(link.id);
    if (old && old.url === link.url && Date.now() - old.at < MIN - 5e3) return old;
    const why = await look(link.url); const now = Date.now();
    const c = { id: link.id, url: link.url, at: now, why, fails: why ? (old?.url === link.url ? old.fails : 0) + 1 : 0, okAt: why ? old?.okAt || null : now, createdAt: old?.createdAt || new Date(now).toISOString() };
    await checks.put(c);
    return c;
  }

  // Certificate and domain dates. Looked up on the side: a slow registry must never delay an order alert.
  const looking = new Set();
  async function expiryOf(id, url) {
    const x = await expiry.get(id);
    if ((!x || x.url !== url || Date.now() >= x.nextAt) && !looking.has(id)) {
      looking.add(id);
      lookExpiry(id, url, x).then((n) => expiry.put(n)).catch((e) => console.error('Monitor, expiry:', e.message)).finally(() => looking.delete(id));
    }
    return x?.url === url ? x : null;
  }

  /* ---------- alerts ---------- */
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function email(c, a) {
    const call = c === OWN ? '' : c.phone ? `Call ${c.contactName || 'the owner'}: ${c.phone}` : 'No phone number saved for this client.';
    return sendMail({
      subject: `${a.level === 'red' ? '🔴' : '🟠'} ${c.name}: ${a.title}`,
      text: `${c.name}\n${a.title}\n${a.detail}\n\n${call}\n\nOpen the monitor: ${SITE}/admin#/monitor`,
      html: `<div style="font-family:Arial,sans-serif;color:#0A1A3C;max-width:560px"><p style="margin:0;color:#64748B">${esc(c.name)}</p><h2 style="margin:4px 0 8px;color:${a.level === 'red' ? '#B91C1C' : '#92400E'}">${esc(a.title)}</h2>
        <p>${esc(a.detail)}</p><p><b>${esc(call)}</b></p><p><a href="${SITE}/admin#/monitor" style="display:inline-block;background:#2563EB;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:600">Open the monitor</a></p></div>`,
    });
  }
  const push = (c, a, solved = false) => pushAll({ tag: a.id, level: solved ? 'green' : a.level, title: solved ? `Solved: ${c.name}` : `${c.name}: ${a.title}`, body: solved ? a.title : a.detail });

  async function handle(link, client, open, history) {
    const [state, check, exp] = await Promise.all([states.get(link.id), checkSite(link), expiryOf(link.id, link.url)]);
    const { problems, unknown } = judge({ link, state, check, now: Date.now() });
    await apply(client, [...problems, ...expiryProblems(exp, Date.now())], (key) => (EXPIRY.includes(key) ? !exp : isUnknown(unknown, key)), open, history);
  }
  async function handleOwn(open, history) {
    const [exp, hours] = await Promise.all([expiryOf(OWN.id, SITE), backupHours()]);
    const problems = expiryProblems(exp, Date.now());
    if (hours === null || hours >= BACKUP_HOURS) problems.push({ key: 'backup', level: 'amber', title: 'The nightly XTRIO backup is not working', detail: `${hours === null ? 'There is no backup yet' : 'The last one is over a day old'}. Open Security & backup and press "Make a backup now" to see why.` });
    await apply(OWN, problems, (key) => (key === 'backup' ? hours === undefined : !exp), open, history);
  }
  const EXPIRY = ['cert', 'domain'];
  /** Open, update, ring and close alerts so they match the problems there are now. unsure(key) = can't be judged: leave it as it is. */
  async function apply(client, problems, unsure, open, history) {
    const now = Date.now();
    for (const p of problems) {
      let a = open.find((x) => x.key === p.key);
      const fresh = !a;
      if (fresh) a = { id: newId(), clientId: client.id, key: p.key, rings: 0, ringAt: 0, mailed: false, createdAt: new Date(now).toISOString() };
      const worse = !fresh && a.level === 'amber' && p.level === 'red';
      const more = !fresh && p.ids && p.ids.some((i) => !(a.ids || []).includes(i));   // another late order: ring again, also after "Seen"
      const before = JSON.stringify(a);
      Object.assign(a, { level: p.level, title: p.title, detail: p.detail, ids: p.ids });
      if (worse || more) { a.rings = 0; a.ringAt = 0; a.newAt = now; }
      if (worse) a.mailed = false;
      const acked = isSeen(a, await seen.get(a.id));
      const ring = a.level === 'red' && !acked && a.rings < RING_MAX && now - a.ringAt >= RING_EVERY;
      const flap = a.level === 'amber' && history.some((x) => x.clientId === client.id && x.key === p.key && x.mailed && now - Date.parse(x.resolvedAt) < QUIET_AFTER);
      const mail = !a.mailed && !flap;
      if (ring) { a.rings += 1; a.ringAt = now; }
      if (mail) a.mailed = true;
      // Saved before sending: a crash can't make the same alert go out over and over
      if (JSON.stringify(a) !== before || fresh) { await alerts.put(a); events.emit('change'); }
      if (ring) await push(client, a);
      if (mail) { const sent = await email(client, a); if (!sent.sent && a.level === 'amber') await push(client, a); }   // no email set up: the phone gets it
    }
    for (const a of open) {
      if (problems.some((p) => p.key === a.key) || unsure(a.key)) continue;
      a.resolvedAt = new Date().toISOString();
      const s = await seen.get(a.id); if (s) { a.who = s.who; a.seenAt = s.at; }   // for the history
      await alerts.put(a); await seen.remove(a.id); events.emit('change');
      if (a.rings) await push(client, a, true);
    }
  }
  async function forget(id) {
    await Promise.all([links.remove(id), states.remove(id), checks.remove(id), expiry.remove(id)]);
    for (const a of (await alerts.list()).filter((x) => x.clientId === id && !x.resolvedAt)) { a.resolvedAt = new Date().toISOString(); await alerts.put(a); await seen.remove(a.id); }
  }

  /* ---------- feed for the alarm phones ---------- */
  const events = new EventEmitter(); events.setMaxListeners(200);   // "change" = the list of open alerts changed (in this process)
  const isSeen = (a, s) => Boolean(s && s.at >= (a.newAt || 0) && (a.level !== 'red' || Date.now() - s.at < seenFor(a.key)));
  /** Every alert that still needs attention, urgent first. Safe for a locked screen: no customer details. */
  async function openAlerts() {
    const [as, cs, ls, ss] = await Promise.all([alerts.list(), clients.list(), links.list(), seen.list()]);
    const by = (l) => Object.fromEntries(l.map((x) => [x.id, x])); const C = by([...cs, OWN]); const L = by([...ls, OWN]); const S = by(ss);
    return as.filter((a) => !a.resolvedAt && C[a.clientId] && L[a.clientId] && !L[a.clientId].paused).map((a) => {
      const c = C[a.clientId];
      return { id: a.id, level: a.level === 'red' ? 'urgent' : 'normal', title: a.title, text: a.detail, at: a.createdAt, acked: isSeen(a, S[a.id]),
        business: { id: c.id, name: c.name }, call: c.phone ? { name: c.contactName || c.name, phone: c.phone } : null, shop: c.businessPhone || '', link: '/admin#/monitor' };
    }).sort((a, b) => (a.level === b.level ? b.at.localeCompare(a.at) : a.level === 'urgent' ? -1 : 1));
  }
  /** Someone is dealing with it: every phone stops ringing. False when it is already solved. */
  async function acknowledge(id, who = 'admin') {
    const a = await alerts.get(String(id));
    if (!a || a.resolvedAt) return false;
    await seen.put({ id: a.id, at: Date.now(), who: String(who).slice(0, 80), createdAt: new Date().toISOString() });
    events.emit('change');
    return true;
  }

  /** Everything the XTRIO Monitor app shows (server/monitor-app.js): live orders, open alerts and what was solved. No customer details. */
  async function board() {
    const [as, cs, ls, ss, st, ck] = await Promise.all([alerts.list(), clients.list(), links.list(), seen.list(), states.list(), checks.list()]);
    const by = (l) => Object.fromEntries(l.map((x) => [x.id, x])); const C = by([...cs, OWN]); const L = by([...ls, OWN]); const S = by(ss); const T = by(st); const K = by(ck);
    const now = Date.now(); const open = as.filter((a) => !a.resolvedAt && C[a.clientId] && L[a.clientId] && !L[a.clientId].paused);
    const people = (c) => ({ owner: c.contactName || '', phone: c.phone || '', shop: c.businessPhone || '' });
    const rank = { red: 0, amber: 1, green: 2, off: 3 };
    return {
      now,
      restaurants: ls.filter((l) => C[l.id]).map((l) => {
        const c = C[l.id]; const state = T[l.id]; const r = state && !l.paused && now - state.at < FRESH_MIN * MIN ? state.report : null; const age = r ? Math.floor((now - state.at) / MIN) : 0;
        return {
          id: l.id, name: c.name, ...people(c), paused: Boolean(l.paused), limits: { ...LIMITS, ...(l.limits || {}) }, lastReport: state?.at || null, live: Boolean(r),
          siteOk: K[l.id] ? K[l.id].fails === 0 : null, open: r?.open ?? null, today: r?.today ?? null, bookings: r?.bookings?.length ?? null,
          till: r?.till ? !(r.till.taking && r.till.off > 0) : null, phones: r?.phones ?? null, printers: r?.printers ?? null, calls: r?.calls ? { today: r.calls.today, answered: r.calls.answered } : null, pausedTo: r?.flow?.pausedTo > now ? r.flow.pausedTo : 0, ordersOff: r?.flow?.off ?? false,
          orders: r ? [...(r.orders || []).map((o) => ({ id: o.id, mode: o.mode, stage: 'new', since: state.seen?.[o.id] ?? state.at })),
            ...(r.active || []).map((o) => ({ ...o, late: o.late === null ? null : o.late + age }))] : [],
          sendsActive: Boolean(r?.active),
          level: levelOf({ state, alerts: open.filter((a) => a.clientId === l.id), paused: l.paused }),
        };
      }).sort((a, b) => a.name.localeCompare(b.name)),
      alerts: open.map((a) => ({ id: a.id, clientId: a.clientId, client: C[a.clientId].name, ...people(C[a.clientId]), level: a.level, title: a.title, detail: a.detail, at: Date.parse(a.createdAt), seen: isSeen(a, S[a.id]), who: S[a.id]?.who || '', seenAt: S[a.id]?.at || null }))
        .sort((a, b) => Number(a.seen) - Number(b.seen) || rank[a.level] - rank[b.level] || a.at - b.at),
      history: as.filter((a) => a.resolvedAt && C[a.clientId]).slice(0, 40).map((a) => ({ id: a.id, clientId: a.clientId, client: C[a.clientId].name, level: a.level, title: a.title, at: Date.parse(a.createdAt), solvedAt: Date.parse(a.resolvedAt), who: a.who || '', seenAt: a.seenAt || null })),
    };
  }

  /* ---------- the sweep ---------- */
  const me = newId(); let busy = false; let timer = null; let sweeps = 0;
  // If the host runs this website in more than one process, only one of them does the sweep.
  async function myTurn() {
    const l = await settings.get('monitor-lease'); const now = Date.now();
    if (l && l.owner !== me && l.until > now) return false;
    await settings.put({ id: 'monitor-lease', owner: me, until: now + 90e3, createdAt: l?.createdAt || new Date().toISOString() });
    if (l?.owner === me) return true;
    await new Promise((r) => { setTimeout(r, 1000); });
    return (await settings.get('monitor-lease'))?.owner === me;
  }
  async function sweep() {
    if (busy) return;
    busy = true;
    try {
      if (!(await myTurn())) return;
      const [ls, all] = await Promise.all([links.list(), alerts.list()]);
      const open = all.filter((a) => !a.resolvedAt); const history = all.filter((a) => a.resolvedAt);
      const mine = (id) => open.filter((a) => a.clientId === id);
      await Promise.all([handleOwn(mine(OWN.id), history).catch((e) => console.error('Monitor:', e.message)), ...ls.map(async (link) => {
        try {
          const client = await clients.get(link.id);
          if (!client) return await forget(link.id);
          if (!link.paused) await handle(link, client, mine(link.id), history);
        } catch (e) { console.error('Monitor:', link.id, e.message); }   // one restaurant's trouble never stops the others
        return undefined;
      })]);
      if (++sweeps % 180 === 0) { const old = history.slice(KEEP); const ids = new Set(old.map((a) => a.id)); if (ids.size) await alerts.removeWhere((a) => ids.has(a.id)); }
    } catch (e) { console.error('Monitor:', e.message); } finally { busy = false; }
  }
  // Hostinger can run a preview copy per pull request, maybe on the real database. Only the real website sends alerts.
  function startWhenLive(req, _res, next) {
    if (!timer && (LIVE_HOST.test(String(req.get('host') || '').split(':')[0]) || process.env.MONITOR_LIVE === '1')) { timer = setInterval(sweep, SWEEP_MS); timer.unref(); sweep(); startBackups(); }
    next();
  }

  /* ---------- admin ---------- */
  app.get('/api/admin/monitor', requireAdmin, async (_req, res, next) => {
    try {
      const [ls, cs, as, ss, st, ck, ex, push_] = await Promise.all([links.list(), clients.list(), alerts.list(), seen.list(), states.list(), checks.list(), expiry.list(), pushInfo()]);
      const by = (l) => Object.fromEntries(l.map((x) => [x.id, x])); const C = by([...cs, OWN]); const S = by(st); const K = by(ck); const E = by(ex); const A = by(ss); const L = by(ls);
      const now = Date.now();
      const view = (a) => { const c = C[a.clientId]; return { id: a.id, clientId: a.clientId, own: a.clientId === OWN.id, client: c?.name || 'Deleted client', owner: c?.contactName || '', phone: c?.phone || '', level: a.level, title: a.title, detail: a.detail, createdAt: a.createdAt, resolvedAt: a.resolvedAt || null, seen: isSeen(a, A[a.id]) }; };
      const open = as.filter((a) => !a.resolvedAt && C[a.clientId] && !L[a.clientId]?.paused);
      const rank = { red: 0, amber: 1, green: 2, off: 3 };
      res.json({
        restaurants: ls.filter((l) => C[l.id]).map((l) => {
          const state = S[l.id]; const c = C[l.id]; const fresh = state && now - state.at < FRESH_MIN * MIN; const r = fresh ? state.report : null;
          return {
            id: l.id, name: c.name, owner: c.contactName, phone: c.phone, url: l.url, paused: Boolean(l.paused), limits: { ...LIMITS, ...(l.limits || {}) },
            lastReport: state?.at || null, siteOk: K[l.id] ? K[l.id].fails === 0 : null, open: r?.open ?? null, orders: r?.orders?.length ?? null, bookings: r?.bookings?.length ?? null, phones: r?.phones ?? null,
            backup: r?.backup ?? null, domainTo: E[l.id]?.domain?.to ?? null,
            level: levelOf({ state, alerts: open.filter((a) => a.clientId === l.id), paused: l.paused }),
          };
        }).sort((a, b) => rank[a.level] - rank[b.level] || a.name.localeCompare(b.name)),
        alerts: open.map(view).sort((a, b) => rank[a.level] - rank[b.level] || b.createdAt.localeCompare(a.createdAt)),
        history: as.filter((a) => a.resolvedAt).slice(0, 30).map(view),
        canConnect: cs.filter((c) => !ls.some((l) => l.id === c.id) && c.status !== 'ended').map((c) => ({ id: c.id, name: c.name, website: c.website })),
        own: { domainTo: E[OWN.id]?.domain?.to ?? null, certTo: E[OWN.id]?.cert?.to ?? null },
        push: push_, email: emailStatus().configured, running: Boolean(timer),
      });
    } catch (e) { next(e); }
  });
  app.post('/api/admin/monitor/alerts/:id/seen', requireAdmin, async (req, res, next) => {
    try {
      return await acknowledge(req.params.id) ? res.json({ ok: true }) : res.status(404).json({ error: 'This alert is already solved.' });
    } catch (e) { next(e); }
  });
  // Connect a restaurant, or make a new key for it (the old one stops working). The key is shown once; only its hash is kept.
  app.post('/api/admin/monitor/:clientId/connect', requireAdmin, async (req, res, next) => {
    try {
      const c = await clients.get(req.params.clientId);
      if (!c) return res.status(404).json({ error: 'Client not found.' });
      const old = await links.get(c.id); const url = siteUrl(req.body?.url || old?.url || c.website);
      if (!url) return res.status(400).json({ error: 'Type the restaurant\'s website, for example spicecottagenewport.com.' });
      const key = `xm_${c.id}.${crypto.randomBytes(32).toString('base64url')}`;
      await links.put({ ...(old || { id: c.id, createdAt: new Date().toISOString() }), url, keyHash: sha256(key) });
      await log('monitor.connected', { ip: req.ip, ref: c.id, detail: `${c.name}${old ? ' (new key)' : ''}` });
      res.status(201).json({ key, url });
    } catch (e) { next(e); }
  });
  app.put('/api/admin/monitor/:clientId', requireAdmin, async (req, res, next) => {
    try {
      const l = await links.get(req.params.clientId);
      if (!l) return res.status(404).json({ error: 'This restaurant is not connected.' });
      const b = req.body || {};
      if (b.url !== undefined) { const url = siteUrl(b.url); if (!url) return res.status(400).json({ error: 'Check the website address.' }); l.url = url; }
      l.limits = { orderMin: limit(b.orderMin, l.limits?.orderMin ?? LIMITS.orderMin), bookingMin: limit(b.bookingMin, l.limits?.bookingMin ?? LIMITS.bookingMin), lateMin: limit(b.lateMin, l.limits?.lateMin ?? LIMITS.lateMin) };
      if (b.paused !== undefined) l.paused = b.paused === true;
      await links.put(l);
      await log('monitor.settings', { ip: req.ip, ref: l.id, detail: `Orders ${l.limits.orderMin} min, bookings ${l.limits.bookingMin} min, late ${l.limits.lateMin} min${l.paused ? ', paused' : ''}` });
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  app.delete('/api/admin/monitor/:clientId', requireAdmin, async (req, res, next) => {
    try {
      const c = await clients.get(req.params.clientId);
      await forget(req.params.clientId);
      await log('monitor.disconnected', { ip: req.ip, ref: req.params.clientId, detail: c?.name || '' });
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  return { startWhenLive, sweep, openAlerts, board, acknowledge, events };
}
