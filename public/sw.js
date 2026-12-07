// Lightweight Service Worker for Mevo'ot Yam Aquarium Management PWA (GitHub Pages).
// Enables full mobile home-screen installability without caching or intercepting Firebase traffic.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(fetch(request));
});
