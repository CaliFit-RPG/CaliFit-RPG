import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalEventJson, type GameEvent } from "../src/engine";
import { SYNC_LOCK, WRITE_LOCK, createMutex } from "../src/store/lock";
import {
  META_RETRY_AFTER,
  META_SYNC_AT,
  META_SYNC_RESULT,
  SCHEMA_VERSION,
  TOKEN_FAMILY,
  migrate,
  openDatabase,
  openFamilyStore,
  writeEventAndOutbound,
} from "../src/store";
import { exerciseEvent } from "../src/ui/journal";

const EVENT: GameEvent = {
  id: "00000000000000000000000002",
  personId: "Held1",
  deviceId: "00000000000000000000000001",
  createdAt: "2026-11-26T08:00:00Z",
  localDate: "2026-11-26",
  schemaVersion: 1,
  payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 10 },
};

function uniqueName(): string {
  return `califit-test-${Math.random().toString(16).slice(2)}`;
}

describe("store", () => {
  it("migrates a v1 database and keeps the old event", async () => {
    const name = uniqueName();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const created = request.result;
        created.createObjectStore("events", { keyPath: "id" });
        created.createObjectStore("outbound", { keyPath: "id" });
      };
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        tx.objectStore("events").put(EVENT);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("put"));
      };
    });
    const upgraded = await openDatabase(name);
    expect(upgraded.version).toBe(SCHEMA_VERSION);
    expect(Array.from(upgraded.objectStoreNames)).toEqual(expect.arrayContaining(["events", "outbound", "meta", "tokens"]));
    const kept = await new Promise<number>((resolve, reject) => {
      const tx = upgraded.transaction("events", "readonly");
      const all = tx.objectStore("events").getAll();
      all.onsuccess = () => resolve(Array.isArray(all.result) ? all.result.length : 0);
      all.onerror = () => reject(all.error ?? new Error("read"));
    });
    expect(kept).toBe(1);
    upgraded.close();
  });

  it("writes the event and the outbound row in one transaction", async () => {
    const name = uniqueName();
    const db = await openDatabase(name);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["events", "outbound"], "readwrite");
      writeEventAndOutbound(tx, EVENT);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("aborted"));
      tx.onerror = () => reject(tx.error ?? new Error("failed"));
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["events", "outbound"], "readwrite");
      writeEventAndOutbound(tx, { ...EVENT, id: "00000000000000000000000003" });
      tx.onabort = () => resolve();
      tx.oncomplete = () => reject(new Error("abort kept the rows"));
      tx.abort();
    });
    const counts = await new Promise<{ events: number; outbound: number }>((resolve, reject) => {
      const tx = db.transaction(["events", "outbound"], "readonly");
      const events = tx.objectStore("events").getAll();
      const outbound = tx.objectStore("outbound").getAll();
      tx.oncomplete = () => {
        resolve({
          events: Array.isArray(events.result) ? events.result.length : 0,
          outbound: Array.isArray(outbound.result) ? outbound.result.length : 0,
        });
      };
      tx.onerror = () => reject(tx.error ?? new Error("count"));
    });
    expect(counts).toEqual({ events: 1, outbound: 1 });
    db.close();
  });

  it("keeps tokens out of the export and tells another tab", async () => {
    const name = uniqueName();
    const names: string[] = [];
    const lock = createMutex();
    const writer = openFamilyStore({
      name,
      lock: async (lockName, task) => {
        names.push(lockName);
        return lock(lockName, task);
      },
    });
    const reader = openFamilyStore({ name, lock });
    const noticed = new Promise<void>((resolve) => {
      reader.subscribe(() => resolve());
    });
    await writer.append(EVENT);
    await writer.putToken("sitz", "nicht-im-export");
    await noticed;
    const exported = await reader.exportJson();
    expect(exported).toContain("ExerciseLogged");
    expect(exported).not.toContain("nicht-im-export");
    expect(exported).not.toContain("sitz");
    expect(names).toContain(WRITE_LOCK);
    await writer.runSync(() => Promise.resolve("ok"));
    expect(names).toContain(SYNC_LOCK);
    writer.close();
    reader.close();
  });

  it("tells the same tab when a remote event arrives", async () => {
    const name = uniqueName();
    const store = openFamilyStore({ name, lock: createMutex() });
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    expect(await store.putRemote(canonicalEventJson(EVENT))).toBe("added");
    expect(calls).toBe(1);
    expect((await store.load()).events).toHaveLength(1);
    expect(await store.putRemote(canonicalEventJson(EVENT))).toBe("same");
    expect(calls).toBe(1);
    store.close();
  });

  it("runs overlapping critical sections one at a time", async () => {
    const lock = createMutex();
    let active = 0;
    let max = 0;
    const task = () =>
      lock("califit-write", async () => {
        active += 1;
        max = Math.max(max, active);
        await new Promise((resolve) => setTimeout(resolve, 20));
        active -= 1;
      });
    await Promise.all([task(), task(), task()]);
    expect(max).toBe(1);
  });

  it("requests navigator.locks when the browser provides them", async () => {
    const requested: string[] = [];
    const locks = {
      request: (_name: string, callback: () => Promise<unknown>) => {
        requested.push(_name);
        return callback();
      },
    } as unknown as LockManager;
    const lock = createMutex(locks);
    await lock(WRITE_LOCK, () => Promise.resolve("done"));
    expect(requested).toEqual([WRITE_LOCK]);
  });

  it("exposes migrate for an empty database", () => {
    expect(typeof migrate).toBe("function");
    expect(SCHEMA_VERSION).toBe(4);
  });

  it("migrates payload.kind once and keeps the entry", async () => {
    const name = uniqueName();
    const legacy = {
      id: "00000000000000000000000002",
      type: "ExerciseLogged",
      personId: "Held1",
      deviceId: "00000000000000000000000001",
      createdAt: "2026-11-26T08:00:00Z",
      localDate: "2026-11-26",
      schemaVersion: 1,
      payload: { kind: "ExerciseLogged", exercise: "PUSHUP", amount: 10 },
    };
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(name, 2);
      request.onupgradeneeded = () => {
        const created = request.result;
        if (!created.objectStoreNames.contains("events")) {
          created.createObjectStore("events", { keyPath: "id" });
          created.createObjectStore("outbound", { keyPath: "id" });
        }
        if (!created.objectStoreNames.contains("meta")) {
          created.createObjectStore("meta");
          created.createObjectStore("tokens");
        }
      };
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        tx.objectStore("events").put(legacy);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("put"));
      };
    });
    const upgraded = await openDatabase(name);
    expect(upgraded.version).toBe(4);
    const body = await new Promise<string>((resolve, reject) => {
      const tx = upgraded.transaction("events", "readonly");
      const row = tx.objectStore("events").get(legacy.id);
      row.onsuccess = () => {
        const stored = row.result as { body?: string; payload?: { kind?: string } };
        resolve(stored.body ?? "");
      };
      row.onerror = () => reject(row.error ?? new Error("read"));
    });
    upgraded.close();
    expect(body).not.toContain("kind");
    expect(body).toContain('"exercise":"PUSHUP"');
    expect(body).toContain('"amount":10');
    expect(body).toContain('"type":"ExerciseLogged"');
    expect(body).toContain('"personId":"Held1"');
    expect(body).toBe(canonicalEventJson({ ...EVENT, id: legacy.id }));

    await new Promise<void>((resolve, reject) => {
      let upgrades = 0;
      const again = indexedDB.open(name, SCHEMA_VERSION);
      again.onupgradeneeded = () => {
        upgrades += 1;
      };
      again.onerror = () => reject(again.error ?? new Error("reopen"));
      again.onsuccess = () => {
        const tx = again.result.transaction("events", "readonly");
        const row = tx.objectStore("events").get(legacy.id);
        row.onsuccess = () => {
          const stored = row.result as { body?: string };
          expect(upgrades).toBe(0);
          expect(stored.body).toBe(body);
          again.result.close();
          resolve();
        };
        row.onerror = () => reject(row.error ?? new Error("reread"));
      };
    });
  });

  it("stores a UI event as canonicalEventJson bytes", async () => {
    const nowMs = Date.parse("2026-11-26T08:00:00.000Z");
    const event = exerciseEvent({
      personId: "Held2",
      deviceId: "geraet-1",
      exercise: "PUSHUP",
      amount: 10,
      localDate: "2026-11-26",
      nowMs,
    });
    const store = openFamilyStore({ name: uniqueName(), lock: createMutex() });
    await store.append(event);
    expect(await store.exportJson()).toBe(`[${canonicalEventJson(event)}]`);
    const ui = readFileSync(resolve(import.meta.dirname, "../src/ui/journal.ts"), "utf8");
    const screen = readFileSync(resolve(import.meta.dirname, "../src/ui/App.tsx"), "utf8");
    expect(ui).toContain("newUlid");
    expect(ui).toContain("instantString");
    expect(ui).toContain("today(");
    expect(ui).not.toContain("JSON.stringify");
    expect(screen).not.toContain("JSON.stringify");
    expect(screen).not.toContain("payload: { kind");
    store.close();
  });

  it("keeps a v3 database and stores the sync memo apart from the token", async () => {
    const name = uniqueName();
    const body = canonicalEventJson(EVENT);
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(name, 3);
      request.onupgradeneeded = () => {
        const created = request.result;
        created.createObjectStore("events", { keyPath: "id" });
        created.createObjectStore("outbound", { keyPath: "id" });
        created.createObjectStore("meta");
        created.createObjectStore("tokens");
      };
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        tx.objectStore("events").put({ id: EVENT.id, body });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("put"));
      };
    });
    const store = openFamilyStore({ name, lock: createMutex() });
    const loaded = await store.load();
    expect(loaded.events.map((event) => event.id)).toEqual([EVENT.id]);
    await store.putToken(TOKEN_FAMILY, "nicht-im-export");
    await store.writeMeta([
      [META_SYNC_AT, Date.parse("2026-11-26T13:02:00Z")],
      [META_SYNC_RESULT, "synchron"],
      [META_RETRY_AFTER, 4_200_000],
    ]);
    const exported = await store.exportJson();
    expect(exported).toContain("ExerciseLogged");
    expect(exported).not.toContain("nicht-im-export");
    expect(exported).not.toContain(TOKEN_FAMILY);
    expect(exported).not.toContain("4200000");
    expect(await store.readMetaText(META_SYNC_RESULT)).toBe("synchron");
    const tokens = await store.readTokens();
    expect(tokens.family).toBe("nicht-im-export");
    expect(META_SYNC_RESULT.includes("token")).toBe(false);
    expect(SCHEMA_VERSION).toBe(4);
    store.close();
    const reopened = openFamilyStore({ name, lock: createMutex() });
    expect(await reopened.readMetaNumber(META_RETRY_AFTER)).toBe(4_200_000);
    reopened.close();
  });

  it("legt unbekannte Übungen beiseite und wertet sie aus, sobald die Engine sie kennt", async () => {
    const name = uniqueName();
    const store = openFamilyStore({ name, lock: createMutex() });
    const swim = JSON.stringify({
      createdAt: "2026-11-26T08:00:00Z",
      deviceId: "00000000000000000000000001",
      id: "0000000000000000000000000A",
      localDate: "2026-11-26",
      payload: { amount: 10, exercise: "SWIM" },
      personId: "Held1",
      schemaVersion: 1,
      type: "ExerciseLogged",
    });
    expect(await store.putRemote(swim)).toBe("added");
    expect(await store.putRemote(swim)).toBe("same");
    expect(await store.putRemote(swim.replace('"amount":10', '"amount":11'))).toBe("conflict");
    expect(await store.putRemote("{")).toBe("conflict");
    expect((await store.load()).events).toEqual([]);
    store.close();

    const jog = canonicalEventJson({
      ...EVENT,
      id: "0000000000000000000000000B",
      payload: { type: "ExerciseLogged", exercise: "JOG", amount: 10 },
    });
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(name, SCHEMA_VERSION);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("pending_unknown", "readwrite");
        tx.objectStore("pending_unknown").put({ id: "0000000000000000000000000B", body: jog });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("put"));
      };
    });
    const reopened = openFamilyStore({ name, lock: createMutex() });
    const loaded = await reopened.load();
    expect(loaded.events).toHaveLength(1);
    expect(loaded.events[0]?.payload).toEqual({ type: "ExerciseLogged", exercise: "JOG", amount: 10 });
    reopened.close();
  });
});
