// The XTRIO Monitor app: watching the restaurants, without access to the admin.
//
// An admin makes a 6-digit code for a person (Monitor → Add a person). Typing it in the app, or at /monitor in a browser,
// links that phone or screen. It then has its own random key that can only see the live board and mark alerts as being
// dealt with: never clients' documents, agreements, prices or settings. The page holds the key in an HttpOnly cookie, the
// app also keeps it for its alarm (server/alarm-phones.js, same table). Remove on the Monitor page stops both at once.
import crypto from 'node:crypto';
import { lazyCollection } from './collection.js';

const MIN = 60e3;
const CODE_MS = 15 * MIN;
const WINDOW_MS = 15 * MIN; const PER_IP = 6; const GLOBAL = 60;   // wrong codes allowed
const MAX_PHONES = 25;
const SEEN_MS = 30e3;
const COOKIE = 'xtrio_monitor';
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '');

export function mountMonitorApp(app, { requireAdmin, log, monitor }) {
  const phones = lazyCollection('admin_alarm_phones');
  const codes = lazyCollection('monitor_codes');   // id = hash of the code

  /* ---------- who is asking ---------- */
  const cookieOf = (req) => (req.get('cookie') || '').split(';').map((c) => c.trim().split('=')).find(([k]) => k === COOKIE)?.[1] || '';
  const setCookie = (req, res, value, days) => res.cookie(COOKIE, value, { httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/api/monitor-app', maxAge: days * 864e5 });
  async function requireMonitor(req, res, next) {
    try {
      if (req.method !== 'GET' && req.get('x-xtrio-monitor') !== '1') return res.status(403).json({ error: 'Request blocked.' });
      res.set('Cache-Control', 'no-store');
      const token = cookieOf(req); const p = TOKEN_RE.test(token) ? await phones.get(sha256(token)) : null;
      if (p?.role === 'monitor') { req.person = p; return next(); }
      if (req.session) { req.person = { name: 'Admin' }; return next(); }   // signed in to the admin in this browser
      return res.status(401).json({ error: 'Enter your code.' });
    } catch (e) { return next(e); }
  }

  /* ---------- linking with a code ---------- */
  const fails = new Map(); let all = { n: 0, t: Date.now() };
  const blocked = (ip) => {
    const now = Date.now(); const f = fails.get(ip);
    if (f && now - f.t > WINDOW_MS) fails.delete(ip);
    if (now - all.t > WINDOW_MS) all = { n: 0, t: now };
    return all.n >= GLOBAL || (fails.get(ip)?.n || 0) >= PER_IP;
  };
  const wrong = (ip) => { if (fails.size > 5000) fails.clear(); const f = fails.get(ip) || { n: 0, t: Date.now() }; f.n += 1; fails.set(ip, f); all.n += 1; };

  app.post('/api/monitor-app/link', async (req, res, next) => {
    try {
      if (req.get('x-xtrio-monitor') !== '1') return res.status(403).json({ error: 'Request blocked.' });
      if (blocked(req.ip)) return res.status(429).json({ error: 'Too many wrong codes. Try again in 15 minutes.' });
      const code = str(req.body?.code, 20).replace(/\D/g, '');
      const c = code.length === 6 ? await codes.get(sha256(code)) : null;
      // Removing it is what uses it up, so two phones can't share one code
      if (!c || c.until < Date.now() || !(await codes.remove(c.id))) { wrong(req.ip); return res.status(400).json({ error: 'This code is wrong or has run out. Ask for a new one.' }); }
      const device = str(req.body?.device, 64); const inApp = /^[\w-]{8,64}$/.test(device);
      if ((await phones.list()).filter((p) => !inApp || p.device !== device).length >= MAX_PHONES) return res.status(409).json({ error: `${MAX_PHONES} phones are linked already. Remove one in the admin first.` });
      const token = crypto.randomBytes(32).toString('base64url');
      const model = str(req.body?.name, 60);
      const phone = { id: sha256(token), role: 'monitor', screen: !inApp, device: inApp ? device : crypto.randomUUID(), name: c.name, model, createdAt: new Date().toISOString(), lastSeen: 0, ready: false, testAt: 0 };
      await phones.put(phone);
      if (inApp) await phones.removeWhere((p) => p.device === device && p.id !== phone.id);
      await log('monitor.person', { ip: req.ip, detail: `${c.name}${model ? ` (${model})` : ''}` });
      setCookie(req, res, token, 400);
      return res.status(201).json({ ok: true, name: c.name, ...(inApp ? { token } : {}) });   // the app's alarm needs the key itself
    } catch (e) { return next(e); }
  });
  app.post('/api/admin/monitor-codes', requireAdmin, async (req, res, next) => {
    try {
      const name = str(req.body?.name, 40);
      if (!name) return res.status(400).json({ error: 'Type the person\'s name.' });
      await codes.removeWhere((c) => c.until < Date.now());
      let code; do { code = String(crypto.randomInt(1e6)).padStart(6, '0'); } while (await codes.get(sha256(code)));
      const until = Date.now() + CODE_MS;
      await codes.put({ id: sha256(code), name, until, createdAt: new Date().toISOString() });
      res.status(201).json({ code, until, minutes: CODE_MS / MIN });
    } catch (e) { next(e); }
  });

  /* ---------- the board ---------- */
  app.get('/api/monitor-app/board', requireMonitor, async (req, res, next) => {
    try {
      const p = req.person;
      if (p.screen && Date.now() - (p.lastSeen || 0) > SEEN_MS && await phones.get(p.id)) await phones.put({ ...p, lastSeen: Date.now() });   // the app reports itself through its alarm
      const now = Date.now(); const online = (x) => now - (x.lastSeen || 0) < 70e3;
      const mine = p.id && !p.screen ? await phones.get(p.id) : null;
      const watching = (await phones.list()).filter((x) => x.role === 'monitor').map((x) => ({ name: x.name, online: online(x), rings: !x.screen && x.ready !== false && online(x), screen: Boolean(x.screen), battery: x.screen ? null : x.battery ?? null }));
      res.json({ me: p.name, alarm: mine ? (online(mine) ? (mine.ready !== false ? 'ok' : 'setup') : now - Date.parse(mine.createdAt) < 60e3 ? 'ok' : 'off') : null, watching, ...(await monitor.board()) });
    } catch (e) { next(e); }
  });
  app.post('/api/monitor-app/seen', requireMonitor, async (req, res, next) => {
    try {
      return await monitor.acknowledge(str(req.body?.id, 200), req.person.name) ? res.json({ ok: true }) : res.status(404).json({ error: 'This is already solved.' });
    } catch (e) { return next(e); }
  });
  app.post('/api/monitor-app/leave', requireMonitor, async (req, res, next) => {
    try { if (req.person.id) await phones.remove(req.person.id); setCookie(req, res, '', 0); res.json({ ok: true }); } catch (e) { next(e); }
  });
}
