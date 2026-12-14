const CACHE = 'subway-app-20261214a';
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
            copy.blob().then(function (blob) {
              if (!blob || !blob.size) return;
              const headers = new Headers(copy.headers);
              headers.delete('content-encoding');
              headers.delete('content-length');
              headers.delete('transfer-encoding');
              cache.put(PAGE, new Response(blob, {
                status: copy.status,
                statusText: copy.statusText,
                headers: headers
              }));
            });
          });
        }
        return res;
      });
    }).catch(function () {
      return caches.match(PAGE);
    })
  );
});