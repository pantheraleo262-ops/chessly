/* Chessley Offline-First Service Worker */
const CACHE_VERSION = "chessley-v5";
const PRECACHE_URLS = [
  "/",
  "/blunders",
  "/guide",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/icon.svg",
  "/pieces/wP.svg",
  "/pieces/wN.svg",
  "/pieces/wB.svg",
  "/pieces/wR.svg",
  "/pieces/wQ.svg",
  "/pieces/wK.svg",
  "/pieces/bP.svg",
  "/pieces/bN.svg",
  "/pieces/bB.svg",
  "/pieces/bR.svg",
  "/pieces/bQ.svg",
  "/pieces/bK.svg",
  "/stockfish/stockfish-19-lite-single.js",
  "/stockfish/stockfish-19-lite-single.wasm",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: "reload" })).catch(() => undefined),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Always bypass cache for live API endpoints (except let client handle offline cleanly)
  if (url.pathname.startsWith("/api/")) return;

  // Cache-first for heavy static assets (Stockfish WASM, SVG pieces, icons, Next static bundles)
  if (
    url.pathname.startsWith("/stockfish/") ||
    url.pathname.startsWith("/pieces/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/_next/static/")
  ) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res && res.status === 200) {
              const clone = res.clone();
              caches.open(CACHE_VERSION).then((c) => c.put(request, clone));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Network-first with offline cache fallback for navigations & shell
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res && res.status === 200 && request.mode === "navigate") {
          const clone = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(request, clone));
        }
        return res;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match("/"))),
  );
});
