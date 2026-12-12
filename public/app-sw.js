// Admin app service worker (scope /app). Keeps the app quick and usable with a weak signal:
//  - build assets (/_next/static, hashed and immutable) are served cache first, so repeat visits paint instantly;
//  - icons and fonts are cached as they load;
//  - page navigations always go to the network (they carry private data and must be fresh); when the phone is
//    offline, the cached offline page explains that saved check-ins and feedback will sync.
// No signed-in HTML or API data is ever written to the cache.
const VERSION = 'pos-app-v1';
const STATIC = `${VERSION}-static`;
const OFFLINE_URL = '/app-offline.html';
const MAX_STATIC = 400;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll([OFFLINE_URL, '/icons/app-192.png'])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pos-app-') && !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_STATIC; i++) await cache.delete(keys[i]);
}

function cacheFirst(req) {
  return caches.open(STATIC).then((cache) =>
    cache.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            cache.put(req, res.clone()).then(() => trim(cache));
          }
          return res;
        }),
    ),
  );
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/brand/')) {
    e.respondWith(cacheFirst(req));
    return;
  }
  if (req.mode === 'navigate' && url.pathname.startsWith('/app')) {
    e.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL).then((r) => r || Response.error())));
  }
});
