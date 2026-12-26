import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { KEY_UNBOUND_HINT, completeAdminSetup, enrollJoin, healAdminKey } from "../src/sync/enroll";
import { META_ADMIN_HEAL, TOKEN_ADMIN, TOKEN_FAMILY, openFamilyStore } from "../src/store";
import { jsonResponse, type FamilySyncApi } from "../src/sync/api";
import { FakeRelay, sha256Hex } from "../src/sync/fake";

function apiSequence(familyStatus: number, joinStatus: number): FamilySyncApi {
  const fail = (): Promise<never> => Promise.reject(new Error("nein"));
  let familyCalls = 0;
  return {
    join: () => Promise.resolve(jsonResponse(joinStatus, joinStatus === 200 ? {} : { code: "invalid_event" })),
    postEvents: fail,
    getEventsSince: fail,
    putProfile: fail,
    putFamily: () => {
      familyCalls += 1;
      return Promise.resolve(jsonResponse(familyStatus, familyStatus === 200 ? { id: "family", rev: familyCalls } : { code: "server_error" }));
    },
    revokeDevice: fail,
    bindKey: fail,
    rotate: fail,
    reset: fail,
    health: fail,
  };
}

describe("completeAdminSetup", () => {
  it("stores tokens only after both calls succeed", async () => {
    const store = openFamilyStore({ name: "enroll-ok" });
    const original = await import("../src/sync/api");
    const spy = vi.spyOn(original, "originSyncApi").mockReturnValue(apiSequence(200, 200));
    const result = await completeAdminSetup(store, "family-a", "admin-a");
    spy.mockRestore();
    expect(result).toEqual({ ok: true });
    const tokens = await store.readTokens();
    expect(tokens.family).toBe("family-a");
    expect(tokens.admin).toBe("admin-a");
    const snap = await store.load();
    expect(snap.personId).toBe("Held1");
    store.close();
  });

  it("leaves the store empty when the family call fails", async () => {
    const store = openFamilyStore({ name: "enroll-fail-family" });
    const api = apiSequence(503, 200);
    const original = await import("../src/sync/api");
    const spy = vi.spyOn(original, "originSyncApi").mockReturnValue(api);
    const result = await completeAdminSetup(store, "family-b", "admin-b");
    spy.mockRestore();
    expect(result.ok).toBe(false);
    const tokens = await store.readTokens();
    expect(tokens.family).toBe("");
    expect(tokens.admin).toBe("");
    const snap = await store.load();
    expect(snap.personId).toBeNull();
    store.close();
  });

  it("retries putFamily after a transient server error", async () => {
    const store = openFamilyStore({ name: "enroll-retry" });
    let familyCalls = 0;
    const api: FamilySyncApi = {
      join: () => Promise.resolve(jsonResponse(200, {})),
      postEvents: () => Promise.reject(new Error("nein")),
      getEventsSince: () => Promise.reject(new Error("nein")),
      putProfile: () => Promise.reject(new Error("nein")),
      putFamily: () => {
        familyCalls += 1;
        if (familyCalls === 1) {
          return Promise.resolve(jsonResponse(503, { code: "server_error" }));
        }
        return Promise.resolve(jsonResponse(200, { id: "family", rev: 1 }));
      },
      revokeDevice: () => Promise.reject(new Error("nein")),
      bindKey: () => Promise.reject(new Error("nein")),
      rotate: () => Promise.reject(new Error("nein")),
      reset: () => Promise.reject(new Error("nein")),
      health: () => Promise.reject(new Error("nein")),
    };
    const original = await import("../src/sync/api");
    const spy = vi.spyOn(original, "originSyncApi").mockReturnValue(api);
    const first = await completeAdminSetup(store, "family-c", "admin-c");
    expect(first.ok).toBe(false);
    const tokens = await store.readTokens();
    expect(tokens.family).toBe("");
    const second = await completeAdminSetup(store, "family-c", "admin-c");
    spy.mockRestore();
    expect(second.ok).toBe(true);
    expect(familyCalls).toBe(2);
    store.close();
  });
});

describe("enrollJoin bei einem Bestandsgerät ohne Schlüssel", () => {
  it("gibt den Hinweis zurück, wenn nur das Familien-Token da ist", async () => {
    const store = openFamilyStore({ name: "enroll-unbound" });
    const original = await import("../src/sync/api");
    const bearers: Array<string | undefined> = [];
    const api: FamilySyncApi = {
      ...blank(),
      join: (_deviceId, _personId, _deviceKey, bearer) => {
        bearers.push(bearer);
        return Promise.resolve(jsonResponse(403, { code: "key_unbound" }));
      },
    };
    const spy = vi.spyOn(original, "originSyncApi").mockReturnValue(api);
    const result = await enrollJoin(store, "Held2", "family-token-32-bytes-long-enough");
    spy.mockRestore();
    expect(result).toBe("unbound");
    expect(bearers).toEqual(["family"]);
    expect(KEY_UNBOUND_HINT).toBe("Der Admin bestätigt den Schlüssel, danach neu anmelden.");
    store.close();
  });

  it("bindet den Schlüssel mit dem Admin-Token und tritt dann bei", async () => {
    const store = openFamilyStore({ name: "enroll-bind" });
    await store.putToken(TOKEN_ADMIN, "admin-token-32-bytes-long-enough!");
    let joins = 0;
    let binds = 0;
    const bearers: Array<string | undefined> = [];
    const original = await import("../src/sync/api");
    const api: FamilySyncApi = {
      ...blank(),
      join: (_deviceId, _personId, _deviceKey, bearer) => {
        bearers.push(bearer);
        joins += 1;
        return Promise.resolve(joins === 1 ? jsonResponse(403, { code: "key_unbound" }) : jsonResponse(200, {}));
      },
      bindKey: () => {
        binds += 1;
        return Promise.resolve(jsonResponse(200, { bound: true }));
      },
    };
    const spy = vi.spyOn(original, "originSyncApi").mockReturnValue(api);
    const result = await enrollJoin(store, "Held1", "family-token-32-bytes-long-enough");
    spy.mockRestore();
    expect(result).toBe("ok");
    expect(binds).toBe(1);
    expect(joins).toBe(2);
    expect(bearers).toEqual(["admin", "admin"]);
    store.close();
  });
});

function stubRelay(relay: FakeRelay): void {
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const authorization = headers.get("Authorization") ?? "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : null;
    const body = typeof init?.body === "string" ? init.body : null;
    const path = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const result = relay.handle(init?.method ?? "GET", path, token, body);
    return Promise.resolve(new Response(result.raw, { status: result.status, headers: { "content-type": "application/json" } }));
  });
}

describe("completeAdminSetup schützt das Gerät", () => {
  it("schickt beim Join das Admin-Token und setzt admin_device", async () => {
    const family = "family-token-32-bytes-long-enough";
    const admin = "admin-token-32-bytes-long-enough!";
    const relay = new FakeRelay(admin, sha256Hex(family));
    const store = openFamilyStore({ name: "enroll-admin-join" });
    stubRelay(relay);
    try {
      const result = await completeAdminSetup(store, family, admin);
      expect(result).toEqual({ ok: true });
      const snap = await store.load();
      expect(relay.adminDeviceId()).toBe(snap.deviceId);
    } finally {
      vi.unstubAllGlobals();
      store.close();
    }
  });
});

describe("enrollJoin auf einem Altgerät ohne Schlüssel", () => {
  it("setzt admin_device, wenn Held1 nach bind-key mit dem Admin-Token neu beitritt", async () => {
    const family = "family-token-32-bytes-long-enough";
    const admin = "admin-token-32-bytes-long-enough!";
    const relay = new FakeRelay(admin, sha256Hex(family));
    const store = openFamilyStore({ name: "enroll-legacy-held1" });
    const snap = await store.load();
    const seeded = relay.handle(
      "POST",
      "/v1/join",
      family,
      JSON.stringify({ deviceId: snap.deviceId, personId: "Held1" }),
    );
    expect(seeded.status).toBe(200);
    await store.putToken(TOKEN_ADMIN, admin);
    stubRelay(relay);
    try {
      const result = await enrollJoin(store, "Held1", family);
      expect(result).toBe("ok");
      expect(relay.adminDeviceId()).toBe(snap.deviceId);
    } finally {
      vi.unstubAllGlobals();
      store.close();
    }
  });
});

describe("healAdminKey", () => {
  it("holt Schlüssel und Zeiger einmal nach und schweigt danach", async () => {
    const family = "family-token-32-bytes-long-enough";
    const admin = "admin-token-32-bytes-long-enough!";
    const relay = new FakeRelay(admin, sha256Hex(family));
    const store = openFamilyStore({ name: "heal-held1" });
    const snap = await store.load();
    const seeded = relay.handle("POST", "/v1/join", family, JSON.stringify({ deviceId: snap.deviceId, personId: "Held1" }));
    expect(seeded.status).toBe(200);
    await store.choosePerson("Held1");
    await store.putToken(TOKEN_FAMILY, family);
    await store.putToken(TOKEN_ADMIN, admin);
    let calls = 0;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      const headers = new Headers(init?.headers);
      const authorization = headers.get("Authorization") ?? "";
      const token = authorization.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : null;
      const body = typeof init?.body === "string" ? init.body : null;
      const path = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const result = relay.handle(init?.method ?? "GET", path, token, body);
      return Promise.resolve(new Response(result.raw, { status: result.status, headers: { "content-type": "application/json" } }));
    });
    try {
      expect(await healAdminKey(store)).toBe("ok");
      expect(relay.adminDeviceId()).toBe(snap.deviceId);
      const sent = calls;
      expect(sent).toBeGreaterThan(0);
      expect(await healAdminKey(store)).toBe("skipped");
      expect(calls).toBe(sent);
    } finally {
      vi.unstubAllGlobals();
      store.close();
    }
  });

  it("lässt ein Kind-Gerät ohne Admin-Token unverändert", async () => {
    const family = "family-token-32-bytes-long-enough";
    const admin = "admin-token-32-bytes-long-enough!";
    const relay = new FakeRelay(admin, sha256Hex(family));
    const store = openFamilyStore({ name: "heal-child" });
    const snap = await store.load();
    relay.handle("POST", "/v1/join", family, JSON.stringify({ deviceId: snap.deviceId, personId: "Held2" }));
    await store.choosePerson("Held2");
    await store.putToken(TOKEN_FAMILY, family);
    let calls = 0;
    vi.stubGlobal("fetch", () => {
      calls += 1;
      return Promise.resolve(new Response("{}", { status: 500 }));
    });
    try {
      expect(await healAdminKey(store)).toBe("skipped");
      expect(await healAdminKey(store)).toBe("skipped");
      expect(calls).toBe(0);
      expect(relay.adminDeviceId()).not.toBe(snap.deviceId);
    } finally {
      vi.unstubAllGlobals();
      store.close();
    }
  });

  it("merkt sich einen 401 und ruft nicht noch einmal", async () => {
    const family = "family-token-32-bytes-long-enough";
    const admin = "admin-token-32-bytes-long-enough!";
    const relay = new FakeRelay(admin, sha256Hex(family));
    const store = openFamilyStore({ name: "heal-stale" });
    const snap = await store.load();
    relay.handle("POST", "/v1/join", family, JSON.stringify({ deviceId: snap.deviceId, personId: "Held1" }));
    await store.choosePerson("Held1");
    await store.putToken(TOKEN_FAMILY, family);
    await store.putToken(TOKEN_ADMIN, "stale-admin-token-32-bytes-long!!");
    let calls = 0;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      const headers = new Headers(init?.headers);
      const authorization = headers.get("Authorization") ?? "";
      const token = authorization.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : null;
      const body = typeof init?.body === "string" ? init.body : null;
      const path = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const result = relay.handle(init?.method ?? "GET", path, token, body);
      return Promise.resolve(new Response(result.raw, { status: result.status, headers: { "content-type": "application/json" } }));
    });
    try {
      expect(await healAdminKey(store)).toBe("stale");
      expect(await store.readMetaText(META_ADMIN_HEAL)).toBe("stale");
      expect(calls).toBe(1);
      expect(await healAdminKey(store)).toBe("stale");
      expect(calls).toBe(1);
      expect(relay.adminDeviceId()).not.toBe(snap.deviceId);
    } finally {
      vi.unstubAllGlobals();
      store.close();
    }
  });

  it.each([0, 429, 503])("merkt einen Status %s nicht und heilt beim nächsten Start", async (status) => {
    const family = "family-token-32-bytes-long-enough";
    const admin = "admin-token-32-bytes-long-enough!";
    const relay = new FakeRelay(admin, sha256Hex(family));
    const store = openFamilyStore({ name: `heal-retry-${status}` });
    const snap = await store.load();
    relay.handle("POST", "/v1/join", family, JSON.stringify({ deviceId: snap.deviceId, personId: "Held1" }));
    await store.choosePerson("Held1");
    await store.putToken(TOKEN_FAMILY, family);
    await store.putToken(TOKEN_ADMIN, admin);
    let opened = false;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      if (!opened) {
        opened = true;
        if (status === 0) {
          return Promise.resolve({ status: 0, text: () => Promise.resolve(""), headers: { get: () => null } } as unknown as Response);
        }
        return Promise.resolve(new Response(JSON.stringify({ code: "unavailable" }), { status }));
      }
      return relayResponse(relay, input, init);
    });
    try {
      expect(await healAdminKey(store)).toBe("retry");
      expect(await store.readMetaText(META_ADMIN_HEAL)).toBeNull();
      expect(await healAdminKey(store)).toBe("ok");
      expect(await store.readMetaText(META_ADMIN_HEAL)).toBe("ok");
      expect(relay.adminDeviceId()).toBe(snap.deviceId);
      expect(await healAdminKey(store)).toBe("skipped");
    } finally {
      vi.unstubAllGlobals();
      store.close();
    }
  });

  it("heilt beim nächsten Start, wenn bind-key gelang und der Re-Join 5xx war", async () => {
    const family = "family-token-32-bytes-long-enough";
    const admin = "admin-token-32-bytes-long-enough!";
    const relay = new FakeRelay(admin, sha256Hex(family));
    const store = openFamilyStore({ name: "heal-rejoin" });
    const snap = await store.load();
    relay.handle("POST", "/v1/join", family, JSON.stringify({ deviceId: snap.deviceId, personId: "Held1" }));
    await store.choosePerson("Held1");
    await store.putToken(TOKEN_FAMILY, family);
    await store.putToken(TOKEN_ADMIN, admin);
    let joins = 0;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === "/v1/join") {
        joins += 1;
        if (joins === 2) {
          return Promise.resolve(new Response(JSON.stringify({ code: "unavailable" }), { status: 503 }));
        }
      }
      return relayResponse(relay, input, init);
    });
    try {
      expect(await healAdminKey(store)).toBe("retry");
      expect(await store.readMetaText(META_ADMIN_HEAL)).toBeNull();
      expect(joins).toBe(2);
      expect(await healAdminKey(store)).toBe("ok");
      expect(joins).toBe(3);
      expect(await store.readMetaText(META_ADMIN_HEAL)).toBe("ok");
      expect(relay.adminDeviceId()).toBe(snap.deviceId);
    } finally {
      vi.unstubAllGlobals();
      store.close();
    }
  });

  it("holt den Zeiger nach, wenn der Schlüssel schon gebunden ist", async () => {
    const store = openFamilyStore({ name: "heal-exists" });
    await store.choosePerson("Held1");
    await store.putToken(TOKEN_FAMILY, "family-token-32-bytes-long-enough");
    await store.putToken(TOKEN_ADMIN, "admin-token-32-bytes-long-enough!");
    const bodies = [
      jsonResponse(403, { code: "key_unbound" }),
      jsonResponse(409, { code: "key_exists" }),
      jsonResponse(200, { deviceId: "01ADMNADMNADMNADMNADMNADMN", personId: "Held1" }),
    ];
    let calls = 0;
    vi.stubGlobal("fetch", () => {
      const next = bodies[calls] ?? jsonResponse(500, { code: "unavailable" });
      calls += 1;
      return Promise.resolve(new Response(next.raw, { status: next.status, headers: { "content-type": "application/json" } }));
    });
    try {
      expect(await healAdminKey(store)).toBe("ok");
      expect(calls).toBe(3);
      expect(await store.readMetaText(META_ADMIN_HEAL)).toBe("ok");
    } finally {
      vi.unstubAllGlobals();
      store.close();
    }
  });

  it("merkt einen Netzwerkfehler nicht", async () => {
    const family = "family-token-32-bytes-long-enough";
    const admin = "admin-token-32-bytes-long-enough!";
    const relay = new FakeRelay(admin, sha256Hex(family));
    const store = openFamilyStore({ name: "heal-offline" });
    const snap = await store.load();
    relay.handle("POST", "/v1/join", family, JSON.stringify({ deviceId: snap.deviceId, personId: "Held1" }));
    await store.choosePerson("Held1");
    await store.putToken(TOKEN_FAMILY, family);
    await store.putToken(TOKEN_ADMIN, admin);
    let opened = false;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      if (!opened) {
        opened = true;
        return Promise.reject(new Error("offline"));
      }
      return relayResponse(relay, input, init);
    });
    try {
      expect(await healAdminKey(store)).toBe("retry");
      expect(await store.readMetaText(META_ADMIN_HEAL)).toBeNull();
      expect(await healAdminKey(store)).toBe("ok");
      expect(await store.readMetaText(META_ADMIN_HEAL)).toBe("ok");
    } finally {
      vi.unstubAllGlobals();
      store.close();
    }
  });
});

function requestPath(input: RequestInfo | URL): string {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return raw.startsWith("http") ? new URL(raw).pathname : raw;
}

function relayResponse(relay: FakeRelay, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  const authorization = headers.get("Authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : null;
  const body = typeof init?.body === "string" ? init.body : null;
  const result = relay.handle(init?.method ?? "GET", requestPath(input), token, body);
  return Promise.resolve(new Response(result.raw, { status: result.status, headers: { "content-type": "application/json" } }));
}

function blank(): FamilySyncApi {
  const fail = (): Promise<never> => Promise.reject(new Error("nein"));
  return {
    join: fail,
    postEvents: fail,
    getEventsSince: fail,
    putProfile: fail,
    putFamily: fail,
    revokeDevice: fail,
    bindKey: fail,
    rotate: fail,
    reset: fail,
    health: fail,
  };
}