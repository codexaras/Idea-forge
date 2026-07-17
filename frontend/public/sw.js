// JeevanSetu PWA service worker — installability only.
// Intentionally NO caching: the dev server must always serve fresh code.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => { /* passthrough — no respondWith */ });
