/*
 * Service Worker des ToDo-Planers (docs/OPERATIONS.md, „Service Worker und Manifest“).
 *
 * Vorlage: Das Vite-Plugin (sw/plugin.ts) setzt beim Bauen `BUILD_ID` und `PRECACHE_FILES` davor
 * und schreibt das Ergebnis als `dist/sw.js` (für ESLint als Globale in eslint.config.js).
 *
 * - install: alle Dateien des Builds vorab laden; der neue Worker wartet danach.
 * - activate: Caches anderer Build-Kennungen löschen, offene Seiten übernehmen.
 * - fetch: nur gleicher Ursprung und nur GET. Seitenaufrufe Netz zuerst (3 s), sonst die
 *   gespeicherte index.html; Dateien des Builds aus dem Cache. Alles andere (Apps Script, andere
 *   Ursprünge, andere Methoden) bleibt unberührt.
 * - message „skipWaiting“: kommt von der Leiste „Neue Version verfügbar“ → „Neu laden“.
 */

const CACHE_PREFIX = 'todo-planer-';
const CACHE_NAME = CACHE_PREFIX + BUILD_ID;
const INDEX = '/index.html';
const NAVIGATION_TIMEOUT_MS = 3000;
const precached = new Set(PRECACHE_FILES);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_FILES.map((url) => new Request(url, { cache: 'no-cache' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
    return;
  }
  if (url.search === '' && precached.has(url.pathname)) {
    event.respondWith(cacheFirst(request, url.pathname));
  }
});

/** Netz zuerst mit Zeitlimit; ohne Antwort die gespeicherte index.html dieses Builds. */
async function networkFirstPage(request) {
  try {
    return await withTimeout(fetch(request), NAVIGATION_TIMEOUT_MS);
  } catch {
    const cached = await caches.match(INDEX, { cacheName: CACHE_NAME });
    return cached ?? Response.error();
  }
}

async function cacheFirst(request, pathname) {
  const cached = await caches.match(pathname, { cacheName: CACHE_NAME });
  return cached ?? fetch(request);
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
