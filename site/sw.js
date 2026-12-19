/* Offline support.
 * - The app shell is precached on install; each deploy gets a new cache
 *   name (the build replaces __BUILD__ with the commit SHA), and old caches
 *   are deleted on activate.
 * - data/guide.json is fetched network-first, falling back to the cached copy.
 */
var VERSION = "__BUILD__";
var CACHE = "consult-guide-" + VERSION;
var SHELL = [
  "/",
  "/styles.css",
  "/app.js",
  "/config.js",
  "/tel.js",
  "/words.js",
  "/medwords.js",
  "/learned.js",
  "/isbar.js",
  "/manifest.webmanifest",
  "/fonts/inter-latin-wght.woff2",
  "/icons/crest.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/apple-touch-icon.png",
  "/icons/favicon-32.png",
  "/data/guide.json",
];

function fetchTimed(req, ms, extra) {
  if (typeof AbortController === "undefined") return fetch(req, extra);
  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, ms);
  var opts = extra ? Object.assign({}, extra, { signal: ctrl.signal }) : { signal: ctrl.signal };
  return fetch(req, opts).finally(function () { clearTimeout(timer); });
}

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
      fetchTimed(req, 2500, { cache: "no-cache" }).then(function (res) {
        if (res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put("/data/guide.json", copy); });
          return res;
        }
        return caches.match("/data/guide.json", { ignoreSearch: true }).then(function (hit) { return hit || res; });
      }).catch(function () {
        return caches.match("/data/guide.json", { ignoreSearch: true });
      })
    );
    return;
  }

  // App shell: cache first, then network (with a short timeout for navigations on weak
  // hospital Wi-Fi so cached offline mode kicks in fast instead of hanging).
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      var net = req.mode === "navigate" ? fetchTimed(req, 3000) : fetch(req);
      return net.catch(function () {
        if (req.mode === "navigate") return caches.match("/");
      });
    })
  );
});
