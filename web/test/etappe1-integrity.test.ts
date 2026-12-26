import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid, parseEventJson, projectMember, projectPerson, type GameEvent } from "../src/engine";
import { chosenAreaId, idleGoldAmount, idleGoldCap } from "../src/game/idle";
import { cryptoSeed } from "../src/game/random-seed";
import { loadoutOf, ownedSkillIds, skillSpend } from "../src/game/skills";
import { buyChestLoot, idleLootFor, missionLoot, settleGear } from "../src/game/worn";
import {
  areaEvent,
  exerciseEvent,
  idleEvent,
  itemEvent,
  itemSoldEvent,
  itemUpgradedEvent,
  memberAddedEvent,
  missionEvent,
  skillLoadoutEvent,
  skillUnlockEvent,
} from "../src/ui/journal";
import { META_DRIVE_FILE_ID, META_DRIVE_FOLDER_ID, META_DRIVE_MD5, META_SYNC_MODE, TOKEN_DRIVE_ACCESS, TOKEN_DRIVE_EXPIRES, openFamilyStore } from "../src/store";
import { resetDriveGroup, syncGoogleDrive } from "../src/sync/google-drive";
import { clearSkillSeen, readSkillSeen, writeSkillSeen } from "../src/ui/skill-seen";

const DEVICE = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const DAY = "2026-12-06";

describe("Etappe 1 – Datenintegrität, Sync & Projektionen (0.15.0)", () => {
  it("P0-05: IdleCollected-Parser akzeptiert legitime High-Stage-Events (445–500 mit +75 % Goldbonus)", () => {
    const t0 = Date.parse("2026-12-05T08:00:00.000Z");
    const t1 = Date.parse("2026-12-06T08:00:00.000Z");
    const gold470 = idleGoldAmount(470, 24, 0);
    expect(gold470).toBe(16_299);
    const ev470 = idleEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t1, fromMs: t0, goldDelta: gold470, loot: [] });
    expect(parseEventJson(canonicalEventJson(ev470))).not.toBeNull();

    const tWeek0 = Date.parse("2026-11-29T08:00:00.000Z");
    const gold500Max = idleGoldAmount(500, 168, 75);
    expect(gold500Max).toBe(224_924);
    expect(gold500Max).toBeLessThanOrEqual(idleGoldCap(168));
    const ev500 = idleEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t1, fromMs: tWeek0, goldDelta: gold500Max, loot: [] });
    expect(parseEventJson(canonicalEventJson(ev500))).not.toBeNull();

    // P0-4 (Re-Audit): Exponentielle Legacy-Fälschungen werden nun strikt abgelehnt; polynomiales Cap gilt.
    const legacyHigh = idleEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t1, fromMs: t0, goldDelta: 77_772_866, loot: [] });
    expect(parseEventJson(canonicalEventJson(legacyHigh))).toBeNull();

    const tooMuch = idleEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t1, fromMs: tWeek0, goldDelta: idleGoldCap(168) + 1, loot: [] });
    expect(parseEventJson(canonicalEventJson(tooMuch))).toBeNull();
  });

  it("P0-04: projectPerson / projectMember und Loot-Helfer stürzen bei fehlendem Mitglied nicht ab", () => {
    const customRoster: GameEvent[] = [
      memberAddedEvent({
        personId: "m_admin001",
        deviceId: DEVICE,
        memberId: "m_admin001",
        name: "Alex",
        role: "admin",
        nowMs: Date.parse("2026-12-01T08:00:00.000Z"),
      }),
    ];
    expect(projectPerson("Held1", customRoster, DAY).level).toBe(1);
    expect(projectMember("Held1", customRoster, DAY).view.level).toBe(1);
    expect(() =>
      buyChestLoot({ events: customRoster, personId: "Held1", day: DAY, stage: 1, seed: 42, nowMs: Date.parse("2026-12-06T08:00:00.000Z") }),
    ).not.toThrow();
    expect(() =>
      missionLoot({ events: customRoster, personId: "Held1", day: DAY, stage: 1, won: true, keyed: true, seed: 42, nowMs: Date.parse("2026-12-06T08:00:00.000Z") }),
    ).not.toThrow();
    expect(() =>
      idleLootFor({
        events: customRoster,
        personId: "Held1",
        day: DAY,
        fromMs: Date.parse("2026-12-05T08:00:00.000Z"),
        toMs: Date.parse("2026-12-06T08:00:00.000Z"),
        stage: 1,
      }),
    ).not.toThrow();
  });

  it("P0-07: Überlappende IdleCollected-Events duplizieren keinen Loot in settleGear", () => {
    const fromMs = Date.parse("2026-12-05T08:00:00.000Z");
    const toMs = Date.parse("2026-12-06T08:00:00.000Z");
    const itemA = { itemId: newUlid(toMs), slot: "waffe" as const, ilvl: 2, quality: 1 as const, bonus: { dmg: 3, hit: 2 } };
    const itemB = { itemId: newUlid(toMs + 1), slot: "schild" as const, ilvl: 2, quality: 2 as const, bonus: { block: 8, life: 4, dmg: 2 } };
    const first = idleEvent({ personId: "Held1", deviceId: DEVICE, nowMs: toMs, fromMs, goldDelta: 100, loot: [itemA] });
    const duplicateOverlap = idleEvent({ personId: "Held1", deviceId: DEVICE, nowMs: toMs + 1000, fromMs, goldDelta: 100, loot: [itemB] });

    const settled = settleGear([first, duplicateOverlap], "Held1", 10);
    expect(settled.items.map((i) => i.itemId)).toEqual([itemA.itemId]);
  });

  it("P0-07: applyUpgrade ignoriert 0-Gold-Upgrades und illegale Seltenheits-Sprünge", () => {
    const t0 = Date.parse("2026-12-06T08:00:00.000Z");
    const sword = { itemId: newUlid(t0), slot: "waffe" as const, ilvl: 1, quality: 0 as const, bonus: { dmg: 2 } };
    const drop = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t0, stage: 1, won: true, durationS: 20, goldDelta: 80, keyUsed: true, loot: [sword] });
    const freeUpgrade = itemUpgradedEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: t0 + 1000,
      itemId: sword.itemId,
      kind: "level",
      ilvl: 10,
      quality: 0,
      bonus: { dmg: 2 },
      goldSpent: 0,
    });
    const jumpRarity = itemUpgradedEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: t0 + 2000,
      itemId: sword.itemId,
      kind: "rarity",
      ilvl: 1,
      quality: 3,
      bonus: { dmg: 100 },
      goldSpent: 500,
    });
    const settled = settleGear([drop, freeUpgrade, jumpRarity], "Held1", 20);
    expect(settled.items[0]?.ilvl).toBe(1);
    expect(settled.items[0]?.quality).toBe(0);
  });

  it("P1-06: Unsortierte Events liefern deterministische Projektionen und verhindern zeitwidrige Verkäufe", () => {
    const t0 = Date.parse("2026-12-06T08:00:00.000Z");
    const sword = { itemId: newUlid(t0 + 2000), slot: "waffe" as const, ilvl: 1, quality: 0 as const, bonus: { dmg: 2 } };
    const win1 = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t0 + 2000, stage: 1, won: true, durationS: 20, goldDelta: 80, keyUsed: true, loot: [sword] });
    const prematureSell = itemSoldEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t0 + 1000, itemId: sword.itemId, tier: 1, stage: 1 });
    const equip = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t0 + 3000, itemId: sword.itemId, slot: "waffe" });
    const area1 = areaEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t0 + 4000, areaId: 1 });
    const win21 = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t0 + 4500, stage: 20, won: true, durationS: 30, goldDelta: 100, keyUsed: false, loot: [] });
    const area2 = areaEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t0 + 5000, areaId: 2 });
    const unlock = skillUnlockEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t0 + 6000, skillId: "standfest", goldSpent: 500 });
    const loadout1 = skillLoadoutEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t0 + 7000, slots: ["charge", "breath", "standfest", null] });
    const loadout2 = skillLoadoutEvent({ personId: "Held1", deviceId: DEVICE, nowMs: t0 + 8000, slots: ["standfest", "breath", "charge", null] });

    const ordered = [prematureSell, win1, equip, area1, win21, area2, unlock, loadout1, loadout2];
    const reversed = [...ordered].reverse();

    // Zeitwidriger Verkauf vor dem Drop wird ignoriert -> Schwert bleibt erhalten & angelegt!
    expect(settleGear(ordered, "Held1", 10).items.length).toBe(1);
    expect(settleGear(ordered, "Held1", 10).gold).toBe(0);
    expect(settleGear(reversed, "Held1", 10)).toEqual(settleGear(ordered, "Held1", 10));
    expect(chosenAreaId(reversed, "Held1")).toBe(chosenAreaId(ordered, "Held1"));
    expect(chosenAreaId(reversed, "Held1")).toBe(2);
    expect([...ownedSkillIds(reversed, "Held1")]).toEqual([...ownedSkillIds(ordered, "Held1")]);
    expect(skillSpend(reversed, "Held1")).toBe(skillSpend(ordered, "Held1"));
    expect(loadoutOf(reversed, "Held1")).toEqual(loadoutOf(ordered, "Held1"));
    expect(loadoutOf(reversed, "Held1")).toEqual(["standfest", "breath", "charge", null]);
  });

  it("P0-02 (TOCTOU): Events, die während Drive-PATCH lokal entstehen, bleiben in outbound", async () => {
    const store = openFamilyStore({ name: `califit-toctou-${newUlid()}` });
    try {
      const nowMs = Date.parse("2026-12-06T08:00:00.000Z");
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok-test");
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(nowMs + 3_600_000));
      await store.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FOLDER_ID, "folder-1"],
        [META_DRIVE_FILE_ID, "file-1"],
        [META_DRIVE_MD5, "md5-old"],
      ]);
      const ev1 = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PUSHUP", amount: 10, localDate: DAY, nowMs });
      const ev2 = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "SQUAT", amount: 15, localDate: DAY, nowMs: nowMs + 5000 });
      await store.append(ev1);

      const mockFetch: typeof fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const method = init?.method ?? "GET";
        if (url.includes("/files/file-1?fields=")) {
          return new Response(JSON.stringify({ id: "file-1", name: "califit-gruppe.jsonl", md5Checksum: "md5-old", etag: '"e1"' }), { status: 200 });
        }
        if (method === "GET" && url.includes("/files/file-1?fields=")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: "file-1", name: "califit-gruppe.jsonl", md5Checksum: "md5-old", version: "1", trashed: false }),
              { status: 200, headers: { etag: '"etag-42"' } },
            ),
          );
        }
        if (url.includes("/files/file-1?alt=media")) {
          return new Response("", { status: 200, headers: { etag: '"e1"' } });
        }
        if (method === "POST" && url.includes("/upload/drive/v3/files")) {
          return Promise.resolve(new Response(JSON.stringify({ id: "backup-1", md5Checksum: "md5-bak" }), { status: 200 }));
        }
        if (method === "PATCH" && url.includes("/upload/drive/v3/files/file-1")) {
          // Simuliere parallelen lokalen Schreibvorgang WÄHREND der laufenden PATCH-Anfrage!
          await store.append(ev2);
          return new Response(JSON.stringify({ id: "file-1", md5Checksum: "md5-new" }), { status: 200 });
        }
        return new Response("not found", { status: 404 });
      };

      await syncGoogleDrive(store, { fetchImpl: mockFetch, nowMs });
      const remainingOutbound = await store.outboundBodies();
      const remainingIds = remainingOutbound.map((body) => parseEventJson(body)?.id);
      expect(remainingIds).not.toContain(ev1.id);
      expect(remainingIds).toContain(ev2.id);
    } finally {
      store.close();
    }
  });

  it("P0-02 (ETag Reset): resetDriveGroup nutzt If-Match und erhält fremde Remote-Events bei Einzel-Reset", async () => {
    const store = openFamilyStore({ name: `califit-reset-etag-${newUlid()}` });
    try {
      const nowMs = Date.parse("2026-12-06T08:00:00.000Z");
      await store.putToken(TOKEN_DRIVE_ACCESS, "tok-test");
      await store.putToken(TOKEN_DRIVE_EXPIRES, String(nowMs + 3_600_000));
      await store.writeMeta([
        [META_SYNC_MODE, "drive"],
        [META_DRIVE_FOLDER_ID, "folder-1"],
        [META_DRIVE_FILE_ID, "file-1"],
        [META_DRIVE_MD5, "md5-old"],
      ]);
      const held1Ev = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "PUSHUP", amount: 10, localDate: DAY, nowMs: nowMs - 60_000 });
      const held2RemoteEv = exerciseEvent({ personId: "Held2", deviceId: DEVICE, exercise: "SQUAT", amount: 20, localDate: DAY, nowMs: nowMs - 30_000 });
      await store.append(held1Ev);

      let seenIfMatch: string | null = null;
      let uploadedBody = "";
      const mockFetch: typeof fetch = (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const method = init?.method ?? "GET";
        if (method === "GET" && url.includes("/files/file-1?fields=")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ id: "file-1", name: "califit-gruppe.jsonl", md5Checksum: "md5-old", version: "1", trashed: false }),
              { status: 200, headers: { etag: '"etag-42"' } },
            ),
          );
        }
        if (url.includes("/files/file-1?alt=media")) {
          return Promise.resolve(
            new Response(`${canonicalEventJson(held1Ev)}\n${canonicalEventJson(held2RemoteEv)}\n`, {
              status: 200,
              headers: { etag: '"etag-42"' },
            }),
          );
        }
        if (method === "POST" && url.includes("/upload/drive/v3/files")) {
          return Promise.resolve(new Response(JSON.stringify({ id: "backup-1", md5Checksum: "md5-bak" }), { status: 200 }));
        }
        if (method === "PATCH" && url.includes("/upload/drive/v3/files/file-1")) {
          const headers = new Headers(init?.headers);
          seenIfMatch = headers.get("If-Match");
          uploadedBody = typeof init?.body === "string" ? init.body : "";
          return Promise.resolve(new Response(JSON.stringify({ id: "file-1", md5Checksum: "md5-reset" }), { status: 200 }));
        }
        return Promise.resolve(new Response("not found", { status: 404 }));
      };

      const ok = await resetDriveGroup(store, "Held1", { fetchImpl: mockFetch, nowMs });
      expect(ok).toBe(true);
      expect(seenIfMatch).toBe('"etag-42"');
      expect(uploadedBody).not.toContain(held1Ev.id);
      expect(uploadedBody).toContain(held2RemoteEv.id);
    } finally {
      store.close();
    }
  });

  it("A6 & A13: skill-seen ist fehlertolerant und cryptoSeed liefert starke 32-Bit-Seeds", () => {
    const backing = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        get length() {
          return backing.size;
        },
        key: (index: number) => [...backing.keys()][index] ?? null,
        getItem: (key: string) => backing.get(key) ?? null,
        setItem: (key: string, value: string) => {
          backing.set(key, value);
        },
        removeItem: (key: string) => {
          backing.delete(key);
        },
        clear: () => backing.clear(),
      },
    });
    try {
      writeSkillSeen("Held1", new Set(["spurt"]));
      expect(readSkillSeen("Held1").has("spurt")).toBe(true);
      clearSkillSeen("Held1");
      expect(readSkillSeen("Held1").size).toBe(0);
    } finally {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: prevStorage });
    }

    const seeds = new Set<number>();
    for (let i = 0; i < 100; i += 1) {
      const s = cryptoSeed();
      expect(Number.isInteger(s)).toBe(true);
      expect(s).toBeGreaterThanOrEqual(1);
      expect(s).toBeLessThanOrEqual(0xffffffff);
      seeds.add(s);
    }
    expect(seeds.size).toBeGreaterThan(95);
  });
});
