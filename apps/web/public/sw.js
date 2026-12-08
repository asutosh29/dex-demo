// Minimal pass-through Service Worker.
// Required by Android Chrome to register the Web Share Target in the OS share
// sheet, without caching any HTML, JS bundles, or API responses.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {});
