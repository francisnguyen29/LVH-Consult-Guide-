/* Offline support.
 * - The app shell is precached on install; each deploy gets a new cache
 *   name (the build replaces __BUILD__ with the commit SHA), and old caches
 *   are deleted on activate.
 * - data/guide.json is fetched network-first, falling back to the cached copy.
 */
var VERSION = "__BUILD__";
var CACHE = "consult-guide-" + VERSION;
var SHELL = [
  "./",
  "styles.css",
  "app.js",
  "config.js",
  "tel.js",
  "manifest.webmanifest",
  "fonts/inter-latin-wght.woff2",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "apple-touch-icon.png",
  "icons/favicon-32.png",
  "data/guide.json",
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: "reload" }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) {
      return k.indexOf("consult-guide-") === 0 && k !== CACHE;
    }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.endsWith("/data/guide.json")) {
    e.respondWith(
      fetch(req, { cache: "no-cache" }).then(function (res) {
        if (res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put("data/guide.json", copy); });
        }
        return res;
      }).catch(function () {
        return caches.match("data/guide.json", { ignoreSearch: true });
      })
    );
    return;
  }

  // App shell: cache first, then network; navigations fall back to the cached home page,
  // which also shows /<id> specialty addresses offline.
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      return hit || fetch(req).catch(function () {
        if (req.mode === "navigate") return caches.match("./");
      });
    })
  );
});
