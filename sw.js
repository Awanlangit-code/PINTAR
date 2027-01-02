/* Naikkan angka versi setiap kali mengubah file aplikasi */
const CACHE = 'pintar-v9';
const FILES = ['./', './index.html', './monitor.html', './monitor.css', './monitor-config.js', './monitor-core.js', './monitor-dashboard.js', './monitor-manager.js', './monitor-artisan.js', './manifest.json', './icon-192.png', './icon-512.png', './icon-maskable.png', './apple-touch-icon.png', './ocr/tesseract.min.js', './ocr/worker.min.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => (k.startsWith('kaspengrajin-') || k.startsWith('pintar-')) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
/* Ambil dari internet dulu supaya update langsung masuk; kalau offline pakai cache */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
