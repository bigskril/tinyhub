// Phone app only: the newest files when online, the last ones seen when there is no signal. Your data is never in here.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const box = await caches.open('tinyhub');
    try {
      const r = await fetch(e.request.url, { cache: 'no-cache' }); // ask the site each time, or an update can take 10 minutes to show
      if (r.ok) e.waitUntil(box.put(e.request, r.clone()));
      return r;
    } catch (err) {
      const old = await box.match(e.request, { ignoreSearch: true });
      if (old) return old;
      throw err;
    }
  })());
});
