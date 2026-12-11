// Offline use. Pages come from the network when there is one; the hashed asset
// files never change, so they come from the cache.
const CACHE = 'faritany-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.endsWith('/version.json') || url.pathname.includes('/katagodots/')) return; // the net is kept by its worker
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req);
      if (cached && url.pathname.includes('/assets/')) return cached;
      try {
        const res = await fetch(req);
        if (res.ok) await cache.put(req, res.clone());
        return res;
      } catch (error) {
        if (cached) return cached;
        throw error;
      }
    }),
  );
});
