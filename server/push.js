// Alerts on the admin's own phones and computers (Web Push). A device is added from Monitor → "Turn on alerts on this device".
import crypto from 'node:crypto';
import * as webpush from 'web-push';
import { lazyCollection } from './collection.js';

const subs = lazyCollection('push_devices');
const settings = lazyCollection('admin_settings');
const MAX_DEVICES = 10;
const idOf = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 24);

let keys = null;
async function vapid() {
  if (keys) return keys;
  let rec = await settings.get('vapid');
  if (!rec) { rec = { id: 'vapid', ...webpush.generateVAPIDKeys(), createdAt: new Date().toISOString() }; await settings.put(rec); }
  keys = rec;
  return keys;
}

// Only the real push services, so a made-up address can't make this server call somewhere else.
const PUSH_HOST = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export function goodSubscription(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && !u.port && PUSH_HOST.test(u.hostname) && s.endpoint.length < 1000
      && /^[\w-]{80,100}={0,2}$/.test(s.keys.p256dh) && /^[\w-]{20,30}={0,2}$/.test(s.keys.auth);
  } catch { return false; }
}

async function sendOne(d, msg) {
  const k = await vapid();
  try {
    await webpush.sendNotification({ endpoint: d.endpoint, keys: d.keys }, JSON.stringify(msg), {
      TTL: 600, urgency: 'high', timeout: 10000,
      vapidDetails: { subject: 'https://xtrio.co.uk', publicKey: k.publicKey, privateKey: k.privateKey },
    });
    return true;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) await subs.remove(d.id).catch(() => {}); // turned off on the device
    else console.error('Phone alert failed:', e.statusCode || '', e.message);
    return false;
  }
}
/** Send to every device. Returns how many got it. Never throws. */
export async function pushAll(msg) {
  try { return (await Promise.all((await subs.list()).map((d) => sendOne(d, msg)))).filter(Boolean).length; } catch (e) { console.error('Phone alerts failed:', e.message); return 0; }
}
export const pushInfo = async () => ({ publicKey: (await vapid()).publicKey, devices: (await subs.list()).map((d) => ({ id: d.id, name: d.name, createdAt: d.createdAt })) });

export function mountPushRoutes(app, { requireAdmin, log }) {
  app.post('/api/admin/push', requireAdmin, async (req, res, next) => {
    try {
      const s = req.body?.subscription;
      if (!goodSubscription(s)) return res.status(400).json({ error: 'This browser can\'t get alerts.' });
      const id = idOf(s.endpoint);
      if (!(await subs.get(id)) && (await subs.list()).length >= MAX_DEVICES) return res.status(400).json({ error: `Up to ${MAX_DEVICES} devices. Remove one first.` });
      await subs.put({ id, endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, name: req.session.device || 'Device', createdAt: new Date().toISOString() });
      await log('monitor.device', { ip: req.ip, detail: `Phone alerts on: ${req.session.device || 'device'}` });
      res.status(201).json({ ok: true, id });
    } catch (e) { next(e); }
  });
  app.post('/api/admin/push/test', requireAdmin, async (_req, res) => {
    const n = await pushAll({ tag: 'test', title: 'XTRIO test alert', body: 'Alerts are working on this device.', level: 'red' });
    return n ? res.json({ ok: true, sent: n }) : res.status(400).json({ error: 'No device got the alert. Turn alerts on again on your phone.' });
  });
  app.delete('/api/admin/push/:id', requireAdmin, async (req, res, next) => {
    try { res.json({ ok: await subs.remove(String(req.params.id)) }); } catch (e) { next(e); }
  });
}
