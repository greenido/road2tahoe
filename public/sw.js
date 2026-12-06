/*
 * Road 2 Tahoe service worker: keeps the app itself (HTML, JS, CSS, icons)
 * available without signal. Live road data is NOT cached here; the app keeps
 * its own timestamped snapshot so stale conditions are always labeled as such.
 * Paths are relative to this file, so it works under any base path.
 */
const CACHE = 'r2t-shell-v1';
// Vite loads bundles with `crossorigin`, so live requests carry an Origin header
// the pre-cached copies were not stored with; ignore Vary when matching.
const MATCH = { ignoreVary: true };
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL);
      // Pre-cache the hashed bundles index.html points at.
      const html = await (await fetch('./index.html', { cache: 'no-store' })).text();
      const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map(
        (m) => m[1],
      );
      await cache.addAll(assets);
      // Chunks the bundles load on demand (the Map tab): best effort, so the
      // map also works offline. A miss here must not fail the install.
      const chunks = new Set();
      for (const asset of assets.filter((a) => a.endsWith('.js'))) {
        const res = await cache.match(asset, MATCH);
        const code = res ? await res.text() : '';
        for (const m of code.matchAll(/["'`]\.\/([\w.-]+\.(?:js|css))["'`]/g)) {
          chunks.add(`./assets/${m[1]}`);
        }
      }
      await Promise.all(
        [...chunks].filter((c) => !assets.includes(c)).map((c) => cache.add(c).catch(() => {})),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith('r2t-') && key !== CACHE).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Only the app's own files; Caltrans, NWS and map tiles go straight to the network.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Network first so a new deploy shows up right away; cached shell when offline.
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          // Never let an error page (e.g. a 404 mid-deploy) replace the offline shell.
          if (response.ok) {
            const cache = await caches.open(CACHE);
            await cache.put('./index.html', response.clone());
          }
          return response;
        } catch {
          return (await caches.match('./index.html', MATCH)) ?? Response.error();
        }
      })(),
    );
    return;
  }

  // Hashed assets never change: cache first. Everything else: cache, then refresh.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request, MATCH);
      if (cached && url.pathname.includes('/assets/')) return cached;
      const network = fetch(request)
        .then((response) => {
          if (response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => undefined);
      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      return (await network) ?? Response.error();
    })(),
  );
});
