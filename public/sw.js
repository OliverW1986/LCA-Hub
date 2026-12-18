const CACHE = "chapter-shell-v1";
const publicAssets = ["/offline.html", "/brand/icon-192.png", "/brand/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(publicAssets)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((key) => key.startsWith("chapter-shell-") && key !== CACHE).map((key) => caches.delete(key)))
  ).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match("/offline.html")));
  } else if (publicAssets.includes(url.pathname)) {
    event.respondWith(caches.match(event.request).then((cached) => cached ?? fetch(event.request)));
  }
});
self.addEventListener("push", (event) => {
  let shiftReminder = false;
  try { shiftReminder = event.data?.json()?.shiftReminder === true; } catch {}
  event.waitUntil(self.registration.showNotification("Lambda Chi Alpha", {
    body: shiftReminder ? "You have a shift today. Open your inbox for details." : "You have a new chapter update.",
    icon: "/brand/icon-192.png", tag: shiftReminder ? "shift-reminder" : "chapter-update",
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/notifications"));
});
