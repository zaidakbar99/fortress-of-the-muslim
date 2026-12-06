// Offline support for the web version. Online: always fetch the newest files (so updates show up
// straight away) and keep a copy. Offline: use the saved copy.
const CACHE = 'fortress-v1';
const FILES = ['./', 'index.html', 'app.js', 'styles.css', 'adhkar.json', 'manifest.json', 'icon.png', 'icon-192.png',
  'fonts/indopak.woff2', 'fonts/inter-400.woff2', 'fonts/inter-600.woff2', 'fonts/inter-700.woff2', 'fonts/inter-800.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
