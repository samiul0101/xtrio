// Admin login: password check, server-side sessions and rate limiting.
//
// - The password comes from ADMIN_PASSWORD, or better ADMIN_PASSWORD_HASH (scrypt, made with
//   `npm run hash-password`), so the plain password doesn't have to sit in the server settings.
// - Each login gets a random 256-bit session token. Only its SHA-256 hash is stored, so a leaked
//   database or file can't be used to log in. Sessions end after 2 hours idle or 12 hours in total,
//   and can be signed out from the Security page.
// - Failed logins are limited per IP (5 per 15 minutes, then locked out with growing delays) and
//   overall (30 per 15 minutes), and every attempt is written to the activity log.
import crypto from 'node:crypto';
import { lazyCollection } from './collection.js';

const IDLE_MS = 2 * 3600e3;
const ABSOLUTE_MS = 12 * 3600e3;
const WINDOW_MS = 15 * 60e3;
const PER_IP = 5;
const GLOBAL = 30;

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const scrypt = (pw, salt, len = 64) => new Promise((ok, fail) =>
  crypto.scrypt(String(pw), salt, len, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? fail(e) : ok(k))));

/** Format: scrypt$<salt hex>$<key hex> */
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${(await scrypt(pw, salt)).toString('hex')}`;
}

export function createAuth({ log }) {
  const PLAIN = process.env.ADMIN_PASSWORD || '';
  const HASH = process.env.ADMIN_PASSWORD_HASH || '';
  const configured = Boolean(PLAIN || HASH);
  const sessions = lazyCollection('admin_sessions');
  const cache = new Map(); // tokenHash -> session, to avoid a DB read on every request
  const failures = new Map(); // ip -> { n, t, lockedUntil, strikes }
  let globalFails = { n: 0, t: Date.now() };

  // A per-process key for comparing plain passwords in constant time, whatever their length.
  const cmpKey = crypto.randomBytes(32);
  const digest = (s) => crypto.createHmac('sha256', cmpKey).update(String(s)).digest();

  async function checkPassword(pw) {
    if (typeof pw !== 'string' || !pw || pw.length > 256) return false;
    if (HASH) {
      const [algo, salt, key] = HASH.split('$');
      if (algo !== 'scrypt' || !salt || !key) { console.error('ADMIN_PASSWORD_HASH is not in scrypt$salt$key format.'); return false; }
      const want = Buffer.from(key, 'hex');
      const got = await scrypt(pw, Buffer.from(salt, 'hex'), want.length);
      return crypto.timingSafeEqual(got, want);
    }
    return crypto.timingSafeEqual(digest(pw), digest(PLAIN));
  }

  function limited(ip) {
    const now = Date.now();
    if (now - globalFails.t > WINDOW_MS) globalFails = { n: 0, t: now };
    if (globalFails.n >= GLOBAL) return Math.ceil((globalFails.t + WINDOW_MS - now) / 60e3);
    const f = failures.get(ip);
    if (f?.lockedUntil > now) return Math.ceil((f.lockedUntil - now) / 60e3);
    return 0;
  }
  function recordFailure(ip) {
    const now = Date.now();
    globalFails.n += 1;
    const f = failures.get(ip) || { n: 0, t: now, lockedUntil: 0, strikes: 0 };
    if (now - f.t > WINDOW_MS) { f.n = 0; f.t = now; }
    f.n += 1;
    if (f.n >= PER_IP) { f.strikes += 1; f.lockedUntil = now + WINDOW_MS * 2 ** (f.strikes - 1); f.n = 0; f.t = now; }
    failures.set(ip, f);
    if (failures.size > 5000) failures.delete(failures.keys().next().value);
    return f.lockedUntil > now;
  }

  function cookieName(req) { return req.secure ? '__Host-xtrio_admin' : 'xtrio_admin'; }
  function cookie(req, value, maxAgeSec) {
    return `${cookieName(req)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${req.secure ? '; Secure' : ''}`;
  }
  function readToken(req) {
    const name = cookieName(req);
    const m = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(`${name}=`));
    return m ? m.slice(name.length + 1) : '';
  }
  const device = (ua) => {
    const s = String(ua || '');
    const os = /iPhone|iPad/.test(s) ? 'iPhone/iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /Mac OS/.test(s) ? 'Mac' : /Linux/.test(s) ? 'Linux' : 'Unknown device';
    const br = /Edg\//.test(s) ? 'Edge' : /Chrome\//.test(s) ? 'Chrome' : /Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : 'browser';
    return `${br} on ${os}`;
  };

  async function load(req) {
    const token = readToken(req);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const id = sha256(token);
    const now = Date.now();
    // Re-read from storage every minute, so a session signed out elsewhere stops working.
    let c = cache.get(id);
    if (!c || now - c.at > 60e3) { const fresh = await sessions.get(id); c = fresh ? { s: fresh, at: now } : null; if (c) cache.set(id, c); else cache.delete(id); }
    if (!c) return null;
    const s = c.s;
    if (now > s.expiresAt || now - s.lastSeen > IDLE_MS) { cache.delete(id); await sessions.remove(id); return null; }
    // Write "last seen" back at most once a minute.
    if (now - s.lastSeen > 60e3) { s.lastSeen = now; s.ip = req.ip; await sessions.put(s); }
    return s;
  }

  return {
    get configured() { return configured; },
    usingHash: Boolean(HASH),

    /** Express middleware: sets req.session for a valid admin session. */
    async session(req, _res, next) {
      try { req.session = configured ? await load(req) : null; next(); } catch (e) { next(e); }
    },

    async login(req, res) {
      if (!configured) return res.status(503).json({ error: 'Admin is not set up. Add ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) on the server.' });
      const ip = req.ip;
      const wait = limited(ip);
      if (wait) return res.status(429).json({ error: `Too many attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}.` });
      const ok = await checkPassword(req.body?.password);
      if (!ok) {
        const locked = recordFailure(ip);
        await log('login.failed', { ip, detail: device(req.get('user-agent')) });
        await new Promise((r) => setTimeout(r, 400 + Math.random() * 400));
        return res.status(locked ? 429 : 401).json({ error: locked ? 'Too many wrong passwords. Login is locked for a while.' : 'Wrong password.' });
      }
      failures.delete(ip);
      const token = crypto.randomBytes(32).toString('base64url');
      const now = Date.now();
      const s = {
        id: sha256(token), createdAt: new Date(now).toISOString(), lastSeen: now, expiresAt: now + ABSOLUTE_MS,
        ip, device: device(req.get('user-agent')),
      };
      await sessions.put(s); cache.set(s.id, { s, at: now });
      await log('login', { ip, detail: s.device });
      // Tidy up expired sessions now and then.
      sessions.removeWhere((x) => Date.now() > x.expiresAt || Date.now() - x.lastSeen > IDLE_MS).catch(() => {});
      res.set('Set-Cookie', cookie(req, token, ABSOLUTE_MS / 1000)).json({ ok: true });
    },

    async logout(req, res) {
      if (req.session) { cache.delete(req.session.id); await sessions.remove(req.session.id); await log('logout', { ip: req.ip }); }
      res.set('Set-Cookie', cookie(req, '', 0)).json({ ok: true });
    },

    async list(current) {
      const now = Date.now();
      return (await sessions.list())
        .filter((s) => now <= s.expiresAt && now - s.lastSeen <= IDLE_MS)
        .map((s) => ({ id: s.id.slice(0, 12), device: s.device, ip: s.ip, createdAt: s.createdAt, lastSeen: new Date(s.lastSeen).toISOString(), current: s.id === current?.id }));
    },

    /** Sign out every session except the current one. */
    async revokeOthers(current) {
      const n = await sessions.removeWhere((s) => s.id !== current?.id);
      for (const k of [...cache.keys()]) if (k !== current?.id) cache.delete(k);
      return n;
    },
    async revoke(prefix, current) {
      const n = await sessions.removeWhere((s) => s.id.startsWith(prefix) && s.id !== current?.id);
      for (const k of [...cache.keys()]) if (k.startsWith(prefix) && k !== current?.id) cache.delete(k);
      return n;
    },
    limits: { IDLE_MS, ABSOLUTE_MS, PER_IP, WINDOW_MS },
  };
}
