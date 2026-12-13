const CACHE = 'subway-app-20261213o';
const PAGE = './index.html';

self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if ((key.indexOf('subway-app-') === 0 || key.indexOf('subway-assets-') === 0) && key !== CACHE) return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.mode !== 'navigate') return;
  if (req.url.indexOf(self.registration.scope) !== 0) return;
  event.respondWith(
    caches.match(PAGE).then(function (cached) {
      if (cached) return cached;
      return fetch(req).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(function (cache) {
            cache.put(PAGE, copy);
          });
        }
        return res;
      });
    }).catch(function () {
      return caches.match(PAGE);
    })
  );
});