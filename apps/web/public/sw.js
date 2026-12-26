// Works when no page is open: shows what awaits, and leads there. It keeps no page and no data.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  const { title, text, path, subject } = e.data.json();
  e.waitUntil(
    self.registration.showNotification(title, {
      body: text,
      // The later one on a subject takes the place of the former, and still tells.
      tag: subject,
      renotify: true,
      icon: '/icons/192.png',
      badge: '/icons/badge-96.png',
      data: { path },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { path } = e.notification.data;
  const lead = async () => {
    const open = await self.clients.matchAll({ type: 'window' });
    const page = open.find((c) => c.visibilityState === 'visible') || open[0];
    if (!page) return self.clients.openWindow(path);
    page.postMessage({ go: path });
    return page.focus();
  };
  e.waitUntil(lead());
});

// The browser changed the address of this device: said at once, or nothing would arrive any more.
self.addEventListener('pushsubscriptionchange', (e) => {
  const again = async () => {
    const { key } = await (await fetch('/v1/me/devices')).json();
    const subscription =
      e.newSubscription ||
      (await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      }));
    await fetch('/v1/me/devices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ subscription }),
    });
  };
  e.waitUntil(again());
});
