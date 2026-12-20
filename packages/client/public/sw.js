/* Service Worker for 中国国标麻将 · WebGL 3D 联机版 (PWA) */
const CACHE_PREFIX = 'mcr-mahjong-pwa-';
const CACHE_NAME = `${CACHE_PREFIX}__PWA_BUILD_ID__`;
const APP_SHELL_URLS = [
  '/',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL_URLS.map((url) =>
            cache.add(new Request(url, { credentials: 'same-origin', cache: 'reload' })).catch(() => {})
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function shouldBypass(url, request) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  const p = url.pathname;
  // Never intercept Socket.IO, API calls, or invite-gate activation links
  if (p.startsWith('/socket.io') || p.startsWith('/api') || p.startsWith('/join/')) {
    return true;
  }
  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (shouldBypass(url, request)) return;

  // 1. Navigation (index.html), manifest & icons: Network-First
  //    Always gets the newest version when online; seamlessly falls back to cache when offline.
  if (
    request.mode === 'navigate' ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname.startsWith('/icons/')
  ) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const clone = response.clone();
            const cacheKey = request.mode === 'navigate' ? '/' : request;
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, clone)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cacheKey = request.mode === 'navigate' ? '/' : request;
          const cached = await caches.match(cacheKey);
          return cached || Response.error();
        })
    );
    return;
  }

  // 2. Vite content-hashed bundles (/assets/*): Cache-First (filename hash changes on every build)
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return response;
        });
      })
    );
  }
});
