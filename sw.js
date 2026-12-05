// Red primero (máx. 3 s) para que las versiones nuevas entren al abrir; sin red, la última copia guardada.
const C = 'pulso-bb1b0480e7';
const SHELL = ['./', 'index.html', 'app.js', 'app.css', 'manifest.webmanifest', 'copa.html', 'copa.css', 'copa.js', 'bac.js', 'bac-worker.js', 'cifrado.js', 'impacto.js', 'registro.js', 'resumen.html', 'resumen.js', 'icon.svg', 'apple-touch-icon.png', 'copa.webmanifest', 'fonts/bricolage-grotesque-latin.woff2', 'datos.enc'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const red = fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); } return r; });
  const guardado = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(Promise.race([red, new Promise((ok) => setTimeout(ok, 3000))])
    .then((r) => r || guardado().then((g) => g || red))
    .catch(() => guardado()));
});
