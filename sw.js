// Service Worker para Cache e Funcionamento Offline do Cartão Digital Diacov
const CACHE_NAME = 'diacov-card-v8';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './manifest.json',
  './assets/favicon.svg',
  './assets/retro_room_60s.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first para garantir atualizações imediatas no GitHub Pages, com fallback offline
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const isCoreAsset = ASSETS.some((asset) => {
            const resolved = new URL(asset, self.location.href).pathname;
            return resolved === url.pathname;
          });
          if (isCoreAsset) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
        }
        return networkResponse;
      })
      .catch(() => caches.match(event.request))
  );
});
