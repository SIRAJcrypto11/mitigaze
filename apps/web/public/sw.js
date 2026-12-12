/* MitiGaze service worker: app shell precache, network-first API, offline fallback, Web Push. */
const VERSION = "mg-v33";
const SHELL = ["/", "/alerts/", "/lapor/", "/saya/", "/updates/", "/sistem-hidup/", "/offline.html", "/manifest.webmanifest", "/icons/icon-192.png"];

self.addEventListener("install", (e) => {
  // cache each entry on its own: one missing file must never empty the whole precache
  e.waitUntil(caches.open(VERSION + "-shell").then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: "reload" })))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (/^\/api\/v[1-4]\//.test(url.pathname) || url.pathname.startsWith("/health")) {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION + "-api").then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req).then((r) => r || new Response(JSON.stringify({ detail: "offline", delayed: true }), { status: 503, headers: { "Content-Type": "application/json" } }))));
    return;
  }
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION + "-shell").then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req).then((r) => r || caches.match("/offline.html"))));
    return;
  }
  if (url.origin === location.origin || url.hostname.endsWith("openfreemap.org")) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION + "-static").then((c) => c.put(req, copy)); } return res; })));
  }
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: "MitiGaze", body: e.data && e.data.text() }; }
  const level = d.level || "waspada";
  e.waitUntil(self.registration.showNotification(d.title || "MitiGaze", {
    body: d.body || "", tag: d.alert_id || "mitigaze", renotify: level === "bahaya", requireInteraction: level === "bahaya",
    icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: d.url || "/alerts" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || "/alerts";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ("focus" in c) { c.navigate(target); return c.focus(); } }
    return self.clients.openWindow(target);
  }));
});
