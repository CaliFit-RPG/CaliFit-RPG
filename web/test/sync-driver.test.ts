import { afterEach, expect, it, vi } from "vitest";
import type { FamilyStore, TokenRecord } from "../src/store";
import { installFamilySync, type FamilySyncHandle } from "../src/sync/driver";
import { SYNC_PERIOD_MS } from "../src/sync/timing";

const RETRY_AFTER_MS = SYNC_PERIOD_MS + SYNC_PERIOD_MS / 2;
const STARTED = Date.parse("2026-11-26T12:00:00Z");

type Listener = () => void;

const handles: FamilySyncHandle[] = [];

afterEach(() => {
  for (const handle of handles) {
    handle.stop();
  }
  handles.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("online, Sichtbarkeit, Intervall und Eintrag fragen erst nach Ablauf einmal", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(STARTED);
  const clearSpy = vi.spyOn(globalThis, "clearTimeout");
  const onlineBus = bus();
  const visibleBus = bus();
  vi.stubGlobal("window", {
    addEventListener: onlineBus.add,
    removeEventListener: onlineBus.remove,
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: visibleBus.add,
    removeEventListener: visibleBus.remove,
  });
  const calls: string[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const method = init?.method ?? "GET";
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(`${method} ${url}`);
    if (url.startsWith("/v1/health")) {
      return Promise.resolve(jsonBody(200, { schemaVersion: 1, minAppVersion: "0.3.0" }));
    }
    if (url.startsWith("/v1/events") && method === "GET") {
      const pulls = calls.filter((call) => call.startsWith("GET /v1/events")).length;
      if (pulls === 1) {
        return Promise.resolve(jsonBody(429, { retryAfterMs: RETRY_AFTER_MS }));
      }
      return Promise.resolve(jsonBody(200, { events: [] }));
    }
    return Promise.resolve(jsonBody(200, { confirmed: [] }));
  });

  const store = memoryStore();
  const first = await armedSync(store);
  expect(calls).toEqual(["GET /v1/health", "GET /v1/events?since=0&limit=1000"]);
  const clearedBeforeTriggers = clearSpy.mock.calls.length;

  first.requestSync();
  onlineBus.dispatch("online");
  visibleBus.dispatch("visibilitychange");
  await vi.advanceTimersByTimeAsync(SYNC_PERIOD_MS);
  expect(clearSpy.mock.calls.length).toBe(clearedBeforeTriggers);
  expect(calls).toEqual(["GET /v1/health", "GET /v1/events?since=0&limit=1000"]);

  first.stop();
  handles.splice(0, handles.length);
  const reloaded = await armedSync(store);
  reloaded.requestSync();
  onlineBus.dispatch("online");
  visibleBus.dispatch("visibilitychange");
  expect(calls).toEqual(["GET /v1/health", "GET /v1/events?since=0&limit=1000"]);

  const done = nextStatus();
  await vi.advanceTimersByTimeAsync(SYNC_PERIOD_MS / 2);
  await done;
  expect(calls).toEqual([
    "GET /v1/health",
    "GET /v1/events?since=0&limit=1000",
    "GET /v1/events?since=0&limit=1000",
  ]);
});

let notifyStatus: () => void = () => undefined;

function nextStatus(): Promise<void> {
  return new Promise((resolve) => {
    notifyStatus = () => resolve();
  });
}

async function armedSync(store: FamilyStore): Promise<FamilySyncHandle> {
  const pending = nextStatus();
  const handle = installFamilySync(store, {
    appVersion: "0.3.0",
    online: () => true,
    onStatus: () => notifyStatus(),
  });
  handles.push(handle);
  await pending;
  return handle;
}

function bus(): { add: (type: string, listener: Listener) => void; remove: (type: string, listener: Listener) => void; dispatch: (type: string) => void } {
  const listeners = new Map<string, Set<Listener>>();
  return {
    add(type, listener) {
      const set = listeners.get(type) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(type, set);
    },
    remove(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type) {
      for (const listener of listeners.get(type) ?? []) {
        listener();
      }
    },
  };
}

function jsonBody(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function memoryStore(): FamilyStore {
  const meta = new Map<string, string | number>();
  const missing = (): Promise<never> => Promise.reject(new Error("nicht benutzt"));
  const tokens: TokenRecord = { family: "family-fixture", pending: "", admin: "" };
  return {
    load: missing,
    choosePerson: missing,
    setDeviceId: missing,
    append: missing,
    putToken: missing,
    deleteToken: missing,
    activatePendingToken: missing,
    readTokens: () => Promise.resolve(tokens),
    getToken: () => Promise.resolve(""),
    outboundCount: () => Promise.resolve(0),
    outboundBodies: () => Promise.resolve([]),
    confirmOutbound: () => Promise.resolve(),
    markConflict: () => Promise.resolve(),
    readCursor: () => Promise.resolve(0),
    writeCursor: () => Promise.resolve(),
    forgetEvents: () => Promise.resolve(false),
    wipeDevice: () => Promise.resolve(),
    touch: () => undefined,
    putRemote: () => Promise.resolve("added"),
    readMetaNumber: (key) => {
      const value = meta.get(key);
      return Promise.resolve(typeof value === "number" ? value : null);
    },
    readMetaText: (key) => {
      const value = meta.get(key);
      return Promise.resolve(typeof value === "string" ? value : null);
    },
    writeMeta: (entries) => {
      for (const [key, value] of entries) {
        meta.set(key, value);
      }
      return Promise.resolve();
    },
    exportJson: () => Promise.resolve("[]"),
    runSync: (task) => task(),
    subscribe: () => () => undefined,
    close: () => undefined,
  };
}
