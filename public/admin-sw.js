// XTRIO admin on a phone: shows monitor alerts, also with the screen locked. Nothing is stored for offline use.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch { /* show the plain message below */ }
  const red = m.level === 'red';
  e.waitUntil(self.registration.showNotification(`${red ? '🔴 ' : m.level === 'amber' ? '🟠 ' : m.level === 'green' ? '✅ ' : ''}${m.title || 'XTRIO alert'}`, {
    body: m.body || '', tag: m.tag || 'xtrio', renotify: true, requireInteraction: red,
    icon: '/brand/xtrio-app-icon-512.png?v=3', badge: '/favicon-32.png?v=3', ...(red ? { vibrate: [600, 200, 600, 200, 600, 200, 900] } : {}),
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => new URL(c.url).pathname.startsWith('/admin'));
    if (open) { await open.focus(); open.postMessage('monitor'); } else await self.clients.openWindow('/admin#/monitor');
  })());
});
