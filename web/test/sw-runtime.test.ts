/* eslint-disable @typescript-eslint/require-await */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readShellRevision, registerServiceWorker, requestServiceWorkerUpdate } from "../src/sw-register";

type Handler = (event: {
  request: Request;
  waitUntil: (pending: Promise<unknown>) => void;
  respondWith: (pending: Promise<unknown>) => void;
}) => void;

const listeners: Record<string, Handler[]> = { install: [], activate: [], fetch: [] };
const posted: { type?: string; revision?: string }[] = [];
const stored = new Map<string, Response>();

function requestOf(url: string, mode = "navigate"): Request {
  return {
    url,
    mode,
    method: "GET",
    clone() {
      return requestOf(url, mode);
    },
  } as unknown as Request;
}

async function fire(type: "fetch" | "activate" | "install", request?: Request): Promise<Response | undefined> {
  let pending: Promise<unknown> = Promise.resolve();
  let response: Promise<Response> | undefined;
  listeners[type][0]?.({
    request: request ?? requestOf("http://localhost/"),
    waitUntil(next) {
      pending = next;
    },
    respondWith(next) {
      response = next as Promise<Response>;
      pending = next;
    },
  });
  await pending;
  return response;
}

beforeEach(() => {
  listeners.install = [];
  listeners.activate = [];
  listeners.fetch = [];
  posted.length = 0;
  stored.clear();
  const cache = {
    async put(request: Request, response: Response) {
      stored.set(request.url, response);
    },
    async addAll() {
      return undefined;
    },
    async match(request: Request) {
      return stored.get(request.url);
    },
  };
  Object.assign(globalThis, {
    addEventListener(type: string, handler: Handler) {
      listeners[type]?.push(handler);
    },
    skipWaiting: async () => undefined,
    clients: {
      claim: async () => undefined,
      matchAll: async () => [{ postMessage: (data: { type?: string; revision?: string }) => posted.push(data) }],
    },
    location: { origin: "http://localhost" },
    caches: {
      open: async () => cache,
      match: async (request: Request) => stored.get(request.url),
      keys: async () => [...stored.keys()],
      delete: async () => true,
    },
  });
});

describe("service worker fetch", () => {
  it("loads the shell from the network and falls back to the cache", async () => {
    vi.resetModules();
    await import("../src/sw");
    const fresh = new Response("neu", { status: 200 });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => fresh),
    );
    const page = await fire("fetch", requestOf("http://localhost/"));
    expect(await page?.text()).toBe("neu");
    expect(stored.get("http://localhost/")).toBeTruthy();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const cached = await fire("fetch", requestOf("http://localhost/"));
    expect(await cached?.text()).toBe("neu");

    const missed = await fire("fetch", requestOf("http://localhost/missing"));
    expect(missed?.status).toBe(503);

    const asset = new Response("asset", { status: 200 });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => asset),
    );
    const hashed = await fire("fetch", requestOf("http://localhost/assets/app.js", "same-origin"));
    expect(await hashed?.text()).toBe("asset");
    stored.set("http://localhost/assets/app.js", asset);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const hashedCached = await fire("fetch", requestOf("http://localhost/assets/app.js", "same-origin"));
    expect(hashedCached).toBe(asset);

    const api = await fire("fetch", requestOf("http://localhost/v1/events", "same-origin"));
    expect(api).toBeUndefined();

    const failed = new Response("nope", { status: 500 });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => failed),
    );
    const bad = await fire("fetch", requestOf("http://localhost/other"));
    expect(bad?.status).toBe(500);
    expect(stored.has("http://localhost/other")).toBe(false);

    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: Request, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        });
      }),
    );
    const hanging = fire("fetch", requestOf("http://localhost/slow"));
    await vi.advanceTimersByTimeAsync(3_000);
    const timed = await hanging;
    expect(timed?.status).toBe(503);
    vi.useRealTimers();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(["/index.html"]), { status: 200 })),
    );
    await fire("install");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const offlineAsset = await fire("fetch", requestOf("http://localhost/assets/missing.js", "same-origin"));
    expect(offlineAsset?.status).toBe(503);

    stored.clear();
    Object.assign(globalThis, {
      caches: {
        ...(globalThis as { caches: object }).caches,
        keys: async () => ["califit-shell-old"],
        delete: async () => true,
      },
    });
    await fire("activate");
    expect(posted).toEqual([{ type: "califit:update", revision: "__CALIFIT_CACHE_REVISION__" }]);
  });
});

describe("shell revision", () => {
  it("reads the newest cache name and notifies once per controller change", async () => {
    const previous = (globalThis as { caches?: CacheStorage }).caches;
    delete (globalThis as { caches?: CacheStorage }).caches;
    expect(await readShellRevision()).toBeNull();
    if (previous) {
      (globalThis as { caches?: CacheStorage }).caches = previous;
    }

    Object.assign(globalThis, {
      caches: { keys: async () => ["other", "califit-shell-aaa", "califit-shell-bbb"] },
    });
    expect(await readShellRevision()).toBe("bbb");
    Object.assign(globalThis, { caches: { keys: async () => ["califit-shell-"] } });
    expect(await readShellRevision()).toBeNull();
    Object.assign(globalThis, { caches: { keys: async () => [] } });
    expect(await readShellRevision()).toBeNull();

    const swListeners: Record<string, Array<(event?: { data?: unknown }) => void>> = {};
    const revisions: Array<string | null> = [];
    delete (globalThis as { navigator?: Navigator }).navigator;
    await requestServiceWorkerUpdate();
    Object.assign(globalThis, {
      dispatchEvent(event: CustomEvent<{ revision?: string | null }>) {
        revisions.push(event.detail?.revision ?? null);
        return true;
      },
      navigator: {
        serviceWorker: {
          controller: null,
          addEventListener(type: string, handler: (event?: { data?: unknown }) => void) {
            swListeners[type] = swListeners[type] ?? [];
            swListeners[type].push(handler);
          },
          getRegistration: async () => ({ update: async () => undefined }),
          register: async () => ({ update: async () => undefined }),
          ready: Promise.resolve(),
        },
      },
    });
    await requestServiceWorkerUpdate();
    await registerServiceWorker();
    swListeners.controllerchange?.[0]?.();
    swListeners.controllerchange?.[0]?.();
    swListeners.message?.[0]?.({ data: { type: "califit:update", revision: "rev-b" } });
    swListeners.message?.[0]?.({ data: { type: "califit:update" } });
    swListeners.message?.[0]?.({ data: { type: "other" } });
    expect(revisions).toEqual([null, "rev-b", null]);
  });
});
