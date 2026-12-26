/// <reference lib="webworker" />
import { isShellNavigation, isUncachedApi, NAV_TIMEOUT_MS } from "./sw-policy";

const worker = globalThis as unknown as ServiceWorkerGlobalScope;

function browserCaches(): CacheStorage {
  return (globalThis as unknown as { caches: CacheStorage }).caches;
}

/** Replaced at build time in dist/sw.js (see vite precache plugin). */
const CACHE_REVISION = "__CALIFIT_CACHE_REVISION__";
const CACHE = `califit-shell-${CACHE_REVISION}`;
const CACHE_PREFIX = "califit-shell-";

worker.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const res = await fetch("/precache.json", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(`precache_http_${res.status}`);
      }
      const urls = (await res.json()) as string[];
      const cache = await browserCaches().open(CACHE);
      await cache.addAll(urls.filter((u) => !u.startsWith("/v1/") && u !== "/sw.js"));
      await worker.skipWaiting();
    })(),
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await browserCaches().keys();
      const hadPriorShellCache = keys.some((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE);
      await Promise.all(
        keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => browserCaches().delete(k)),
      );
      await worker.clients.claim();
      if (hadPriorShellCache) {
        const clients = await worker.clients.matchAll({ type: "window" });
        for (const client of clients) {
          client.postMessage({ type: "califit:update", revision: CACHE_REVISION });
        }
      }
    })(),
  );
});

worker.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== worker.location.origin) {
    return;
  }
  if (isUncachedApi(url.pathname)) {
    return;
  }
  if (event.request.method !== "GET") {
    return;
  }
  if (isShellNavigation(event.request.mode, url.pathname)) {
    event.respondWith(networkFirst(event.request, url));
    return;
  }
  event.respondWith(cacheFirst(event.request));
});

async function fetchWithTimeout(request: Request, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function canonicalNavKey(request: Request, url: URL): Request {
  if (url.search.length > 0 && typeof Request === "function") {
    try {
      return new Request(`${url.origin}${url.pathname}`);
    } catch {
      return request;
    }
  }
  return request;
}

async function fallbackShell(request: Request, url: URL): Promise<Response | undefined> {
  const key = canonicalNavKey(request, url);
  const direct = await browserCaches().match(key);
  if (direct) {
    return direct;
  }
  const indexKey =
    typeof Request === "function"
      ? (() => {
          try {
            return new Request(`${url.origin}/index.html`);
          } catch {
            return ({ url: `${url.origin}/index.html` } as unknown as Request);
          }
        })()
      : ({ url: `${url.origin}/index.html` } as unknown as Request);
  return browserCaches().match(indexKey);
}

async function networkFirst(request: Request, url: URL): Promise<Response> {
  const cache = await browserCaches().open(CACHE);
  const cacheKey = canonicalNavKey(request, url);
  try {
    const fresh = await fetchWithTimeout(request.clone(), NAV_TIMEOUT_MS);
    if (fresh.ok) {
      await cache.put(cacheKey, fresh.clone());
      return fresh;
    }
    if (fresh.status >= 500) {
      const cached = await fallbackShell(request, url);
      if (cached) {
        return cached;
      }
    }
    return fresh;
  } catch {
    const cached = await fallbackShell(request, url);
    if (cached) {
      return cached;
    }
    return offlineResponse();
  }
}

async function cacheFirst(request: Request): Promise<Response> {
  const cached = await browserCaches().match(request);
  if (cached) {
    return cached;
  }
  try {
    const fresh = await fetch(request);
    if (fresh.ok && fresh.type === "basic") {
      const cache = await browserCaches().open(CACHE);
      await cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    return offlineResponse();
  }
}

function offlineResponse(): Response {
  return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
}

export { CACHE_REVISION };
