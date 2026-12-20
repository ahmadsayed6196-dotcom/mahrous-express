const CACHE_NAME = 'barq-courier-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  // the first visit loads the JS/CSS before this worker controls the page, so cache the ones index.html names now
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        const html = await (await fetch('/')).text();
        const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
        await cache.addAll(['/', '/manifest.json', '/icon.svg', ...assets]);
      })
      .catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.url.includes('/api/') || new URL(req.url).origin !== self.location.origin) return;
  // network first; keep a copy so the app (its JS, CSS and pages) still opens with no internet
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req.mode === 'navigate' ? '/' : req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req.mode === 'navigate' ? '/' : req))
  );
});

self.addEventListener('push', (event) => {
  const d = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(d.title || 'A&A للشحن', {
      body: d.body || '',
      icon: '/icon-512.png',
      badge: '/icon-512.png',
      dir: 'rtl',
      lang: 'ar',
      data: { url: d.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(url));
      return open ? open.focus() : self.clients.openWindow(url);
    })
  );
});
