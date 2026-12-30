// Garde la coquille de l'application pour qu'elle s'ouvre hors ligne. Jamais les données ni les médias.
const CACHE = 'sbdb-5';
const COQUILLE = ['/', '/manifest.webmanifest', '/icones/icone.svg', '/icones/icone-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(COQUILLE);
      // Les fichiers cités par la page portent une empreinte : on les garde aussi.
      const page = await (await cache.match('/')).text();
      await cache.addAll([...page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const nom of await caches.keys()) if (nom !== CACHE) await caches.delete(nom);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(
      (async () => {
        try {
          const r = await fetch(e.request);
          if (r.ok) (await caches.open(CACHE)).put('/', r.clone());
          return r;
        } catch {
          return (await caches.match('/')) ?? Response.error();
        }
      })(),
    );
  } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icones/')) {
    e.respondWith(
      (async () => {
        const garde = await caches.match(e.request);
        if (garde) return garde;
        const r = await fetch(e.request);
        if (r.ok) (await caches.open(CACHE)).put(e.request, r.clone());
        return r;
      })(),
    );
  }
});
