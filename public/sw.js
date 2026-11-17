const CACHE = 'pharmacyti-shell-v1';
const SHELL = ['/', '/manifest.webmanifest', '/manus-routes.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || event.request.url.includes('firestore.googleapis.com')) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});
