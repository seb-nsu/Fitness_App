// FITCORE Player service worker. Generated at build time from player/sw.template.js.
// Cache-first for everything the player needs, so it starts in airplane mode.
const VERSION = "__VERSION__";
const ASSETS = __ASSETS__;
const CACHE = `fitcore-player-${VERSION}`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((a) => new Request(a, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("fitcore-player-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Only answer for files inside the player's scope (other Pages projects share the origin).
  if (!request.url.startsWith(self.registration.scope)) return;

  if (request.mode === "navigate") {
    // The package is in the #-part, which never reaches the service worker or the server.
    event.respondWith(
      caches.open(CACHE).then(async (cache) => (await cache.match("./index.html")) ?? fetch(request)),
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then(async (cache) => (await cache.match(request, { ignoreSearch: true })) ?? fetch(request)),
  );
});
