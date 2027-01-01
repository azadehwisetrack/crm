// Service worker, two jobs:
//  1) EVERY file of this site is re-checked with the server on each load (a cheap conditional request, normally "not modified"),
//     so after you upload new files the browser can no longer keep running the old ones from its cache.
//  2) show reminder notifications and focus the app when one is clicked.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                 // Supabase etc. are untouched
  e.respondWith(fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' })
    .then((res) => (res.redirected && req.mode === 'navigate' ? Response.redirect(res.url, 302) : res)));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || '#/tasks';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if ('focus' in c) { c.postMessage({ type: 'open', url }); return c.focus(); }
    return self.clients.openWindow('./' + url);
  }));
});
