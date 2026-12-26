import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid } from "../src/engine";
import { capBonusValue } from "../src/game/bonus-keys";
import { totalGoldBonus, totalMagicFindBonus } from "../src/game/skills";
import {
  bonusFromGear,
  effectiveSkillLevelsFromWorn,
  piecesFromWorn,
  settleGear,
  skillBonusFromWorn,
} from "../src/game/worn";
import { loadHealthFlags } from "../src/google-login";
import {
  META_DRIVE_FILE_ID,
  META_DRIVE_FILE_NAME,
  META_DRIVE_FOLDER_ID,
  META_DRIVE_FOLDER_NAME,
  META_DRIVE_RESETS,
  META_PIN_HASH,
  META_RESET_NOTICE,
  META_SYNC_AT,
  META_SYNC_MODE,
  META_SYNC_RESULT,
  SCHEMA_VERSION,
  TOKEN_DRIVE_ACCESS,
  TOKEN_DRIVE_EXPIRES,
  TOKEN_DRIVE_REFRESH,
  TOKEN_FAMILY,
  deleteLocalDatabase,
  openDatabase,
  openFamilyStore,
  openTx,
  requestToPromise,
  runReadonlyTx,
} from "../src/store";
import { WRITE_LOCK, createMutex } from "../src/store/lock";
import { driveStateFromMetaAndTokens, readDriveState, readLocalResetState } from "../src/sync/google-drive";
import { advancedPersons, applyResetToState, EMPTY_RESET_STATE, serializeResetState } from "../src/sync/reset-state";
import { formatBootFailure } from "../src/ui/app-types";
import { exerciseEvent, itemEvent, itemUnequipEvent, missionEvent } from "../src/ui/journal";

function uniqueName(): string {
  return `califit-0302-${Math.random().toString(16).slice(2)}`;
}

describe("0.30.2 Equip-, Beute-Dezimal- & Boot-Härtung", () => {
  it("createMutex bricht hängende Lock-Holder nach Timeout ab und entblockt Folgeaufrufe (Fallback & LockManager)", async () => {
    const fallback = createMutex(undefined, 40);
    const hung = fallback(WRITE_LOCK, () => new Promise<string>(() => undefined));
    const queued = fallback(WRITE_LOCK, () => Promise.resolve("ok-after-hung"));
    await Promise.all([
      expect(hung).rejects.toThrow("lock_task_timeout:califit-write"),
      expect(queued).rejects.toThrow("lock_acquire_timeout:califit-write"),
    ]);
    const fresh = await fallback(WRITE_LOCK, () => Promise.resolve("recovered"));
    expect(fresh).toBe("recovered");

    const serializedLocks = {
      query: () => Promise.resolve({ held: [], pending: [] }),
      request: <T>(_name: string, _opts: { signal?: AbortSignal }, callback: () => Promise<T>): Promise<T> => callback(),
    } as unknown as LockManager;
    const locked = createMutex(serializedLocks, 40);
    await expect(locked(WRITE_LOCK, () => new Promise<string>(() => undefined))).rejects.toThrow(
      "lock_task_timeout:califit-write",
    );
    await expect(locked(WRITE_LOCK, () => Promise.resolve("next-ok"))).resolves.toBe("next-ok");
  });

  it("store.load() ohne WRITE_LOCK trotz pending_unknown Future-Event und nutzt schnellen Hydrate-Cache", async () => {
    const name = uniqueName();
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(name, SCHEMA_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        for (const s of ["events", "outbound", "pending_unknown"]) {
          if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: "id" });
        }
        for (const s of ["meta", "tokens"]) {
          if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
        }
      };
      req.onerror = () => reject(req.error ?? new Error("open"));
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(["pending_unknown", "meta"], "readwrite");
        tx.objectStore("meta").put("Held3", "personId");
        tx.objectStore("meta").put("01J9DEV0000000000000000001", "deviceId");
        tx.objectStore("pending_unknown").put({
          id: "01J9FUT0000000000000000001",
          body: JSON.stringify({
            id: "01J9FUT0000000000000000001",
            schemaVersion: 2,
            type: "ExerciseLogged",
            personId: "Held3",
            deviceId: "01J9DEV0000000000000000001",
            createdAt: "2026-12-08T05:00:00.000Z",
            localDate: "2026-12-08",
            payload: { exercise: "SWIM", amount: 50 },
          }),
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("put"));
      };
    });

    const acquiredLocks: string[] = [];
    const baseLock = createMutex();
    const store = openFamilyStore({
      name,
      lock: async (lockName, task) => {
        acquiredLocks.push(lockName);
        return baseLock(lockName, task);
      },
    });
    const first = await store.load();
    expect(first.personId).toBe("Held3");
    expect(acquiredLocks).not.toContain(WRITE_LOCK);

    const second = await store.load();
    expect(second.personId).toBe("Held3");
    expect(acquiredLocks).not.toContain(WRITE_LOCK);

    // releaseDb() gibt IDB-Handle frei; nächstes load() + append() öffnet transparent neu
    store.releaseDb?.();
    const afterRelease = await store.load();
    expect(afterRelease.personId).toBe("Held3");
    const eqDrop = missionEvent({
      personId: "Held3",
      deviceId: afterRelease.deviceId,
      nowMs: Date.parse("2026-12-08T05:10:00.000Z"),
      stage: 10,
      won: true,
      durationS: 20,
      goldDelta: 40,
      keyUsed: true,
      loot: [{ itemId: newUlid(Date.parse("2026-12-08T05:10:00.000Z")), slot: "ruestung", ilvl: 10, quality: 2, bonus: { life: 12, gold: 8 } }],
    });
    await store.append(eqDrop);
    const reloaded = await store.load();
    expect(reloaded.events).toHaveLength(1);
    store.close();
  });

  it("readDriveState & readLocalResetState nutzen gebündelten readMetaAndTokens-Zugriff korrekt", async () => {
    const store = openFamilyStore({ name: uniqueName(), lock: createMutex() });
    const resetState = applyResetToState(EMPTY_RESET_STATE, "Held1", Date.parse("2026-12-01T00:00:00.000Z"));
    await store.putToken(TOKEN_DRIVE_REFRESH, "refresh-1");
    await store.putToken(TOKEN_DRIVE_ACCESS, "access-1");
    await store.putToken(TOKEN_DRIVE_EXPIRES, String(Date.now() + 60_000));
    await store.writeMeta([
      [META_SYNC_MODE, "drive"],
      [META_DRIVE_FOLDER_ID, "folder-123"],
      [META_DRIVE_FOLDER_NAME, "CaliFit"],
      [META_DRIVE_FILE_ID, "file-456"],
      [META_DRIVE_FILE_NAME, "califit-gruppe.jsonl"],
      [META_DRIVE_RESETS, serializeResetState(resetState)],
    ]);

    const drive = await readDriveState(store);
    expect(drive).toEqual({
      connected: true,
      folderId: "folder-123",
      folderName: "CaliFit",
      fileId: "file-456",
      fileName: "califit-gruppe.jsonl",
    });
    const resets = await readLocalResetState(store);
    expect(resets.persons.Held1).toBe(Date.parse("2026-12-01T00:00:00.000Z"));
    store.close();
  });

  it("rundet Goldfundbonus & Beuteglück auf höchstens 2 Nachkommastellen ohne Float-Rauschen", () => {
    // 17 * (15 + 10) / (25 + 10) = 12.142857142857142 -> max. 2 Dezimalstellen (12.14)
    const scaled = capBonusValue("gold", (17 * 25) / 35);
    expect(scaled).toBe(12.14);
    expect(Number.isInteger(Math.round(scaled * 100))).toBe(true);

    const armorGold = {
      itemId: newUlid(1_000),
      slot: "ruestung" as const,
      ilvl: 15,
      quality: 2 as const,
      bonus: { life: 12, gold: 17, magicFind: 11 },
    };
    const totaled = bonusFromGear([armorGold], 25);
    expect(totaled.gold).toBe(12.14);
    expect(totaled.magicFind).toBe(7.86);

    const gTotal = totalGoldBonus(totaled.gold, ["goldregen"], { goldregen: 3 }, { str: 20, dex: 20, def: 20, end: 20 });
    const mfTotal = totalMagicFindBonus(totaled.magicFind, ["glueckspfad"], { glueckspfad: 3 }, { str: 20, dex: 20, def: 20, end: 20 });
    expect(Math.round(gTotal * 100) / 100).toBe(gTotal);
    expect(Math.round(mfTotal * 100) / 100).toBe(mfTotal);
  });

  it("legt Rüstung inkl. Wellenpanzer korrekt an und ab und prüft nicht-betroffenen StaleResetWrite-Retry", () => {
    const dev = "01J9DEV0000000000000000001";
    const t0 = Date.parse("2026-12-08T05:00:00.000Z");
    const armor = {
      itemId: newUlid(t0),
      slot: "ruestung" as const,
      ilvl: 20,
      quality: 3 as const,
      bonus: { life: 22, dmg: 8, skillEisenhaut: 2 },
    };
    const welle = {
      itemId: newUlid(t0 + 1),
      slot: "schild" as const,
      ilvl: 18,
      quality: 4 as const,
      uniqueId: "wellenschild",
      bonus: { life: 10, magicFind: 8 },
    };
    const drop = missionEvent({
      personId: "Held3",
      deviceId: dev,
      nowMs: t0,
      stage: 20,
      won: true,
      durationS: 30,
      goldDelta: 60,
      keyUsed: true,
      loot: [armor, welle],
    });
    const eqArmor = itemEvent({ personId: "Held3", deviceId: dev, nowMs: t0 + 5_000, itemId: armor.itemId, slot: "ruestung" });
    const s1 = settleGear([drop, eqArmor], "Held3", 20);
    expect(s1.worn.ruestung?.itemId).toBe(armor.itemId);
    expect(piecesFromWorn(s1.worn).some((p) => p.slot === "ruestung" && p.id === armor.itemId)).toBe(true);
    expect(skillBonusFromWorn(s1.worn, 20).eisenhaut).toBe(2);
    expect(effectiveSkillLevelsFromWorn([drop, eqArmor], "Held3", s1.worn, 20).charge).toBeGreaterThanOrEqual(1);

    const eqWelle = itemEvent({ personId: "Held3", deviceId: dev, nowMs: t0 + 6_000, itemId: welle.itemId, slot: "nebenhand" });
    const s2 = settleGear([drop, eqArmor, eqWelle], "Held3", 20);
    expect(s2.worn.ruestung?.uniqueId).toBe("wellenschild");
    expect(piecesFromWorn(s2.worn).some((p) => p.slot === "ruestung" && p.uniqueId === "wellenschild")).toBe(true);

    const uneq = itemUnequipEvent({ personId: "Held3", deviceId: dev, nowMs: t0 + 7_000, slot: "ruestung" });
    const s3 = settleGear([drop, eqArmor, eqWelle, uneq], "Held3", 20);
    expect(s3.worn.ruestung).toBeNull();

    // Wenn ein anderer Familien-Member resettet wurde, ist Held3 nicht betroffen -> Retry erlaubt
    const expected = EMPTY_RESET_STATE;
    const remoteOtherReset = applyResetToState(EMPTY_RESET_STATE, "Held2", t0);
    const adv = advancedPersons(expected, remoteOtherReset);
    expect(adv !== "all" && !adv.includes("Held3")).toBe(true);
  });

  it("requestToPromise und openTx hängen bei bereits abgeschlossenem IDBRequest/sofortigem Commit nicht (Chrome Android Race)", async () => {
    const doneReqOk = {
      readyState: "done",
      result: { ok: 42 },
      error: null,
      onsuccess: null,
      onerror: null,
    } as unknown as IDBRequest<{ ok: number }>;
    await expect(requestToPromise(doneReqOk)).resolves.toEqual({ ok: 42 });

    const doneReqErr = {
      readyState: "done",
      result: undefined,
      error: new Error("already-failed"),
      onsuccess: null,
      onerror: null,
    } as unknown as IDBRequest<unknown>;
    await expect(requestToPromise(doneReqErr)).rejects.toThrow("already-failed");

    const mockTx: {
      oncomplete: ((ev: Event) => void) | null;
      onabort: ((ev: Event) => void) | null;
      onerror: ((ev: Event) => void) | null;
      error: DOMException | null;
      abort: () => void;
    } = {
      oncomplete: null,
      onabort: null,
      onerror: null,
      error: null,
      abort: () => undefined,
    };
    const mockDb = {
      transaction: () => mockTx as unknown as IDBTransaction,
    } as unknown as IDBDatabase;
    const { done } = openTx(mockDb, "events", "readonly");
    // Simuliert Chromium-Auto-Commit direkt nach Request-Ende, BEVOR der Caller `await done` erreicht:
    mockTx.oncomplete?.(new Event("complete"));
    await Promise.resolve();
    await expect(done).resolves.toBeUndefined();
  });

  it("openDatabase schließt verspätetes IDBDatabase-Handle nach open-timeout & runReadonlyTx wartet nicht auf oncomplete", async () => {
    let closedLate = false;
    let triggerLateSuccess: () => void = () => undefined;
    const origOpen = indexedDB.open.bind(indexedDB);
    indexedDB.open = () => {
      const req: {
        readyState: string;
        result: unknown;
        error: null;
        transaction: null;
        onupgradeneeded: ((ev: Event) => void) | null;
        onblocked: ((ev: Event) => void) | null;
        onsuccess: ((ev: Event) => void) | null;
        onerror: ((ev: Event) => void) | null;
      } = {
        readyState: "pending",
        result: {
          onversionchange: null,
          close: () => {
            closedLate = true;
          },
        },
        error: null,
        transaction: null,
        onupgradeneeded: null,
        onblocked: null,
        onsuccess: null,
        onerror: null,
      };
      triggerLateSuccess = () => {
        req.readyState = "done";
        req.onsuccess?.(new Event("success"));
      };
      return req as unknown as IDBOpenDBRequest;
    };

    try {
      await expect(openDatabase(uniqueName(), 20)).rejects.toThrow("open-timeout");
      triggerLateSuccess();
      expect(closedLate).toBe(true);
    } finally {
      indexedDB.open = origOpen;
    }

    // runReadonlyTx löst sofort auf, wenn der Request fertig ist, selbst ohne tx.oncomplete
    const doneReq = {
      readyState: "done",
      result: ["ok-ohne-oncomplete"],
      error: null,
      onsuccess: null,
      onerror: null,
    } as unknown as IDBRequest<string[]>;
    const neverCompletesTx = {
      oncomplete: null,
      onabort: null,
      onerror: null,
      error: null,
      abort: () => undefined,
      objectStore: () => ({
        getAll: () => doneReq,
      }),
    };
    const mockDb = {
      transaction: () => neverCompletesTx as unknown as IDBTransaction,
    } as unknown as IDBDatabase;
    await expect(
      runReadonlyTx(mockDb, "events", (tx) => requestToPromise(tx.objectStore("events").getAll()), 50),
    ).resolves.toEqual(["ok-ohne-oncomplete"]);
  });

  it("store.loadBoot() liest in einer einzigen lock-freien Transaktion selbst bei blockiertem WRITE_LOCK", async () => {
    const name = uniqueName();
    const t0 = Date.parse("2026-12-08T06:00:00.000Z");
    const pendingPushup = exerciseEvent({
      personId: "Held3",
      deviceId: "01J9DEV0000000000000000001",
      exercise: "PUSHUP",
      amount: 15,
      localDate: "2026-12-08",
      nowMs: t0,
    });
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(name, SCHEMA_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        for (const s of ["events", "outbound", "pending_unknown"]) {
          if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: "id" });
        }
        for (const s of ["meta", "tokens"]) {
          if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
        }
      };
      req.onerror = () => reject(req.error ?? new Error("open"));
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(["pending_unknown", "meta", "tokens"], "readwrite");
        tx.objectStore("meta").put("Held3", "personId");
        tx.objectStore("meta").put("01J9DEV0000000000000000001", "deviceId");
        tx.objectStore("meta").put("hash-pin-1", META_PIN_HASH);
        tx.objectStore("meta").put("Reset erledigt", META_RESET_NOTICE);
        tx.objectStore("meta").put(t0, META_SYNC_AT);
        tx.objectStore("meta").put("synchron", META_SYNC_RESULT);
        tx.objectStore("meta").put("drive", META_SYNC_MODE);
        tx.objectStore("meta").put("folder-1", META_DRIVE_FOLDER_ID);
        tx.objectStore("meta").put("file-1", META_DRIVE_FILE_ID);
        tx.objectStore("tokens").put("fam-tok", TOKEN_FAMILY);
        tx.objectStore("tokens").put("ref-tok", TOKEN_DRIVE_REFRESH);
        tx.objectStore("pending_unknown").put({
          id: pendingPushup.id,
          body: canonicalEventJson(pendingPushup),
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });

    // WRITE_LOCK wird endlos gehalten – loadBoot darf trotzdem NIEMALS warten!
    const lockedStore = openFamilyStore({
      name,
      lock: (lockName, task) => {
        if (lockName === WRITE_LOCK) {
          return new Promise<never>(() => undefined);
        }
        return task();
      },
    });
    const steps: string[] = [];
    const bundle = await lockedStore.loadBoot!((step) => steps.push(step));
    expect(steps).toEqual(["open-db", "read-db", "parse", "ready"]);
    expect(bundle.snapshot.personId).toBe("Held3");
    expect(bundle.snapshot.deviceId).toBe("01J9DEV0000000000000000001");
    expect(bundle.snapshot.events.map((e) => e.id)).toEqual([pendingPushup.id]);
    expect(bundle.tokens.family).toBe("fam-tok");
    expect(bundle.pinHash).toBe("hash-pin-1");
    expect(bundle.resetNotice).toBe("Reset erledigt");
    expect(bundle.syncResult).toBe("synchron");
    expect(driveStateFromMetaAndTokens(bundle.driveMeta, bundle.driveTokens)).toMatchObject({
      connected: true,
      folderId: "folder-1",
      fileId: "file-1",
    });
    lockedStore.releaseDb?.();
    const afterRelease = await lockedStore.loadBoot!();
    expect(afterRelease.snapshot.personId).toBe("Held3");
    expect(afterRelease.snapshot.events.map((e) => e.id)).toEqual([pendingPushup.id]);
    lockedStore.close();
  });

  it("loadHealthFlags bricht hängenden Fetch sauber ab, formatBootFailure & deleteLocalDatabase arbeiten deterministisch", async () => {
    const hangingFetch = (() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;
    await expect(loadHealthFlags(hangingFetch, 25)).resolves.toEqual({ ok: false });

    const detail = formatBootFailure({
      version: "0.30.4",
      step: "open-db",
      error: new Error("open-timeout"),
      elapsedMs: 10_140,
      heldLocks: ["califit-write"],
    });
    expect(detail).toBe("v0.30.4 · open-db · open-timeout (10,1 s) · Lock: califit-write");

    const dbName = uniqueName();
    const db = await openDatabase(dbName);
    db.close();
    await expect(deleteLocalDatabase(dbName, 2_000)).resolves.toBe("deleted");

    const origDelete = indexedDB.deleteDatabase.bind(indexedDB);
    indexedDB.deleteDatabase = () => {
      const req: {
        onsuccess: ((ev: Event) => void) | null;
        onblocked: ((ev: Event) => void) | null;
        onerror: ((ev: Event) => void) | null;
      } = { onsuccess: null, onblocked: null, onerror: null };
      setTimeout(() => req.onblocked?.(new Event("blocked")), 5);
      return req as unknown as IDBOpenDBRequest;
    };
    try {
      await expect(deleteLocalDatabase(uniqueName(), 500)).resolves.toBe("blocked");
    } finally {
      indexedDB.deleteDatabase = origDelete;
    }
  });
});
