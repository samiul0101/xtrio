// Android phones that sound an alarm when a business needs attention, also with the screen locked.
//
// The XTRIO Admin app (its code is in the private app repository) shows /admin and keeps a line open to
// POST /api/alarm-app/wait. An admin links the phone just by signing in inside the app (src/alarm-phone.js).
// The phone gets its own random key, which can only read alerts and mark them as being dealt with. It can't open
// the admin. Only the key's SHA-256 hash is stored. Removing the phone on the Monitor page stops it at once.
import crypto from 'node:crypto';
import { lazyCollection } from './collection.js';

const POLL_MS = 25e3; // how long a phone waits for news
const CHECK_MS = 5e3; // look again this often: the change may have happened in another server process
const ONLINE_MS = 70e3;
const SEEN_MS = 30e3; // write "last seen" back at most this often
const TEST_MS = 2 * 60e3; // a test alarm stops by itself after this
const MAX_PHONES = 25;

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** What makes a phone react. Not the text: that changes every minute while an order waits. */
const keyOf = (items) => sha256(items.map((i) => `${i.id}|${i.level}|${i.acked ? 1 : 0}`).join('\n')).slice(0, 16);

const TEST_ID = 'test';
const testAlert = (p) => ({
  id: TEST_ID, level: 'urgent', title: 'Test alarm', text: 'This is how XTRIO tells you a business needs you.',
  at: new Date(p.testAt).toISOString(), acked: false, business: { id: '', name: 'XTRIO test' }, call: null, link: '/admin#/monitor',
});

/** monitor: { openAlerts(), events, acknowledge(id, who) } from server/monitor.js */
export function mountAlarmPhones(app, { requireAdmin, log, monitor }) {
  const phones = lazyCollection('admin_alarm_phones');   // role 'monitor' = the XTRIO Monitor app (server/monitor-app.js), else XTRIO Admin

  async function phoneOf(req) {
    const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? phones.get(sha256(token)) : null;
  }
  // The app only unlinks itself on "unlinked", never on another error.
  const unlinked = (res) => res.status(401).json({ unlinked: true, error: 'Sign in again.' });

  async function alertsFor(phone) {
    const items = (await monitor.openAlerts()).map((a) => ({
      id: String(a.id), level: a.level === 'urgent' ? 'urgent' : 'normal', title: a.title, text: a.text, at: a.at,
      acked: Boolean(a.acked), business: a.business ? { id: a.business.id, name: a.business.name } : null,
      call: a.call?.phone ? { name: a.call.name, phone: a.call.phone } : null, shop: a.shop || '', link: phone.role === 'monitor' ? '/monitor' : a.link,
    }));
    if (phone.testAt && Date.now() >= phone.testAt && Date.now() - phone.testAt < TEST_MS) items.unshift({ ...testAlert(phone), ...(phone.role === 'monitor' ? { link: '/monitor' } : {}) });
    return items;
  }

  /* ---------- the app ---------- */
  app.post('/api/alarm-app/wait', async (req, res, next) => {
    try {
      let phone = await phoneOf(req);
      if (!phone) return unlinked(res);
      const b = req.body || {};
      if (Date.now() - (phone.lastSeen || 0) > SEEN_MS || phone.ready !== (b.ready !== false)) {
        const battery = Number.isInteger(b.battery) && b.battery >= 0 && b.battery <= 100 ? b.battery : null;
        // Read again just before writing, so a phone removed a moment ago isn't put back.
        phone = await phones.get(phone.id);
        if (!phone) return unlinked(res);
        phone = { ...phone, lastSeen: Date.now(), ready: b.ready !== false, battery, version: str(b.version, 20) };
        await phones.put(phone);
      }

      let gone = false;
      let wakeUp = () => {};
      const onChange = () => wakeUp();
      res.on('close', () => { gone = true; wakeUp(); });
      monitor.events.on('change', onChange);
      try {
        const end = Date.now() + POLL_MS;
        let items = await alertsFor(phone);
        while (!gone && keyOf(items) === b.key && Date.now() < end) {
          await new Promise((ok) => {
            const t = setTimeout(ok, Math.min(CHECK_MS, Math.max(1, end - Date.now())));
            wakeUp = () => { clearTimeout(t); ok(); };
          });
          if (gone) return;
          phone = await phones.get(phone.id);
          if (!phone) return unlinked(res);
          items = await alertsFor(phone);
        }
        if (!gone) res.set('Cache-Control', 'no-store').json({ key: keyOf(items), items });
      } finally { monitor.events.off('change', onChange); }
    } catch (e) { next(e); }
  });

  // "I'm dealing with it": stops the alarm on every phone.
  app.post('/api/alarm-app/ack', async (req, res, next) => {
    try {
      const phone = await phoneOf(req);
      if (!phone) return unlinked(res);
      const id = str(req.body?.id, 200);
      if (!id) return res.status(400).json({ error: 'Which alert?' });
      if (id === TEST_ID) await phones.put({ ...phone, testAt: 0 });
      else await monitor.acknowledge(id, phone.name);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  /* ---------- the admin ---------- */
  const view = (p) => ({
    id: p.id.slice(0, 12), name: p.name, role: p.role || 'admin', screen: Boolean(p.screen), linkedAt: p.createdAt, battery: p.battery ?? null, ready: p.ready !== false,
    online: Date.now() - (p.lastSeen || 0) < ONLINE_MS, lastSeen: p.lastSeen ? new Date(p.lastSeen).toISOString() : null,
  });
  const byPrefix = async (id) => (/^[a-f0-9]{12}$/.test(id) ? (await phones.list()).find((p) => p.id.startsWith(id)) : null);

  app.get('/api/admin/alarm-phones', requireAdmin, async (_req, res, next) => {
    try { res.json((await phones.list()).map(view)); } catch (e) { next(e); }
  });
  app.post('/api/admin/alarm-phones', requireAdmin, async (req, res, next) => {
    try {
      const device = str(req.body?.device, 64);
      if (!/^[\w-]{8,64}$/.test(device)) return res.status(400).json({ error: 'Update the XTRIO Admin app.' });
      const list = await phones.list();
      // Linking again replaces this phone's old entry.
      const others = list.filter((p) => p.device !== device);
      if (others.length >= MAX_PHONES) return res.status(409).json({ error: `${MAX_PHONES} phones are linked already. Remove one first.` });
      const token = crypto.randomBytes(32).toString('base64url');
      const phone = { id: sha256(token), device, name: str(req.body?.name, 60) || 'Android phone', createdAt: new Date().toISOString(), lastSeen: 0, ready: true, testAt: 0 };
      await phones.put(phone);
      await phones.removeWhere((p) => p.device === device && p.id !== phone.id);
      await log('alarm.linked', { ip: req.ip, detail: phone.name });
      res.status(201).json({ ok: true, token });
    } catch (e) { next(e); }
  });
  // Test alarm: starts after 10 seconds, so there is time to lock the phone.
  app.post('/api/admin/alarm-phones/:id/test', requireAdmin, async (req, res, next) => {
    try {
      const p = await byPrefix(req.params.id);
      if (!p) return res.status(404).json({ error: 'Phone not found.' });
      await phones.put({ ...p, testAt: Date.now() + 10e3 });
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
  app.delete('/api/admin/alarm-phones/:id', requireAdmin, async (req, res, next) => {
    try {
      const p = await byPrefix(req.params.id);
      if (!p) return res.status(404).json({ error: 'Phone not found.' });
      await phones.remove(p.id);
      await log('alarm.removed', { ip: req.ip, detail: p.name });
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
}
