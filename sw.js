const CACHE = 'touchline-shell-v23';
const FILES = ['./', './index.html', './style.css', './world.js', './engine.js', './season-worker.js', './manager.js', './career-storage.js', './app.js', './youth-office.html', './youth-office.css', './youth-office.js', './youth-office-worker.js', './youth-office-actions.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('touchline-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).then(async response => {
    if (response.ok) await caches.open(CACHE).then(cache => cache.put(event.request, response.clone())).catch(() => {});
    return response;
  }).catch(() => caches.match(event.request)));
});
