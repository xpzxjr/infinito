/**
 * Infinito service worker — turns the feed into an installable, offline-capable app.
 *
 * Strategy
 *   - App shell (this page + manifest + icons): pre-cached on install.
 *   - Navigations: network-first, falling back to the cached shell (works offline).
 *   - Everything else same-origin: stale-while-revalidate.
 *   - /api/* and cross-origin requests are never intercepted.
 *
 * Bump SHELL_VERSION whenever public/ assets change so clients pick up the update.
 * (scripts/build-demo.mjs rewrites it automatically from package.json.)
 */

const SHELL_VERSION = 'infinito-shell-0.2.0';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];
// Present in the multi-file app (public/), optional in the single-file demo (docs/demo.html).
const OPTIONAL = [
  './style.css',
  './app.js',
  './engine.mjs',
  './muse.mjs',
  './analytics.mjs',
  './demo.html',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_VERSION);
      await Promise.all(
        SHELL.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})),
      );
      await Promise.all(OPTIONAL.map((u) => cache.add(new Request(u)).catch(() => {})));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith('infinito-shell-') && k !== SHELL_VERSION).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;

  if (req.mode === 'navigate') {
    // Network-first, offline falls back to the cached shell.
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) {
            const cache = await caches.open(SHELL_VERSION);
            cache.put(req, fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          const cache = await caches.open(SHELL_VERSION);
          return (
            (await cache.match(req, { ignoreSearch: true })) ||
            (await cache.match('./index.html')) ||
            (await cache.match('./')) ||
            new Response('Offline — open Infinito once while online to cache it.', {
              status: 503,
              headers: { 'content-type': 'text/plain; charset=utf-8' },
            })
          );
        }
      })(),
    );
    return;
  }

  // Stale-while-revalidate for static assets.
  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_VERSION);
      const hit = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
          return res;
        })
        .catch(() => null);
      if (hit) return hit;
      const fresh = await network;
      return fresh || new Response('', { status: 504 });
    })(),
  );
});