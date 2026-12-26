import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { parseEventJson, type GameEvent } from "../src/engine";
import type { LootItem } from "../src/engine/types";
import { goldOf } from "../src/game/project-game";
import { settleGear, type Worn } from "../src/game/worn";
import { openFamilyStore, META_EPOCH, META_DRIVE_FILE_ID, META_SYNC_MODE, TOKEN_DRIVE_ACCESS, TOKEN_DRIVE_EXPIRES } from "../src/store";
import { resetDriveGroup } from "../src/sync/google-drive";
import { compareArrow, equipTarget, sellableJunk } from "../src/ui/gear-screen-model";
import { exerciseEvent, itemUpgradedEvent, missionEvent } from "../src/ui/journal";

const DEVICE = "01ARZ3NDEKTSV4RRFFQ69G5FAW";
const ITEM_ID = "01ARZ3NDEKTSV4RRFFQ69G5FAX";
const BASE_MS = Date.parse("2026-12-06T10:00:00.000Z");

const EMPTY_WORN: Worn = {
  waffe: null,
  nebenhand: null,
  umhang: null,
  ruestung: null,
  beine: null,
  schuhe: null,
  handschuhe: null,
  ring1: null,
  ring2: null,
  amulett: null,
};

function makeItem(id: string, slot: LootItem["slot"], ilvl: number, quality: 0 | 1 | 2 | 3 | 4, bonus: Record<string, number>): LootItem {
  return { itemId: id, slot, ilvl, quality, bonus };
}

describe("Re-Audit Etappe A (0.19.0) – P0-1 bis P0-4 & P2-2", () => {
  it("P0-1: Doppeltes/No-op ItemUpgraded verbrennt niemals doppelt Gold", () => {
    const item = makeItem(ITEM_ID, "waffe", 5, 1, { dmg: 5, hit: 3 });
    const events: GameEvent[] = [
      missionEvent({
        personId: "Held1",
        deviceId: DEVICE,
        nowMs: BASE_MS,
        stage: 10,
        won: true,
        durationS: 20,
        goldDelta: 500,
        keyUsed: true,
        loot: [item],
      }),
      itemUpgradedEvent({
        personId: "Held1",
        deviceId: DEVICE,
        nowMs: BASE_MS + 1000,
        itemId: ITEM_ID,
        kind: "rarity",
        ilvl: 5,
        quality: 2,
        bonus: { dmg: 5, hit: 3, life: 4 },
        goldSpent: 200,
      }),
      // Doppelklick-Duplikat derselben Seltenheits-Aufwertung
      itemUpgradedEvent({
        personId: "Held1",
        deviceId: DEVICE,
        nowMs: BASE_MS + 1050,
        itemId: ITEM_ID,
        kind: "rarity",
        ilvl: 5,
        quality: 2,
        bonus: { dmg: 5, hit: 3, life: 4 },
        goldSpent: 200,
      }),
      // No-op Level-Aufwertung (ilvl bleibt 5)
      itemUpgradedEvent({
        personId: "Held1",
        deviceId: DEVICE,
        nowMs: BASE_MS + 1100,
        itemId: ITEM_ID,
        kind: "level",
        ilvl: 5,
        quality: 2,
        bonus: { dmg: 5, hit: 3, life: 4 },
        goldSpent: 50,
      }),
    ];

    const settled = settleGear(events, "Held1", 20);
    expect(settled.spent).toBe(200);
    expect(goldOf(events, "Held1")).toBe(300);
  });

  it("P0-2: Dual-Slot compareArrow, equipTarget & sellableJunk schützen Upgrades für ring2 und nebenhand", () => {
    const worn: Worn = {
      ...EMPTY_WORN,
      waffe: makeItem("w1", "waffe", 25, 3, { dmg: 15, critChance: 10, hit: 8 }),
      nebenhand: makeItem("w2", "waffe", 5, 0, { dmg: 2 }),
      ring1: makeItem("r1", "ring", 25, 3, { dmg: 15, critChance: 10, hit: 8 }),
      ring2: makeItem("r2", "ring", 5, 0, { dmg: 2 }),
    };
    const newSword = makeItem("w3", "waffe", 24, 2, { dmg: 11, life: 7, hit: 6 });
    const newRing = makeItem("r3", "ring", 24, 2, { dmg: 11, life: 7, hit: 6 });
    const trueTrashSword = makeItem("w4", "waffe", 2, 0, { dmg: 1 });
    const trueTrashRing = makeItem("r4", "ring", 2, 0, { dmg: 1 });

    expect(equipTarget(newSword, worn, 25)).toBe("nebenhand");
    expect(equipTarget(newRing, worn, 25)).toBe("ring2");
    expect(compareArrow(newSword, worn, 25)).toBe("up");
    expect(compareArrow(newRing, worn, 25)).toBe("up");

    const junk = sellableJunk([newSword, newRing, trueTrashSword, trueTrashRing], worn, 25);
    expect(junk.map((i) => i.itemId)).toEqual(["w4", "r4"]);
  });

  it("P0-3: resetDriveGroup behält lokale Daten & Epoche unverändert, wenn Drive-PATCH fehlschlägt", async () => {
    const store = openFamilyStore({ name: `califit-p03-${Date.now()}` });
    try {
      const snap0 = await store.load();
      await store.append(
        exerciseEvent({
          personId: "Held1",
          deviceId: snap0.deviceId,
          exercise: "PUSHUP",
          amount: 20,
          localDate: "2026-12-06",
          nowMs: BASE_MS,
        }),
      );
      await store.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FILE_ID, "file-123"],
        [META_EPOCH, 100],
      ]);
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok");
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(BASE_MS + 3_600_000));

      const failingFetch: typeof fetch = () => Promise.resolve(new Response("server down", { status: 503 }));
      const ok = await resetDriveGroup(store, "all", { fetchImpl: failingFetch, nowMs: BASE_MS + 5_000 });
      expect(ok).toBe(false);

      const snapAfter = await store.load();
      expect(snapAfter.events.length).toBe(1);
      expect(await store.readMetaNumber(META_EPOCH)).toBe(100);
    } finally {
      store.close();
    }
  });

  it("P0-4: Client-Parser blockiert exponentielle Legacy-Goldfälschungen", () => {
    const badIdle = JSON.stringify({
      createdAt: "2026-12-06T08:00:00Z",
      deviceId: DEVICE,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
      localDate: "2026-12-06",
      payload: {
        fromTs: "2026-11-29T08:00:00Z",
        goldDelta: 2_000_000,
        loot: [],
        materials: {},
        rulesVersion: 2,
        toTs: "2026-12-06T08:00:00Z",
      },
      personId: "Held1",
      schemaVersion: 1,
      type: "IdleCollected",
    });
    expect(parseEventJson(badIdle)).toBeNull();
  });

  it("P2-2: appendBatch schreibt atomar und wipeDevice leert sämtliche Meta-Keys sauber", async () => {
    const store = openFamilyStore({ name: `califit-p22-${Date.now()}` });
    try {
      const snap0 = await store.load();
      const batch = [
        exerciseEvent({ personId: "Held1", deviceId: snap0.deviceId, exercise: "PUSHUP", amount: 10, localDate: "2026-12-06", nowMs: BASE_MS }),
        exerciseEvent({ personId: "Held1", deviceId: snap0.deviceId, exercise: "SQUAT", amount: 15, localDate: "2026-12-06", nowMs: BASE_MS + 10 }),
      ];
      await store.appendBatch?.(batch);
      expect((await store.load()).events.length).toBe(2);

      await store.writeMeta([["custom_stale_key", "dirty"]]);
      await store.wipeDevice();
      expect((await store.load()).events.length).toBe(0);
      expect(await store.readMetaText("custom_stale_key")).toBeNull();
    } finally {
      store.close();
    }
  });
});
