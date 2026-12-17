// XTRIO website server: serves the built site from ./dist and a small plans API.
// Hostinger (Node.js web app): build command `npm run build`, entry file `server.js`.
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './server/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update(`xtrio:${ADMIN_PASSWORD}`).digest('hex');
const COOKIE = 'xtrio_admin';
const SESSION_HOURS = 12;

// No top-level await: Hostinger's LiteSpeed runner loads this file with require().
const storeReady = createStore();
storeReady.catch((e) => console.error('Plan storage failed to start:', e));
const store = {
  get kind() { return storeKind; },
  list: async () => (await storeReady).list(),
  create: async (d) => (await storeReady).create(d),
  update: async (id, d) => (await storeReady).update(id, d),
  remove: async (id) => (await storeReady).remove(id),
};
let storeKind = process.env.DB_HOST ? 'mysql' : 'file';
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '50kb' }));

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
  });
  next();
});

/* ---------- auth helpers ---------- */
const sign = (v) => crypto.createHmac('sha256', SECRET).update(v).digest('hex');
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
function readCookie(req, name) {
  const m = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(`${name}=`));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
}
function isAdmin(req) {
  if (!ADMIN_PASSWORD) return false;
  const [exp, sig] = readCookie(req, COOKIE).split('.');
  return Boolean(exp && sig && Number(exp) > Date.now() && safeEqual(sig, sign(exp)));
}
function requireAdmin(req, res, next) {
  if (!ADMIN_PASSWORD) return res.status(503).json({ error: 'Admin is not set up. Add ADMIN_PASSWORD on the server.' });
  if (!isAdmin(req)) return res.status(401).json({ error: 'Please log in.' });
  next();
}
const cookieOpts = (req, maxAgeSec) =>
  `Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${req.secure ? '; Secure' : ''}`;

// Simple login throttle: 10 tries per 15 minutes per IP
const attempts = new Map();
function throttled(ip) {
  const now = Date.now();
  const a = attempts.get(ip) || { n: 0, t: now };
  if (now - a.t > 15 * 60 * 1000) { a.n = 0; a.t = now; }
  a.n += 1; attempts.set(ip, a);
  return a.n > 10;
}

/* ---------- public API ---------- */
app.get('/api/plans', async (_req, res, next) => {
  try {
    const plans = (await store.list()).filter((p) => p.visible);
    res.set('Cache-Control', 'no-cache').json(plans);
  } catch (e) { next(e); }
});

/* ---------- admin API ---------- */
app.post('/api/admin/login', (req, res) => {
  if (!ADMIN_PASSWORD) return res.status(503).json({ error: 'Admin is not set up. Add ADMIN_PASSWORD on the server.' });
  if (throttled(req.ip)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  if (!safeEqual(req.body?.password ?? '', ADMIN_PASSWORD)) return res.status(401).json({ error: 'Wrong password.' });
  attempts.delete(req.ip);
  const exp = String(Date.now() + SESSION_HOURS * 3600 * 1000);
  res.set('Set-Cookie', `${COOKIE}=${exp}.${sign(exp)}; ${cookieOpts(req, SESSION_HOURS * 3600)}`).json({ ok: true });
});
app.post('/api/admin/logout', (req, res) => {
  res.set('Set-Cookie', `${COOKIE}=; ${cookieOpts(req, 0)}`).json({ ok: true });
});
app.get('/api/admin/me', (req, res) => res.json({ loggedIn: isAdmin(req), configured: Boolean(ADMIN_PASSWORD), storage: store.kind }));

app.get('/api/admin/plans', requireAdmin, async (_req, res, next) => {
  try { res.json(await store.list()); } catch (e) { next(e); }
});
app.post('/api/admin/plans', requireAdmin, async (req, res, next) => {
  try { res.status(201).json(await store.create(req.body)); } catch (e) { next(e); }
});
app.put('/api/admin/plans/:id', requireAdmin, async (req, res, next) => {
  try {
    const p = await store.update(req.params.id, req.body);
    return p ? res.json(p) : res.status(404).json({ error: 'Plan not found.' });
  } catch (e) { next(e); }
});
app.delete('/api/admin/plans/:id', requireAdmin, async (req, res, next) => {
  try {
    return (await store.remove(req.params.id)) ? res.json({ ok: true }) : res.status(404).json({ error: 'Plan not found.' });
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
app.use((_req, res) => res.status(404).sendFile(path.join(dist, 'index.html')));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong.' });
});

app.listen(PORT, () => console.log(`XTRIO site on http://localhost:${PORT} (plans stored in ${store.kind})`));
