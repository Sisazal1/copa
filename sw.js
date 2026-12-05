// Copia publicada: todo de caché primero para abrir al instante sin red; se actualiza en segundo plano.
const C = 'copa-pages-pulso-v11';
const SHELL = ['./', 'index.html', 'copa.html', 'copa.css', 'copa.js', 'bac.js', 'bac-worker.js', 'app.css', 'icon.svg', 'apple-touch-icon.png', 'copa.webmanifest', 'fonts/bricolage-grotesque-latin.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;   // la API del PC nunca pasa por caché
  e.respondWith(caches.open(C).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
