// Service worker: caché offline (stale-while-revalidate) para que la app funcione sin conexión.
const CACHE = 'trc-v80';
const CORE = ['./', 'index.html', 'engine.js', 'ai.js', 'app.js', 'ux.js', 'worker.js', 'data.json', 'weights.json', 'rules.json', 'map.jpg', 'counters.png', 'vassal.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => { })))).then(() => self.skipWaiting())); e.waitUntil(caches.open(CACHE).then(async c => { for (const u of ['docs/pdf.min.js', 'docs/pdf.worker.min.js', 'docs/modulo.pdf', 'docs/ayudas.pdf', 'docs/reglamento.pdf']) await c.add(u).catch(() => { }); try { const l = await (await fetch('vassal.json')).json(); for (const x of l) await c.add('vassal/' + x[1]).catch(() => { }); } catch (_) { } })); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(res => { if (res && res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
