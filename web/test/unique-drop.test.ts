import { describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid, parseEventJson, projectPerson, type GameEvent } from "../src/engine";
import { monsterLevel } from "../src/game/areas";
import type { LootItem } from "../src/engine/types";
import { rollIdle, rollRingBonusItem, welcomeItems } from "../src/game/drops";
import { AREA_BOSS_EXTRA } from "../src/game/hero";
import { stageOf } from "../src/game/project-game";
import { wonStage } from "../src/game/idle";
import { RING_DROP_MISSION_ID } from "../src/game/ring-charges";
import { ALL_STANDARD_UNIQUES, UNIQUES, WORLD_UNIQUES, uniqueById } from "../src/game/uniques";
import { foundLoot } from "../src/ui/mission-found-model";
import { NORDSTERN_ITEM, NORDSTERN_UNIQUE_ID } from "../src/game/events";
import {
  attachUnique,
  bonusRawFromGear,
  BOSS_TROPHY_CHANCE,
  bossTrophy,
  inventory,
  missionLoot,
  planLevelStepUpgrade,
  planLevelUpgrade,
  planRarityUpgrade,
  RANDOM_UNIQUE_CHANCE,
  rewardUniques,
  wornItems,
} from "../src/game/worn";
import { exerciseEvent, itemEvent, missionEvent, welcomeEvent } from "../src/ui/journal";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const NOW = Date.parse("2026-11-21T08:00:00Z");

/** Sucht den ersten Seed, bei dem der seltene Boss-Trophäen-Wurf trifft. */
function hitSeed(stage: number): number {
  for (let seed = 1; seed < 10_000; seed += 1) {
    if (bossTrophy({ events: [], personId: "Held1", stage, won: true, keyed: true, seed }) !== null) {
      return seed;
    }
  }
  throw new Error("Kein Treffer-Seed gefunden");
}

function drop(stage: number, events: readonly GameEvent[] = [], extra?: { won?: boolean; keyed?: boolean; seed?: number }) {
  return missionLoot({
    events,
    personId: "Held1",
    day: "2026-11-21",
    stage,
    won: extra?.won ?? true,
    keyed: extra?.keyed ?? true,
    seed: extra?.seed ?? hitSeed(stage),
    nowMs: NOW,
  });
}

describe("Unique-Fund 0.7.7", () => {
  it("hängt die Trophäe sehr selten (1 %, ohne Garantie) nur an den gewonnenen Schlüssel-Boss und nur einmal", () => {
    expect(AREA_BOSS_EXTRA).toBe(1.22);
    expect(uniqueById("laubwacht")?.name).toBe("Laubwacht");
    expect(uniqueById(undefined)).toBeUndefined();
    expect(uniqueById("fehlt")).toBeUndefined();
    const goodSeed = hitSeed(20);
    const first = drop(20, [], { seed: goodSeed });
    const trophy = first.filter((item) => item.uniqueId === "laubwacht");
    expect(trophy).toHaveLength(1);
    expect(trophy[0]).toMatchObject({ slot: "umhang", ilvl: 10, quality: 5, bonus: { life: 8, dmg: 4 } });
    expect(first.length).toBeLessThanOrEqual(11);
    expect(first.filter((item) => item.uniqueId !== undefined)).toHaveLength(1);

    // Rate über 5000 Seeds liegt um BOSS_TROPHY_CHANCE (1 %)
    expect(BOSS_TROPHY_CHANCE).toBe(0.01);
    let hits = 0;
    for (let s = 1; s <= 5000; s += 1) {
      if (bossTrophy({ events: [], personId: "Held1", stage: 20, won: true, keyed: true, seed: s }) !== null) {
        hits += 1;
      }
    }
    expect(hits / 5000).toBeGreaterThan(0.005);
    expect(hits / 5000).toBeLessThan(0.015);

    // Keine Garantie nach vielen leeren Schlüssel-Bosssiegen bei nicht treffendem Seed
    const dryClears = Array.from({ length: 25 }, (_, i) =>
      missionEvent({
        personId: "Held1",
        deviceId: DEVICE,
        nowMs: NOW - (i + 1) * 60_000,
        stage: 20,
        won: true,
        durationS: 40,
        goldDelta: 10,
        keyUsed: true,
        loot: [],
      }),
    );
    let missSeed = 1;
    while (bossTrophy({ events: [], personId: "Held1", stage: 20, won: true, keyed: true, seed: missSeed }) !== null) {
      missSeed += 1;
    }
    expect(bossTrophy({ events: dryClears, personId: "Held1", stage: 20, won: true, keyed: true, seed: missSeed })).toBeNull();

    // Fixe Produktentscheidung: KEIN Pity — auch nach 50 trockenen Boss-Clears oder 200 Schlüssel-Läufen bleibt missSeed ohne Garantie
    const dryClears50 = Array.from({ length: 50 }, (_, i) =>
      missionEvent({
        personId: "Held1",
        deviceId: DEVICE,
        nowMs: NOW - (i + 1) * 60_000,
        stage: 20,
        won: true,
        durationS: 40,
        goldDelta: 10,
        keyUsed: true,
        loot: [],
      }),
    );
    expect(bossTrophy({ events: dryClears50, personId: "Held1", stage: 20, won: true, keyed: true, seed: missSeed })).toBeNull();

    const dryNormal200 = Array.from({ length: 200 }, (_, i) =>
      missionEvent({
        personId: "Held1",
        deviceId: DEVICE,
        nowMs: NOW - (i + 1) * 60_000,
        stage: 19,
        won: true,
        durationS: 40,
        goldDelta: 10,
        keyUsed: true,
        loot: [],
      }),
    );
    expect(bossTrophy({ events: dryNormal200, personId: "Held1", stage: 19, won: true, keyed: true, seed: missSeed })).toBeNull();

    const booked = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW,
      stage: 20,
      won: true,
      durationS: 40,
      goldDelta: 10,
      keyUsed: true,
      loot: first,
    });
    expect(parseEventJson(canonicalEventJson(booked))?.payload).toEqual(booked.payload);
    expect(drop(20, [booked], { seed: goodSeed }).some((item) => item.uniqueId !== undefined)).toBe(false);
    expect(stageOf([booked], "Held1")).toBe(21);

    const earlier = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW - 86_400_000,
      stage: 20,
      won: true,
      durationS: 40,
      goldDelta: 10,
      keyUsed: true,
      loot: [],
    });
    expect(drop(20, [earlier], { seed: goodSeed }).some((item) => item.uniqueId === "laubwacht")).toBe(true);
    expect(drop(40).some((item) => item.uniqueId === "wellenschild")).toBe(true);
    expect(drop(60).some((item) => item.uniqueId === "sturmherz")).toBe(true);
    // Zufällige Drops außerhalb der Gebietsbosse (0,2 % je gewonnenem Schlüssel-Lauf, niemals Nordstern)
    expect(RANDOM_UNIQUE_CHANCE).toBe(0.002);
    let randomHits = 0;
    const droppedIds = new Set<string>();
    for (let s = 1; s <= 5000; s += 1) {
      const picked = bossTrophy({ events: [], personId: "Held1", stage: 5, won: true, keyed: true, seed: s });
      if (picked !== null) {
        randomHits += 1;
        droppedIds.add(picked.uniqueId);
        expect(picked.uniqueId).not.toBe(NORDSTERN_UNIQUE_ID);
        expect(ALL_STANDARD_UNIQUES.some((u) => u.uniqueId === picked.uniqueId)).toBe(true);
      }
    }
    expect(randomHits).toBeGreaterThanOrEqual(3);
    expect(randomHits).toBeLessThanOrEqual(25);
    expect(droppedIds.size).toBeGreaterThanOrEqual(2);

    // Event-Missionen und Willkommen werfen niemals zufällige Uniques
    const randomHitSeed = Array.from({ length: 5000 }, (_, i) => i + 1).find(
      (s) => bossTrophy({ events: [], personId: "Held1", stage: 5, won: true, keyed: true, seed: s }) !== null,
    );
    expect(randomHitSeed).toBeDefined();
    expect(bossTrophy({ events: [], personId: "Held1", stage: 5, won: true, keyed: true, seed: randomHitSeed, missionId: "event-winter-jagd" })).toBeNull();
    expect(bossTrophy({ events: [], personId: "Held1", stage: 5, won: true, keyed: true, seed: randomHitSeed, missionId: "welcome" })).toBeNull();

    // Bereits besessenes Unique wird beim Random-Drop übersprungen; sind alle 6 Standard-Uniques vorhanden -> null
    const allOwnedEvents = ALL_STANDARD_UNIQUES.map((u, idx) =>
      missionEvent({
        personId: "Held1",
        deviceId: DEVICE,
        nowMs: NOW - (idx + 1) * 60_000,
        stage: "bossStage" in u ? u.bossStage : 5,
        won: true,
        durationS: 40,
        goldDelta: 10,
        keyUsed: true,
        loot: [{ itemId: newUlid(NOW + 20 + idx), slot: u.slot, ilvl: u.ilvl, quality: 5, uniqueId: u.uniqueId, bonus: { ...u.bonus } }],
      }),
    );
    expect(bossTrophy({ events: allOwnedEvents, personId: "Held1", stage: 5, won: true, keyed: true, seed: randomHitSeed })).toBeNull();

    // Legendäre Eigenschaften sind fest & nicht aufwertbar
    for (const u of [...UNIQUES, NORDSTERN_ITEM]) {
      expect(u.legendaryPower).toBeDefined();
      expect(u.legendaryPower?.summary.length).toBeGreaterThan(10);
    }
    const sampleUnique: LootItem = {
      itemId: newUlid(NOW + 50),
      slot: "umhang",
      ilvl: 10,
      quality: 5,
      uniqueId: "laubwacht",
      bonus: { life: 8, dmg: 4 },
    };
    expect(planRarityUpgrade(sampleUnique, 20, 42)).toBeNull();
    const lvUp = planLevelUpgrade(sampleUnique, 15, 20);
    expect(lvUp?.bonus).toEqual(sampleUnique.bonus);
    const stepUp = planLevelStepUpgrade(sampleUnique, 15, 20);
    expect(stepUp?.bonus).toEqual(sampleUnique.bonus);
    expect(uniqueById("laubwacht")?.legendaryPower?.id).toBe("laubwacht_idle_gold");

    expect(drop(20, [], { won: false, seed: goodSeed }).some((item) => item.uniqueId !== undefined)).toBe(false);
    expect(drop(20, [], { keyed: false, seed: goodSeed }).some((item) => item.uniqueId !== undefined)).toBe(false);

    const charmId = newUlid(NOW + 8);
    const charm = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 8,
      stage: 1,
      won: true,
      durationS: 10,
      goldDelta: 1,
      keyUsed: true,
      loot: [{ itemId: charmId, slot: "ring", ilvl: 1, quality: 3, bonus: { magicFind: 50 } }],
    });
    const finger = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 9, itemId: charmId, slot: "ring1" });
    const lucky = missionLoot({
      events: [charm, finger],
      personId: "Held1",
      day: "2026-11-21",
      stage: 20,
      won: true,
      keyed: true,
      seed: goodSeed,
      nowMs: NOW,
    });
    expect(lucky.filter((item) => item.uniqueId === "laubwacht")).toHaveLength(1);
  });

  it("lässt Willkommen und Idle ohne Unique und kürzt auf elf Funde", () => {
    expect(welcomeItems("Held1", NOW).every((item) => item.uniqueId === undefined && item.quality <= 3)).toBe(true);
    const idle = rollIdle({
      personId: "Held1",
      fromMs: NOW,
      toMs: NOW + 20 * 3_600_000,
      level: 10,
      ilvl: 8,
      magicFindPercent: 50,
    });
    expect(idle.every((item) => item.uniqueId === undefined)).toBe(true);
    const welcome = welcomeEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW });
    const winSeed = hitSeed(20);
    expect(bossTrophy({ events: [welcome], personId: "Held1", stage: 20, won: true, keyed: true, seed: winSeed })?.uniqueId).toBe("laubwacht");

    const filler: LootItem[] = Array.from({ length: 11 }, (_, index) => ({
      itemId: newUlid(NOW + index),
      slot: "ring",
      ilvl: 1,
      quality: 0,
      bonus: { life: 1 },
    }));
    const capped = attachUnique(filler, bossTrophy({ events: [], personId: "Held1", stage: 20, won: true, keyed: true, seed: winSeed }), NOW);
    expect(capped).toHaveLength(11);
    expect(capped[10]?.uniqueId).toBe("laubwacht");
    expect(capped.filter((item) => item.itemId === filler[10]?.itemId)).toHaveLength(0);
    expect(attachUnique(filler.slice(0, 2), null, NOW)).toHaveLength(2);
  });

  it("ignoriert ein ungültiges Anlegen und zeigt den Fund in der Belohnung", () => {
    const found = drop(20);
    const booked = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW,
      stage: 20,
      won: true,
      durationS: 40,
      goldDelta: 10,
      keyUsed: true,
      loot: found,
    });
    const bogus = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 1, itemId: newUlid(NOW + 9), slot: "umhang" });
    expect(wornItems([booked, bogus], "Held1", 10).umhang).toBeNull();
    const real = found.find((item) => item.uniqueId === "laubwacht");
    const worn = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 2, itemId: real?.itemId ?? "", slot: "umhang" });
    expect(wornItems([booked, worn], "Held1", 10).umhang?.uniqueId).toBe("laubwacht");
    const greet = welcomeEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 6 });
    expect(rewardUniques([booked, greet], "Held1", 10).map((item) => item.uniqueId)).toEqual(["laubwacht"]);

    const jewelId = newUlid(NOW + 3);
    const held = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 4,
      stage: 60,
      won: true,
      durationS: 40,
      goldDelta: 10,
      keyUsed: true,
      loot: [{ itemId: jewelId, slot: "amulett", ilvl: 1, quality: 4, uniqueId: "sturmherz", bonus: { dmg: 8, life: 5, magicFind: 6 } }],
    });
    const neck = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 5, itemId: jewelId, slot: "amulett" });
    expect(rewardUniques([held, neck], "Held1", 1).some((item) => item.uniqueId === "sturmherz")).toBe(true);
    // Legacy quality:4 Unique wird kompatibel auf quality:5 angehoben
    expect(inventory([held], "Held1")[0]?.quality).toBe(5);
    expect(inventory([held], "Held2")).toHaveLength(0);

    // Blockchance wirkt nur, wenn ein Schild getragen wird; mit Schild zählen alle Block-Boni mit
    const ringWithBlock: LootItem = { itemId: newUlid(NOW + 10), slot: "ring", ilvl: 10, quality: 1, bonus: { dmg: 5, block: 6 } };
    const shield: LootItem = { itemId: newUlid(NOW + 11), slot: "schild", ilvl: 10, quality: 0, bonus: { block: 12 } };
    expect(bonusRawFromGear([ringWithBlock], 10).block).toBe(0);
    expect(bonusRawFromGear([ringWithBlock, shield], 10).block).toBe(18);

    // uniqueId bei quality <= 3 bleibt ungültig
    const bogusUnique = { ilvl: 10, itemId: newUlid(NOW + 6), quality: 3, slot: "umhang", uniqueId: "laubwacht", bonus: { life: 8, dmg: 4 } };
    const body = JSON.stringify({
      id: newUlid(NOW + 7),
      personId: "Held1",
      deviceId: DEVICE,
      createdAt: "2026-11-21T08:00:00Z",
      localDate: "2026-11-21",
      schemaVersion: 1,
      type: "MissionCompleted",
      payload: { missionId: "w20", stage: 20, stars: 1, won: true, durationS: 40, rulesVersion: 2, goldDelta: 10, keyUsed: true, loot: [bogusUnique] },
    });
    expect(parseEventJson(body)).toBeNull();
  });

  it("lässt Welt-Uniques gebietsunabhängig mit Stufen-Skalierung und ring-drop schlüssellos zu", () => {
    const seenWorld = new Map<string, number>();
    for (let seed = 1; seed <= 12_000; seed += 1) {
      const trophy = bossTrophy({ events: [], personId: "Held1", stage: 5, won: true, keyed: true, seed });
      if (trophy !== null && WORLD_UNIQUES.some((u) => u.uniqueId === trophy.uniqueId) && !seenWorld.has(trophy.uniqueId)) {
        seenWorld.set(trophy.uniqueId, seed);
      }
      if (seenWorld.size === WORLD_UNIQUES.length) {
        break;
      }
    }
    expect([...seenWorld.keys()].sort()).toEqual(["donnerkeil", "glutherz", "seelenfinder", "spiegelbollwerk", "zeitgreifer"]);

    const dSeed = seenWorld.get("donnerkeil") ?? 1;
    const trainedHero = Array.from({ length: 20 }, (_, idx) => {
      const ms = NOW - (idx + 1) * 86_400_000;
      const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(ms);
      return exerciseEvent({
        personId: "Held1",
        deviceId: DEVICE,
        nowMs: ms,
        localDate,
        exercise: "PUSHUP",
        amount: 200,
      });
    });
    const heroLv = projectPerson("Held1", trainedHero, "2026-12-07").level;
    expect(heroLv).toBeGreaterThanOrEqual(monsterLevel(5));
    const droppedLoot = missionLoot({ events: trainedHero, personId: "Held1", day: "2026-12-07", stage: 5, won: true, keyed: true, seed: dSeed, nowMs: NOW });
    const droppedHammer = droppedLoot.find((it) => it.uniqueId === "donnerkeil");
    expect(droppedHammer?.ilvl).toBe(monsterLevel(5));

    // Seelenfinder: leeres bonus: {} als Unique gültig, nicht aufwertbar
    const seelenItem: LootItem = {
      itemId: newUlid(NOW + 20),
      slot: "ring",
      ilvl: 12,
      quality: 5,
      uniqueId: "seelenfinder",
      bonus: {},
    };
    const ringOwnEv = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 21,
      stage: 12,
      won: true,
      durationS: 30,
      goldDelta: 20,
      keyUsed: true,
      loot: [seelenItem],
    });
    expect(parseEventJson(canonicalEventJson(ringOwnEv))).not.toBeNull();
    expect(planLevelUpgrade(seelenItem, 30, 12)).toBeNull();
    expect(planLevelStepUpgrade(seelenItem, 30, 12)).toBeNull();
    expect(planRarityUpgrade(seelenItem, 12, 1)).toBeNull();

    // schlüsselloser Seelenfinder-Drop zählt weder für Etappenfortschritt noch als Schlüssel-Truhenbeute
    const bonusItem = rollRingBonusItem({ boss: false, magicFindPercent: 0, ilvl: 10, seed: 42, nowMs: NOW + 22 });
    const ringDropEv = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 23,
      stage: 5,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: RING_DROP_MISSION_ID,
      loot: [bonusItem],
    });
    expect(parseEventJson(canonicalEventJson(ringDropEv))).not.toBeNull();
    expect(wonStage([ringDropEv], "Held1")).toBe(0);
    expect(stageOf([ringDropEv], "Held1")).toBe(1);
    expect(foundLoot([ringDropEv], "Held1", new Set())).toEqual([]);
  });
});
