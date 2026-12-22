const CACHE_NAME = "lc-helper-v2.18";
const APP_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png"
];

const OFFLINE_FALLBACK_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>LC Helper</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: #0f172a; color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, sans-serif; padding: 24px; text-align: center; }
  .box { max-width: 320px; background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 24px 20px; }
  h1 { margin: 0 0 8px; font-size: 19px; }
  p { margin: 0 0 18px; font-size: 14px; color: #94a3b8; line-height: 1.5; }
  button { width: 100%; border: none; border-radius: 10px; background: #0284c7; color: #fff;
    font-size: 16px; font-weight: 700; padding: 12px 16px; cursor: pointer; }
</style>
</head>
<body>
  <div class="box">
    <h1>LC Helper</h1>
    <p>Connection was interrupted while loading. Tap below to reload.</p>
    <button onclick="location.reload()">↻ Reload App</button>
  </div>
</body>
</html>`;

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(request, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

function isValidAppResponse(request, response) {
  if (!response || response.status !== 200 || response.type !== "basic") return false;
  if (request.mode === "navigate") {
    const ct = response.headers.get("content-type") || "";
    if (!ct.includes("text/html")) return false;
  }
  return true;
}

// Instant Cache-First + Background Update (Stale-While-Revalidate):
// Opens in <50ms even in elevators, underground parking, or weak 5G — never hangs or shows
// network error pages — while silently refreshing the cache whenever online.
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const isNav = event.request.mode === "navigate";

  event.respondWith(
    caches.open(CACHE_NAME).then(async cache => {
      const cached = await cache.match(event.request) || (isNav ? await cache.match("./index.html") : null);

      const networkUpdate = fetchWithTimeout(event.request, 4500)
        .then(response => {
          if (isValidAppResponse(event.request, response)) {
            cache.put(isNav ? "./index.html" : event.request, response.clone());
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        // Serve immediately from cache and update in background
        event.waitUntil(networkUpdate);
        return cached;
      }

      // Not cached yet -> wait for network, else return clean Reload fallback
      const netRes = await networkUpdate;
      if (netRes && isValidAppResponse(event.request, netRes)) {
        return netRes;
      }
      if (isNav) {
        return new Response(OFFLINE_FALLBACK_HTML, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" }
        });
      }
      return netRes || Response.error();
    })
  );
});
