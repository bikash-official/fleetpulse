// FleetPulse Production Service Worker (v2)
// Strategies:
// - Assets (JS/CSS/Images/Fonts): Cache First + stale-while-revalidate
// - Map Tiles (Esri / MapLibre / OSM): Cache First, 30-day max-age, 500-entry LRU trim
// - API (/api/*): Network First, falling back to cache
// - Pages (navigations): Stale-While-Revalidate, falling back to /offline
// - Background Sync ('sync-fleetpulse'): Flushes IndexedDB offline mutation queue
// - Web Push + deep-link notificationclick

const SW_VERSION = "fleetpulse-pwa-v6";
const STATIC_CACHE = `${SW_VERSION}-static`;
const PAGES_CACHE = `${SW_VERSION}-pages`;
const API_CACHE = `${SW_VERSION}-api`;
const TILES_CACHE = "fleetpulse-map-tiles-v1";
const MAX_TILE_ENTRIES = 500;
const TILE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const PRECACHE_URLS = [
  "/offline",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== PAGES_CACHE && k !== API_CACHE && k !== TILES_CACHE)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
  if (event.data && event.data.type === "CLEAR_API_CACHE") {
    event.waitUntil(caches.delete(API_CACHE));
  }
});

function isMapTileUrl(url) {
  return (
    url.hostname.includes("arcgisonline.com") ||
    url.hostname.includes("tile.openstreetmap.org") ||
    url.pathname.includes("/MapServer/tile/")
  );
}

async function trimTileCache() {
  const cache = await caches.open(TILES_CACHE);
  const keys = await cache.keys();
  if (keys.length <= MAX_TILE_ENTRIES) return;
  const excess = keys.length - MAX_TILE_ENTRIES;
  for (let i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}

async function cacheFirstTile(request) {
  const cache = await caches.open(TILES_CACHE);
  const cached = await cache.match(request);
  if (cached) {
    const dateHdr = cached.headers.get("sw-cached-at");
    if (!dateHdr || Date.now() - Number(dateHdr) < TILE_MAX_AGE_MS) {
      return cached;
    }
  }
  try {
    const network = await fetch(request);
    if (network.ok || network.type === "opaque") {
      const clone = network.clone();
      const headers = new Headers(clone.headers);
      headers.set("sw-cached-at", String(Date.now()));
      const body = await clone.blob();
      await cache.put(request, new Response(body, { status: clone.status, statusText: clone.statusText, headers }));
      void trimTileCache();
    }
    return network;
  } catch {
    if (cached) return cached;
    return new Response("", { status: 504, statusText: "Offline tile unavailable" });
  }
}

async function cacheFirstAsset(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  const networkPromise = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => cached);
  return cached || networkPromise;
}

function isNeverCachedApi(pathname) {
  return (
    pathname.startsWith("/api/admin") ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/billing") ||
    pathname.startsWith("/api/accounting") ||
    pathname.startsWith("/api/developer") ||
    pathname.startsWith("/api/drivers") ||
    pathname.startsWith("/api/fuel-cards") ||
    pathname.startsWith("/api/integrations") ||
    pathname.startsWith("/api/settings") ||
    pathname.startsWith("/api/protocols") ||
    pathname.startsWith("/api/device-models") ||
    pathname.startsWith("/api/device-compatibility") ||
    pathname.startsWith("/api/gateway") ||
    pathname.startsWith("/api/simulator") ||
    pathname.startsWith("/api/troubleshooting")
  );
}

async function networkFirstApi(request, pathname) {
  if (isNeverCachedApi(pathname)) {
    try {
      return await fetch(request);
    } catch {
      return new Response(
        JSON.stringify({
          offline: true,
          error: "BACKEND_UNREACHABLE",
          message: "Backend API unreachable. Verify the backend server and NEXT_PUBLIC_API_URL configuration, then retry.",
        }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    }
  }
  const cache = await caches.open(API_CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(
      JSON.stringify({
        offline: true,
        error: "BACKEND_UNREACHABLE",
        message: "Backend API unreachable. Verify the backend server and NEXT_PUBLIC_API_URL configuration, then retry.",
      }),
      {
        status: 503,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGES_CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return (await caches.match("/offline")) || new Response("Offline", { status: 503 });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  if (isMapTileUrl(url)) {
    event.respondWith(cacheFirstTile(request));
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirstApi(request, url.pathname));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }
  if (
    url.origin === self.location.origin &&
    /\.(js|mjs|css|png|jpg|jpeg|svg|webp|woff2?|ico)$/i.test(url.pathname)
  ) {
    event.respondWith(cacheFirstAsset(request));
  }
});

// Background Sync: flush IndexedDB offline mutation queue
function openOfflineDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("fleetpulse_offline_db", 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("mutations")) {
        db.createObjectStore("mutations", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function flushQueuedMutations() {
  try {
    const db = await openOfflineDb();
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction("mutations", "readonly");
      const req = tx.objectStore("mutations").getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    for (const item of items) {
      const res = await fetch(item.url, {
        method: item.method || "POST",
        headers: item.headers || { "Content-Type": "application/json" },
        body: item.body ? JSON.stringify(item.body) : undefined,
      });
      if (res.ok) {
        await new Promise((resolve) => {
          const tx = db.transaction("mutations", "readwrite");
          tx.objectStore("mutations").delete(item.id);
          tx.oncomplete = resolve;
        });
      }
    }
    const clients = await self.clients.matchAll();
    for (const client of clients) {
      client.postMessage({ type: "SYNC_COMPLETE" });
    }
  } catch {
    // Retry on next sync wake
  }
}

self.addEventListener("sync", (event) => {
  if (event.tag === "sync-fleetpulse") {
    event.waitUntil(flushQueuedMutations());
  }
});

// Web Push Notification handler
self.addEventListener("push", (event) => {
  let payload = { title: "FleetPulse Alert", body: "New high-priority fleet event.", url: "/alerts", tag: "fleetpulse-alert" };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    if (event.data) payload.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-maskable-192.png",
      tag: payload.tag || "fleetpulse-alert",
      data: { url: payload.url || "/alerts" },
      vibrate: [200, 100, 200],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/alerts";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) {
          client.navigate(targetUrl).catch(() => undefined);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
