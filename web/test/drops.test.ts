import { describe, expect, it } from "vitest";
import { canonicalEventJson, parseEventJson, type GameEvent } from "../src/engine";
import { heldHtml, personLook } from "../src/bilderbuch/figure-model";
import { gearSlots } from "../src/bilderbuch/gear/wear";
import { gearTheme, itemArt } from "../src/bilderbuch/gear/art";
import { areaById, monsterLevel, tierForLevel } from "../src/game/areas";
import { LOOT_SLOTS } from "../src/engine/types";
import { BONUS_KEYS, skillIdFromBonusKey, type BonusName } from "../src/game/bonus-keys";
import { DOUBLE_ROLL_CHANCE, DROP_CELLS, chestCount, chestPlan, dropWeights, eligibleSkillAffixIds, fullHours, mobDropCounts, mobDropCountsForSeed, mobDropSlotsForSeed, rollAffixTier, rollBoughtChest, rollChest, rollDrop, rollFamilyBossLoot, rollFullSet, rollIdle, rollPiece, rollRingBonusItem, tierSpan, welcomeItems } from "../src/game/drops";
import { SKILLS, SKILL_TIERS, skillById } from "../src/game/skills";
import { fightStep, mulberry32, startFight } from "../src/game/fight";
import { fightStepLoadout } from "../src/game/fight-skills";
import { AREA_BOSS_EXTRA, boostHero, goldLoss, goldReplayWin, heroStats } from "../src/game/hero";
import { idleOffer } from "../src/game/idle";
import { itemStyleIndex, weaponDamageRange } from "../src/game/weapons";
import { keysOf, stageOf } from "../src/game/project-game";
import { activeBonus, bonusFromGear, buyChestLoot, inventory, itemLevelScale, wornItems, wornPieces, hasWelcome, idleLootFor, missionLoot } from "../src/game/worn";
import { affixLines, compareArrow, equipTarget, slotLabel } from "../src/ui/gear-screen-model";
import { exerciseEvent, idleEvent, itemEvent, missionEvent, welcomeEvent } from "../src/ui/journal";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const HOUR = 3_600_000;

describe("Bonus sitzt außerhalb der eingefrorenen Kampfmathe", () => {
  it("lässt heroStats bei Bonus 0 unverändert und hebt Schaden und Leben danach an", () => {
    const hero = heroStats({
      level: 10,
      attributes: { STR: { total: 14 }, DEX: { total: 14 }, DEF: { total: 14 }, END: { total: 14 } },
    });
    const plain = boostHero(hero, { dmg: 0, life: 0 });
    expect(plain.damage).toBe(hero.damage);
    expect(plain.life).toBe(hero.life);
    expect(AREA_BOSS_EXTRA).toBe(1.22);
    const geared = boostHero(hero, { dmg: 25, life: 25 });
    expect(geared.damage).toBeCloseTo(hero.damage * 1.25);
    expect(geared.life).toBeCloseTo(hero.life * 1.25);
  });
});

describe("Droptabelle", () => {
  it("trifft die 6-Stufen-Tabelle (60/25/10/4,5/0,4/0,1 %) und streng fallende Affix-Gewichte", () => {
    const normalTotals = [0, 0, 0, 0, 0, 0];
    const bossTotals = [0, 0, 0, 0, 0, 0];
    const idleTotals = [0, 0, 0, 0, 0, 0];
    const wNormal = dropWeights(false, 0);
    const wBoss = dropWeights(true, 0);
    const wIdle = dropWeights("idle", 0);
    expect(wNormal.reduce((sum, v) => sum + v, 0)).toBe(10000);
    expect(wBoss.reduce((sum, v) => sum + v, 0)).toBe(10000);
    expect(wIdle.reduce((sum, v) => sum + v, 0)).toBe(10000);
    DROP_CELLS.forEach((cell, idx) => {
      normalTotals[cell.quality] = (normalTotals[cell.quality] ?? 0) + (wNormal[idx] ?? 0);
      bossTotals[cell.quality] = (bossTotals[cell.quality] ?? 0) + (wBoss[idx] ?? 0);
      idleTotals[cell.quality] = (idleTotals[cell.quality] ?? 0) + (wIdle[idx] ?? 0);
    });
    expect(normalTotals).toEqual([6000, 2500, 1000, 450, 40, 10]);
    expect(bossTotals).toEqual([4500, 3000, 1500, 800, 160, 40]);
    expect(idleTotals).toEqual([7500, 1800, 500, 180, 17, 3]);
    // Innerhalb jeder Seltenheitsstufe gilt: mehr Affixe = seltener, Idle <= normal aktiv
    for (let q = 1; q <= 5; q += 1) {
      const cells = DROP_CELLS.filter((c) => c.quality === q);
      for (let i = 1; i < cells.length; i += 1) {
        const cur = cells[i];
        const prev = cells[i - 1];
        if (cur && prev) {
          expect(cur.n).toBeGreaterThan(prev.n);
          expect(cur.normal).toBeLessThan(prev.normal);
          expect(cur.boss).toBeLessThan(prev.boss);
          expect(cur.idle).toBeLessThan(prev.idle);
        }
      }
    }
    expect((idleTotals[4] ?? 0) + (idleTotals[5] ?? 0)).toBeLessThan((normalTotals[4] ?? 0) + (normalTotals[5] ?? 0));
    for (const mode of [false, true, "idle"] as const) {
      for (const mf of [0, 25, 50]) {
        const weights = dropWeights(mode, mf);
        expect(weights.reduce((sum, value) => sum + value, 0)).toBe(10000);
      }
    }
    expect(dropWeights("idle", 100)[13]).toBeLessThan(dropWeights(false, 100)[13] ?? 0);
    const squeezed = dropWeights(true, 800);
    expect(squeezed[0]).toBe(0);
    expect(squeezed.reduce((sum, value) => sum + value, 0)).toBe(10000);
  });

  it("landet bei einer Million Würfen je Zelle innerhalb von 10 Prozent", () => {
    for (const boss of [false, true]) {
      for (const mf of [0, 25, 50]) {
        const counts = new Map<string, number>();
        for (let seed = 1; seed <= 1_000_000; seed += 1) {
          const cell = rollDrop(mulberry32(seed + (boss ? 2_000_000 : 0) + mf * 10_000), boss, mf);
          const key = `${cell.quality}:${cell.n}`;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        dropWeights(boss, mf).forEach((weight, index) => {
          const cell = DROP_CELLS[index];
          if (cell === undefined || weight === 0) {
            return;
          }
          const count = counts.get(`${cell.quality}:${cell.n}`) ?? 0;
          const expected = (weight / 10000) * 1_000_000;
          const room = Math.max(expected * 0.1, 3 * Math.sqrt(expected));
          expect(Math.abs(count - expected), `${boss} ${mf} ${cell.quality}/${cell.n}`).toBeLessThanOrEqual(room);
        });
      }
    }
  }, 60_000);
});

describe("Truhe, Idle und Willkommen", () => {
  it("trifft die Fundzahlen 1 bis 5 auf 10 Prozent", () => {
    const counts = Array.from({ length: 12 }, () => 0);
    for (let seed = 1; seed <= 1_000_000; seed += 1) {
      const count = chestCount(mulberry32(seed));
      counts[count] = (counts[count] ?? 0) + 1;
    }
    const share: Record<number, number> = { 1: 0.344, 2: 0.375, 3: 0.197, 4: 0.066, 5: 0.015 };
    for (const [label, expected] of Object.entries(share)) {
      const count = counts[Number(label)] ?? 0;
      expect(Math.abs(count / 1_000_000 - expected) / expected).toBeLessThanOrEqual(0.1);
    }
    expect(counts.reduce((sum, count, index) => sum + count * index, 0) / 1_000_000).toBeCloseTo(2.04, 2);
    for (let s = 1; s <= 200; s += 1) {
      const perMob = mobDropCountsForSeed(s);
      expect(perMob).toHaveLength(9);
      expect(perMob.reduce((sum, n) => sum + n, 0)).toBe(chestPlan(mulberry32(s), true).length);
      expect(mobDropCounts(mulberry32(s))).toEqual(perMob);
    }
  }, 60_000);

  it("schreibt nur bei Sieg mit Schlüssel und bleibt für das Relay gültig", () => {
    expect(rollChest({ won: false, keyed: true, boss: false, magicFindPercent: 0, level: 1, ilvl: 1, seed: 1, nowMs: 1_700_000_000_000 })).toEqual([]);
    expect(rollChest({ won: true, keyed: false, boss: false, magicFindPercent: 0, level: 1, ilvl: 1, seed: 1, nowMs: 1_700_000_000_000 })).toEqual([]);
    const boss = areaById(1)?.boss ?? 20;
    const loot = missionLoot({
      events: [],
      personId: "Held1",
      day: "2026-11-21",
      stage: boss,
      won: true,
      keyed: true,
      seed: 7,
      nowMs: Date.parse("2026-11-21T08:00:00Z"),
    });
    expect(loot.length).toBeGreaterThan(0);
    expect(loot.length).toBeLessThanOrEqual(11);
    const event = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: Date.parse("2026-11-21T08:00:00Z"),
      stage: boss,
      won: true,
      durationS: 40,
      goldDelta: 10,
      keyUsed: true,
      loot,
    });
    expect(parseEventJson(canonicalEventJson(event))?.payload).toEqual(event.payload);
    const lost = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: Date.parse("2026-11-21T09:00:00Z"),
      stage: 1,
      won: false,
      durationS: 40,
      goldDelta: 0,
      keyUsed: false,
    });
    expect(lost.payload).toMatchObject({ rulesVersion: 2, loot: [], won: false });
  });

  it("findet im Beutel seltener (~5,9 % mit 36h-Pity) und lässt Magic Find die Zahl nicht ändern", () => {
    const from = Date.parse("2026-11-01T00:00:00Z");
    const to = from + 1_000_000 * HOUR;
    const plain = rollIdle({ personId: "Held1", fromMs: from, toMs: to, level: 10, ilvl: 8, magicFindPercent: 0 });
    const mid = rollIdle({ personId: "Held1", fromMs: from, toMs: to, level: 10, ilvl: 8, magicFindPercent: 25 });
    const high = rollIdle({ personId: "Held1", fromMs: from, toMs: to, level: 10, ilvl: 8, magicFindPercent: 50 });
    expect(plain.length).toBe(mid.length);
    expect(plain.length).toBe(high.length);
    const rate = plain.length / 1_000_000;
    expect(rate).toBeGreaterThan(0.052);
    expect(rate).toBeLessThan(0.068);
    expect(new Set(plain.map((item) => item.slot)).size).toBe(10);
    expect(plain.every((item) => item.quality <= 5 && item.uniqueId === undefined)).toBe(true);
    expect(fullHours(to, from)).toEqual([]);
    expect(fullHours(from, from + HOUR)).toEqual([from / HOUR]);
    expect(fullHours(from + 1, from + HOUR + 1)).toEqual([from / HOUR]);
    expect(fullHours(from + 1, from + HOUR - 1)).toEqual([]);
  }, 60_000);

  it("gibt drei graue Gegenstände und zählt die Willkommenstruhe nicht als Etappe", () => {
    const now = Date.parse("2026-11-21T08:00:00Z");
    const welcome = welcomeEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now });
    expect(hasWelcome([welcome], "Held1")).toBe(true);
    expect(welcome.payload).toMatchObject({ missionId: "welcome", won: true, keyUsed: false, goldDelta: 0, rulesVersion: 2 });
    if (welcome.payload.type !== "MissionCompleted") {
      throw new Error("Willkommen");
    }
    expect(welcome.payload.loot).toHaveLength(3);
    expect(welcome.payload.loot.every((item) => item.quality === 0 && Object.keys(item.bonus ?? {}).length === 1)).toBe(true);
    expect(parseEventJson(canonicalEventJson(welcome))?.payload).toEqual(welcome.payload);
    expect(welcomeItems("Held1", now)).toEqual(welcomeItems("Held1", now));
    expect(stageOf([welcome], "Held1")).toBe(1);
    const later = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: now + 86_400_000,
      stage: 4,
      won: true,
      durationS: 30,
      goldDelta: 10,
      keyUsed: false,
    });
    expect(stageOf([welcome, later], "Held1")).toBe(5);
    const spend = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: now,
      stage: 1,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: true,
      missionId: "welcome",
      loot: welcome.payload.loot,
    });
    const trained = [0, 1, 2].map((i) =>
      exerciseEvent({
        personId: "Held1",
        deviceId: DEVICE,
        exercise: "PUSHUP",
        amount: 10,
        localDate: "2026-11-20",
        nowMs: now - 3000 + i * 1000,
      }),
    );
    expect(keysOf(trained, "Held1")).toBe(1);
    expect(keysOf([...trained, spend], "Held1")).toBe(1);
    const offer = idleOffer([welcome, later], "Held1", 8, now + 2 * 86_400_000);
    expect(offer.fromMs).toBe(Date.parse(later.createdAt));
    expect(idleLootFor({ events: [], personId: "Held1", day: "2026-11-21", fromMs: now, toMs: now + 5 * HOUR, stage: 0 })).toEqual([]);
    const idle = idleEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: now + 5 * HOUR,
      fromMs: now,
      goldDelta: 3,
      loot: idleLootFor({ events: [], personId: "Held1", day: "2026-11-21", fromMs: now, toMs: now + 5 * HOUR, stage: 1 }),
    });
    expect(parseEventJson(canonicalEventJson(idle))?.payload).toEqual(idle.payload);
  });
});

describe("Anlegen und Werte", () => {
  it("löst die Hände auf, ignoriert Ungültiges und deckelt die Summe", () => {
    const now = Date.parse("2026-11-21T08:00:00Z");
    const sword = rollPiece(1, "waffe", 0, 1, 5);
    const off = rollPiece(2, "waffe", 0, 1, 5);
    const two = rollPiece(3, "zweihand", 0, 1, 5);
    const shield = rollPiece(4, "schild", 0, 1, 5);
    const ring = rollPiece(5, "ring", 0, 1, 5);
    const cape = rollPiece(6, "umhang", 1, 2, 5);
    expect(two.bonus?.dmg).toBeGreaterThanOrEqual(2);
    expect(two.bonus?.dmg).toBeLessThanOrEqual(8);
    expect(shield.bonus?.block).toBeGreaterThanOrEqual(6);
    expect(shield.bonus?.block).toBeLessThanOrEqual(10);
    const loot = [sword, off, two, shield, ring, cape];
    const found = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: now,
      stage: 1,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: true,
      loot,
    });
    const equip = (id: string, slot: "waffe" | "nebenhand" | "ring1" | "ring2" | "umhang", at: number) =>
      itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + at, itemId: id, slot });
    const hands = wornItems(
      [found, equip(off.itemId, "nebenhand", 1), equip(two.itemId, "waffe", 2), equip(shield.itemId, "nebenhand", 3)],
      "Held1",
      10,
    );
    expect(hands.waffe).toBeNull();
    expect(hands.nebenhand?.itemId).toBe(shield.itemId);
    const back = wornItems([found, equip(two.itemId, "waffe", 1), equip(sword.itemId, "nebenhand", 2)], "Held1", 10);
    expect(back.waffe).toBeNull();
    expect(back.nebenhand?.itemId).toBe(sword.itemId);
    const rings = wornItems([found, equip(ring.itemId, "ring1", 1), equip(ring.itemId, "ring2", 2)], "Held1", 10);
    expect(rings.ring1).toBeNull();
    expect(rings.ring2?.itemId).toBe(ring.itemId);
    const ignored = wornItems(
      [found, equip(shield.itemId, "waffe", 1), itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 4, itemId: "01ARZ3NDEKTSV4RRFFQ69G5FAV", slot: "ring1" })],
      "Held1",
      10,
    );
    expect(ignored.waffe).toBeNull();
    expect(ignored.ring1).toBeNull();
    expect(wornItems([found, equip(cape.itemId, "umhang", 1)], "Held1", 4).umhang?.itemId).toBe(cape.itemId);
    expect(wornItems([found, equip(cape.itemId, "umhang", 1)], "Held1", 5).umhang?.itemId).toBe(cape.itemId);
    const idleOld: GameEvent = {
      ...idleEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 9 * HOUR, fromMs: now, goldDelta: 1 }),
      payload: { type: "IdleCollected", fromTs: "2026-11-21T00:00:00Z", toTs: "2026-11-21T05:00:00Z", rulesVersion: 1, goldDelta: 1, materials: {} },
    };
    const idleNew = idleEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: now + 10 * HOUR,
      fromMs: now,
      goldDelta: 1,
      loot: [sword],
    });
    expect(inventory([found, idleOld, idleNew, { ...found, personId: "Held2" }], "Held1").some((item) => item.itemId === sword.itemId)).toBe(true);
    const worn = wornItems([found, equip(sword.itemId, "waffe", 1), equip(shield.itemId, "nebenhand", 2)], "Held1", 10);
    const totals = activeBonus({ events: [found, equip(sword.itemId, "waffe", 1)], personId: "Held1", level: 10 });
    expect(totals.dmg).toBeGreaterThan(0);
    expect(activeBonus({ events: [found], personId: "Held1", level: 10 }).dmg).toBe(0);
    expect(wornPieces([found, equip(sword.itemId, "waffe", 1), equip(shield.itemId, "nebenhand", 2)], "Held1", 10).map((piece) => piece.slot)).toEqual(["waffe", "schild"]);
    expect(bonusFromGear([{ ...sword, bonus: undefined }], 10).dmg).toBe(0);
    expect(bonusFromGear([sword], 0).dmg).toBe(0);
    expect(bonusFromGear([{ ...sword, ilvl: 5, bonus: { dmg: 10 } }], 10).dmg).toBe(7.5);
    expect(bonusFromGear([{ ...sword, ilvl: 2, bonus: { dmg: 3 } }], 5).dmg).toBeCloseTo(2.4);
    expect(itemLevelScale(2, 5)).toBeCloseTo(0.8);
    expect(itemLevelScale(1, 5)).toBeCloseTo(11 / 15);
    expect(itemLevelScale(1, 99)).toBeCloseTo(11 / 109);
    expect(itemLevelScale(10, 10)).toBe(1);
    expect(itemLevelScale(20, 10)).toBe(1);
    expect(itemLevelScale(5, Number.POSITIVE_INFINITY)).toBe(1);
    expect(bonusFromGear([{ ...sword, ilvl: 20, bonus: { dmg: 10 } }], 10).dmg).toBe(10);
    expect(
      bonusFromGear(
        [
          { ...sword, ilvl: 10, bonus: { dmg: 25 } },
          { ...off, ilvl: 10, bonus: { dmg: 25 } },
        ],
        10,
      ).dmg,
    ).toBe(48.9);
    expect(bonusFromGear([{ ...ring, ilvl: 10, quality: 4, bonus: { dmg: 8, life: 8 }, uniqueId: "klingenRing" }], 10).dmg).toBe(8);
    expect(bonusFromGear([{ ...ring, quality: 6 as 4, bonus: { dmg: 8 } }], 10).dmg).toBe(0);
    expect(bonusFromGear([{ ...sword, ilvl: 10, quality: 1, bonus: { dmg: 2 } }], 10).dmg).toBe(0);
    expect(bonusFromGear([{ ...sword, ilvl: 10, quality: 2, bonus: { dmg: 3, life: 1, gold: 1 } }], 10).dmg).toBe(3);
    expect(bonusFromGear([{ ...sword, ilvl: 10, quality: 2, bonus: { dmg: 3, life: 1, gold: 1, dodge: 1 } }], 10).dmg).toBe(3);
    expect(bonusFromGear([{ ...sword, quality: 3, bonus: { dmg: 4, life: 2, gold: 2, critChance: 1, critDmg: 1, dodge: 1, hit: 1 } }], 10).dmg).toBe(0);
    expect(worn.nebenhand?.slot).toBe("schild");
    const figure = heldHtml("Held1", "frisch", personLook("Held1"), gearSlots(wornPieces([found, equip(sword.itemId, "waffe", 1)], "Held1", 10), "m", true));
    expect(figure).toContain('data-gear="waffe"');
  });

  it("zeigt den Pfeil am Hauptwert und lässt schlafende Werte schlafen", () => {
    const now = Date.parse("2026-11-21T08:00:00Z");
    const weak = { ...rollPiece(8, "waffe", 0, 1, 3), bonus: { dmg: 1 } };
    const strong = { ...rollPiece(9, "waffe", 0, 1, 3), bonus: { dmg: 4, gold: 3 } };
    let lesser = { ...rollPiece(17, "waffe", 0, 1, 3), bonus: { dmg: 1 } };
    const weakAvg = weaponDamageRange(weak, 10).avg;
    for (let probe = 17; probe < 500; probe += 1) {
      const candidate = { ...rollPiece(probe, "waffe", 0, 1, 3), bonus: { dmg: 1 } };
      if (
        candidate.itemId !== weak.itemId &&
        itemStyleIndex(candidate.itemId) === itemStyleIndex(weak.itemId) &&
        Math.abs(weaponDamageRange(candidate, 10).avg - weakAvg) < 0.05
      ) {
        lesser = candidate;
        break;
      }
    }
    const twin = { ...rollPiece(18, "waffe", 0, 1, 3), bonus: { dmg: 4, gold: 3 } };
    const two = rollPiece(10, "zweihand", 0, 1, 3);
    const shield = rollPiece(11, "schild", 0, 1, 3);
    const ring = rollPiece(12, "ring", 0, 1, 3);
    const other = rollPiece(13, "ring", 0, 1, 3);
    const plate = rollPiece(14, "ruestung", 0, 1, 3);
    const cloak = { ...rollPiece(15, "umhang", 1, 2, 3), bonus: { life: 2, dmg: 1 } };
    const gem = { ...rollPiece(16, "amulett", 1, 2, 3), bonus: { dmg: 2, life: 2 } };
    const found = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: now,
      stage: 1,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: true,
      loot: [weak, strong, lesser, twin, two, shield, ring, other, plate, cloak, gem],
    });
    const worn = wornItems([found, itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 1, itemId: weak.itemId, slot: "waffe" })], "Held1", 10);
    expect(compareArrow(strong, worn, 10)).toBe("up");
    expect(compareArrow({ ...strong, ilvl: 11 }, worn, 10)).toBe("up");
    expect(compareArrow(weak, wornItems([found], "Held1", 10), 10)).toBe("up");
    const bothHands = wornItems(
      [
        found,
        itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 1, itemId: strong.itemId, slot: "waffe" }),
        itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 2, itemId: weak.itemId, slot: "nebenhand" }),
      ],
      "Held1",
      10,
    );
    // P0-2: Dual-Wield vergleicht gegen die schwächere Hand (weak = dmg 1), daher ist lesser (dmg 1) neutral und dmg 0 klar schlechter
    expect(compareArrow(lesser, bothHands, 10)).toBeNull();
    expect(compareArrow({ ...lesser, bonus: { dmg: 0 } }, bothHands, 10)).toBe("down");
    expect(compareArrow(twin, bothHands, 10)).toBe("up");
    expect(affixLines(strong).find((line) => line.key === "gold")?.asleep).toBe(false);
    expect(affixLines(strong).find((line) => line.key === "dmg")?.asleep).toBe(false);
    expect(affixLines({ ...strong, bonus: { nochNicht: 2 } })[0]?.asleep).toBe(true);
    expect(slotLabel("ruestung")).toBe("Rüstung");
    expect(equipTarget(strong, worn, 10)).toBe("nebenhand");
    expect(equipTarget(weak, worn, 10)).toBeNull();
    const parked = wornItems(
      [found, itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 9, itemId: weak.itemId, slot: "nebenhand" })],
      "Held1",
      10,
    );
    expect(equipTarget(weak, parked, 10)).toBe("waffe");
    expect(equipTarget(weak, bothHands, 10)).toBeNull();
    expect(equipTarget(strong, wornItems([found], "Held1", 10), 10)).toBe("waffe");
    const filled = wornItems(
      [found, itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 1, itemId: weak.itemId, slot: "waffe" }), itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 2, itemId: strong.itemId, slot: "nebenhand" })],
      "Held1",
      10,
    );
    expect(equipTarget(weak, filled, 10)).toBeNull();
    expect(equipTarget(two, filled, 10)).toBe("waffe");
    expect(equipTarget(two, wornItems([found, itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 3, itemId: two.itemId, slot: "waffe" })], "Held1", 10), 10)).toBeNull();
    expect(equipTarget(shield, filled, 10)).toBe("nebenhand");
    expect(equipTarget(shield, wornItems([found, itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 4, itemId: shield.itemId, slot: "nebenhand" })], "Held1", 10), 10)).toBeNull();
    const empty = wornItems([found], "Held1", 10);
    expect(equipTarget(ring, empty, 10)).toBe("ring1");
    const oneRing = wornItems([found, itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 5, itemId: ring.itemId, slot: "ring1" })], "Held1", 10);
    expect(equipTarget(ring, oneRing, 10)).toBeNull();
    const both = wornItems(
      [found, itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 5, itemId: ring.itemId, slot: "ring1" }), itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 6, itemId: other.itemId, slot: "ring2" })],
      "Held1",
      10,
    );
    expect(equipTarget(ring, both, 10)).toBeNull();
    expect(equipTarget(other, both, 10)).toBeNull();
    expect(equipTarget(other, oneRing, 10)).toBe("ring2");
    const third = rollPiece(19, "ring", 0, 1, 3);
    expect(equipTarget(third, both, 10)).toBe("ring1");
    expect(equipTarget(plate, empty, 10)).toBe("ruestung");
    expect(equipTarget(plate, wornItems([found, itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 7, itemId: plate.itemId, slot: "ruestung" })], "Held1", 10), 10)).toBeNull();
    expect(compareArrow(cloak, empty, 10)).toBe("up");
    expect(compareArrow(gem, wornItems([found, itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 8, itemId: gem.itemId, slot: "amulett" })], "Held1", 10), 10)).toBeNull();
    const heavy = { ...shield, itemId: rollPiece(20, "schild", 0, 1, 3).itemId, bonus: { life: 4 } };
    const light = { ...shield, bonus: { life: 1 } };
    const warm = { ...cloak, bonus: { dmg: 3, life: 1 } };
    const cool = { ...cloak, itemId: rollPiece(21, "umhang", 1, 2, 3).itemId, bonus: { life: 1, dmg: 1 } };
    const manual = { ...empty, nebenhand: light, umhang: warm };
    expect(compareArrow(heavy, manual, 10)).toBe("up");
    expect(compareArrow(cool, manual, 10)).toBe("down");
  });
});

describe("Tier-Würfe und Blockchance", () => {
  it("ordnet Gegenstandsstufen den Gebietstiers zu und würfelt Werte im Tier-Rahmen", () => {
    expect(tierForLevel(1)).toBe(1);
    expect(tierForLevel(10)).toBe(1);
    expect(tierForLevel(11)).toBe(2);
    expect(tierForLevel(18)).toBe(2);
    expect(tierForLevel(19)).toBe(3);
    expect(tierForLevel(25)).toBe(3);
    expect(tierForLevel(26)).toBe(4);

    // T1-Teile bleiben im T1-Rahmen, Schilde haben immer Blockchance
    const t1MainValues = new Set<number>();
    const t1ShieldBlocks = new Set<number>();
    for (let seed = 1; seed <= 400; seed += 1) {
      const sword = rollPiece(seed, "waffe", 0, 1, 8);
      const dmg = sword.bonus?.dmg ?? 0;
      const [minMain, maxMain] = tierSpan(1, "dmg", true);
      expect(dmg).toBeGreaterThanOrEqual(minMain);
      expect(dmg).toBeLessThanOrEqual(maxMain);
      t1MainValues.add(dmg);

      const shield = rollPiece(seed, "schild", 1, 2, 8);
      const block = shield.bonus?.block ?? 0;
      const [minBlk, maxBlk] = tierSpan(1, "block", true);
      expect(block).toBeGreaterThanOrEqual(minBlk);
      expect(block).toBeLessThanOrEqual(maxBlk);
      t1ShieldBlocks.add(block);
    }
    expect(t1MainValues.size).toBeGreaterThanOrEqual(3);
    expect(t1ShieldBlocks.size).toBeGreaterThanOrEqual(4);
  });

  it("lässt T2-Epics gemischte T2- und T1-Eigenschaften würfeln und steigert die Mittelwerte je Tier", () => {
    let mixedCount = 0;
    let t1Sum = 0;
    let t2Sum = 0;
    let t3Sum = 0;
    for (let seed = 1; seed <= 1000; seed += 1) {
      const t1 = rollPiece(seed, "waffe", 3, 5, 10);
      const t2 = rollPiece(seed, "waffe", 3, 5, 15);
      const t3 = rollPiece(seed, "waffe", 3, 5, 22);
      t1Sum += Object.values(t1.bonus ?? {}).reduce((a, b) => a + b, 0);
      t2Sum += Object.values(t2.bonus ?? {}).reduce((a, b) => a + b, 0);
      t3Sum += Object.values(t3.bonus ?? {}).reduce((a, b) => a + b, 0);

      // Prüfe ob ein T2-Epic (5 Eigenschaften) gleichzeitig klare T1-Rolls (1..2) und klare T2-Rolls (4..5) auf Nebenwerten hat
      const sideVals = Object.entries(t2.bonus ?? {})
        .filter(([k]) => k !== "dmg" && k !== "magicFind" && k !== "block")
        .map(([, v]) => v);
      if (sideVals.some((v) => v <= 2) && sideVals.some((v) => v >= 4)) {
        mixedCount += 1;
      }
    }
    expect(mixedCount).toBeGreaterThan(150);
    expect(t2Sum / 1000).toBeGreaterThan(t1Sum / 1000 + 4);
    expect(t3Sum / 1000).toBeGreaterThan(t2Sum / 1000 + 4);

    // T2-Teile (n = 1) haben garantiert immer eine T2-Eigenschaft (nie nur T1)
    for (let seed = 1; seed <= 200; seed += 1) {
      const t2Sword = rollPiece(seed, "waffe", 0, 1, 15);
      const [minT2, maxT2] = tierSpan(2, "dmg", true);
      expect(t2Sword.bonus?.dmg).toBeGreaterThanOrEqual(minT2);
      expect(t2Sword.bonus?.dmg).toBeLessThanOrEqual(maxT2);
    }

    // T2-Epics mit 5 Eigenschaften können sowohl gemischt (T2+T1) als auch komplett T2 würfeln
    let allT2Count = 0;
    for (let seed = 1; seed <= 1000; seed += 1) {
      const t2Epic = rollPiece(seed, "waffe", 3, 5, 15);
      const entries = Object.entries(t2Epic.bonus ?? {});
      const allInT2 = entries.every(([k, v]) => {
        const [min] = tierSpan(2, k, k === "dmg");
        return v >= min;
      });
      if (allInT2) {
        allT2Count += 1;
      }
      // Mindestens eine Eigenschaft liegt garantiert im T2-Bereich
      expect(entries.some(([k, v]) => v >= tierSpan(2, k, k === "dmg")[0])).toBe(true);
    }
    expect(allT2Count).toBeGreaterThan(50);

    // Niederlage bleibt auf jeder Etappe strikt unter dem Wiederholungssieg
    for (let stage = 1; stage <= 60; stage += 1) {
      expect(goldLoss(stage, 0)).toBe(0);
      expect(goldLoss(stage, 9)).toBeLessThan(goldReplayWin(stage));
    }

    // T2-Affix-Tier-Verteilung bevorzugt T2 (~65 %) mit spürbarem T1-Anteil (~35 %)
    let t2Picked = 0;
    const rng = mulberry32(42);
    for (let i = 0; i < 4000; i += 1) {
      if (rollAffixTier(2, rng) === 2) {
        t2Picked += 1;
      }
    }
    expect(t2Picked / 4000).toBeGreaterThan(0.58);
    expect(t2Picked / 4000).toBeLessThan(0.72);
  });

  it("lässt volle Sätze mit Seltenheit monoton wachsen und würfelt Blockchance im Kampf", () => {
    const avgDmg: number[] = [];
    const avgBlock: number[] = [];
    for (const quality of [0, 1, 2, 3] as const) {
      let dmg = 0;
      let block = 0;
      for (let seed = 1; seed <= 2000; seed += 1) {
        const bonus = bonusFromGear(rollFullSet(quality, mulberry32(seed + quality * 100_000), 10), 10);
        dmg += bonus.dmg;
        block += bonus.block;
      }
      avgDmg.push(dmg / 2000);
      avgBlock.push(block / 2000);
    }
    expect(avgDmg[1]).toBeGreaterThan(avgDmg[0] ?? 0);
    expect(avgDmg[2]).toBeGreaterThan(avgDmg[1] ?? 0);
    expect(avgDmg[3]).toBeGreaterThan(avgDmg[2] ?? 0);
    expect(avgBlock[0]).toBeGreaterThanOrEqual(6);
    expect(avgBlock[3]).toBeGreaterThan(avgBlock[0] ?? 0);

    // Im Kampf löst Blockchance sowohl im Standardkampf als auch im Loadout-Kampf "block"-Floats aus
    const base = heroStats({
      level: 5,
      attributes: { STR: { total: 10 }, DEX: { total: 5 }, DEF: { total: 10 }, END: { total: 15 } },
    });
    const blocker = boostHero(base, { dmg: 0, life: 0, block: 50 });
    expect(blocker.block).toBe(0.5);
    let state = startFight(blocker, 1, false);
    const rng = mulberry32(7);
    let blocks = 0;
    for (let tick = 0; tick < 800 && state.phase !== "won" && state.phase !== "lost"; tick += 1) {
      const step = fightStep(state, 0.05, { skill1: false, skill2: false, auto: false }, rng);
      state = step.state;
      blocks += step.floats.filter((f) => f.kind === "block").length;
    }
    expect(blocks).toBeGreaterThan(0);

    let skillState = startFight(blocker, 1, false);
    const rng2 = mulberry32(7);
    let skillBlocks = 0;
    for (let tick = 0; tick < 800 && skillState.phase !== "won" && skillState.phase !== "lost"; tick += 1) {
      const step = fightStepLoadout(skillState, 0.05, { auto: false, slots: ["wirbel", "ruhepol", null, null] }, rng2);
      skillState = step.state;
      skillBlocks += step.floats.filter((f) => f.kind === "block").length;
    }
    expect(skillBlocks).toBeGreaterThan(0);
  });

  it("liefert je Welle die exakt zu rollChest passenden neutralen Item-Vorschauen (Variante 2 ohne Seltenheit)", () => {
    for (const boss of [false, true]) {
      for (const seed of [1, 7, 42, 1337, 98765]) {
        const mf = boss ? 35 : 0;
        const previews = mobDropSlotsForSeed({ seed, boss, magicFindPercent: mf, level: 12, ilvl: 10 });
        const counts = mobDropCountsForSeed(seed);
        expect(previews).toHaveLength(9);
        expect(previews.map((list) => list.length)).toEqual(counts);
        const flat = previews.flat();
        const rolled = rollChest({ won: true, keyed: true, boss, magicFindPercent: mf, level: 12, ilvl: 10, seed, nowMs: 1 });
        expect(flat).toEqual(rolled.map((item) => ({ slot: item.slot, ilvl: item.ilvl })));
        for (const p of flat) {
          expect(Object.keys(p).sort()).toEqual(["ilvl", "slot"]);
        }
      }
    }
  });

  it("würfelt ab Blau (n >= 3) selten Doppel-Rolls ohne Block und summiert sie sauber", () => {
    expect(DOUBLE_ROLL_CHANCE).toBe(0.06);

    // Weiß, Grün sowie Blau mit n = 2 haben niemals Doppel-Rolls
    for (const [quality, n] of [
      [0, 1],
      [1, 2],
      [1, 3],
      [2, 2],
    ] as const) {
      for (let seed = 1; seed <= 300; seed += 1) {
        const piece = rollPiece(seed, "waffe", quality, n, 35);
        expect(Object.keys(piece.bonus ?? {})).toHaveLength(n);
      }
    }

    // Blau (n = 3), Gelb (n = 4), Episch (n = 5) und Legendär (n = 6) zeigen seltene Doppel-Rolls über Einzel-Max
    const tier35 = tierForLevel(35);
    let blueDoubles = 0;
    let epicDoubles = 0;
    let epicOverSingleMax = 0;
    for (let seed = 1; seed <= 1200; seed += 1) {
      const blue3 = rollPiece(seed, "ring", 2, 3, 35);
      if (Object.keys(blue3.bonus ?? {}).length < 3) {
        blueDoubles += 1;
      }
      const epic5 = rollPiece(seed, "waffe", 4, 5, 35);
      const keys = Object.keys(epic5.bonus ?? {});
      if (keys.length < 5) {
        epicDoubles += 1;
        const dmgVal = epic5.bonus?.dmg ?? 0;
        if (dmgVal > tierSpan(tier35, "dmg", true)[1]) {
          epicOverSingleMax += 1;
        }
      }
    }
    expect(blueDoubles).toBeGreaterThan(20);
    expect(blueDoubles).toBeLessThan(200);
    expect(epicDoubles).toBeGreaterThanOrEqual(120);
    expect(epicDoubles).toBeLessThanOrEqual(420);
    expect(epicOverSingleMax).toBeGreaterThan(0);

    // Schild-Blockchance würfelt niemals doppelt und überschreitet nie T-Max + Qualitätsbonus
    const [, maxBlk] = tierSpan(tier35, "block", true);
    for (let seed = 1; seed <= 600; seed += 1) {
      for (const quality of [2, 3, 4, 5] as const) {
        const n = quality >= 4 ? 5 : 4;
        const shield = rollPiece(seed * 13 + quality, "schild", quality, n, 35);
        expect(shield.bonus?.block ?? 0).toBeLessThanOrEqual(maxBlk + (quality - 1));
      }
    }

    // Alle Slots (inkl. Zweihand Lv. 99) bleiben Relay-valide (1..100, <= Cap) und werden von bonusFromGear akzeptiert
    const now = Date.parse("2026-12-10T08:00:00Z");
    for (const slot of LOOT_SLOTS) {
      for (const quality of [2, 3, 4, 5] as const) {
        const n = quality === 2 ? 3 : quality === 3 ? 4 : quality === 4 ? 5 : 6;
        for (let seed = 1; seed <= 120; seed += 1) {
          const item = rollPiece(seed * 29 + quality, slot, quality, n, 99);
          for (const [k, v] of Object.entries(item.bonus ?? {})) {
            expect(v).toBeGreaterThanOrEqual(1);
            expect(v).toBeLessThanOrEqual(100);
            if (skillIdFromBonusKey(k) === null) {
              const cap = BONUS_KEYS[k as BonusName]?.cap;
              if (cap !== null && cap !== undefined) {
                expect(v).toBeLessThanOrEqual(cap);
              }
            }
          }
          const ev = missionEvent({
            personId: "Held1",
            deviceId: DEVICE,
            nowMs: now + seed,
            stage: 99,
            won: true,
            durationS: 30,
            goldDelta: 10,
            keyUsed: true,
            loot: [item],
          });
          expect(parseEventJson(canonicalEventJson(ev))?.payload).toEqual(ev.payload);
          const gearTotals = bonusFromGear([item], 99);
          const totalStats = Object.values(gearTotals).reduce((a, b) => a + b, 0);
          expect(totalStats).toBeGreaterThan(0);
        }
      }
    }
  });

  it("würfelt +Skill-Affixe ausschließlich aus bereits erreichbaren Skillbäumen je Item-Stufe (ilvl)", () => {
    expect(eligibleSkillAffixIds(1)).toHaveLength(12);
    expect(eligibleSkillAffixIds(7)).toHaveLength(12);
    expect(eligibleSkillAffixIds(8)).toHaveLength(24);
    expect(eligibleSkillAffixIds(17)).toHaveLength(24);
    expect(eligibleSkillAffixIds(18)).toHaveLength(36);
    expect(eligibleSkillAffixIds(31)).toHaveLength(36);
    expect(eligibleSkillAffixIds(32)).toHaveLength(48);
    expect(eligibleSkillAffixIds(49)).toHaveLength(48);
    expect(eligibleSkillAffixIds(50)).toHaveLength(SKILLS.length);
    expect(eligibleSkillAffixIds(99)).toHaveLength(SKILLS.length);

    for (const ilvl of [5, 12, 25, 40]) {
      let seenSkills = 0;
      for (let seed = 1; seed <= 600; seed += 1) {
        const items = [
          rollPiece(seed * 7 + ilvl, "waffe", 3, 4, ilvl),
          rollFamilyBossLoot({ ilvl, seed: seed * 19 + ilvl, nowMs: 1_700_000_000_000 + seed }),
        ];
        for (const item of items) {
          for (const key of Object.keys(item.bonus ?? {})) {
            const skillId = skillIdFromBonusKey(key);
            if (skillId === null) continue;
            seenSkills += 1;
            const def = skillById(skillId);
            expect(def).toBeDefined();
            expect(SKILL_TIERS[def!.tier].minLevel, `ilvl=${ilvl} darf ${skillId} (Tier ${def!.tier}) nicht rollen`).toBeLessThanOrEqual(ilvl);
          }
        }
      }
      expect(seenSkills).toBeGreaterThan(20);
    }
  });

  it("lässt Gebiet-2+-Beute (aktiv, idle, Gold-Truhe) auch bei niedrigem Heldenlevel mit Gebiets-ilvl & Gebiets-Optik droppen", () => {
    const day = "2026-12-12";
    const now = Date.parse(`${day}T10:00:00Z`);
    for (const [areaId, stage] of [
      [2, 21],
      [3, 41],
      [4, 61],
    ] as const) {
      const expectedIlvl = monsterLevel(stage);
      const missionItems = missionLoot({
        events: [],
        personId: "Held1",
        day,
        stage,
        won: true,
        keyed: true,
        seed: 17 + areaId,
        nowMs: now,
      });
      expect(missionItems.length).toBeGreaterThanOrEqual(1);
      for (const item of missionItems) {
        expect(item.ilvl).toBe(expectedIlvl);
        expect(tierForLevel(item.ilvl)).toBe(areaId);
        expect(gearTheme(item.ilvl)).toBe(areaId);
      }

      const idleItems = idleLootFor({
        events: [],
        personId: "Held1",
        day,
        fromMs: now - 36 * HOUR,
        toMs: now,
        stage,
      });
      expect(idleItems.length).toBeGreaterThanOrEqual(1);
      for (const item of idleItems) {
        expect(item.ilvl).toBe(expectedIlvl);
        expect(tierForLevel(item.ilvl)).toBe(areaId);
        expect(gearTheme(item.ilvl)).toBe(areaId);
      }

      const boughtItems = buyChestLoot({
        events: [],
        personId: "Held1",
        day,
        stage,
        seed: 99 + areaId,
        nowMs: now,
      });
      expect(boughtItems.length).toBeGreaterThanOrEqual(1);
      for (const item of boughtItems) {
        expect(item.ilvl).toBe(expectedIlvl);
        expect(tierForLevel(item.ilvl)).toBe(areaId);
        expect(gearTheme(item.ilvl)).toBe(areaId);
      }
    }

    const coastWeapon = itemArt({ slot: "waffe", ilvl: monsterLevel(21), quality: 1 }, "m");
    expect(coastWeapon.kachel).toContain("#4fb3b0");
    expect(coastWeapon.figur).toContain("#4fb3b0");

    // Skill-Affix-Schutz bleibt auf Heldenstufe (level = 7 -> nur Tier 1) trotz ilvl = 25 (Gebiet 3)
    const allowedAt7 = new Set<string>(eligibleSkillAffixIds(7));
    let seenSkills = 0;
    for (let seed = 1; seed <= 400; seed += 1) {
      const items = [
        ...rollChest({ won: true, keyed: true, boss: true, magicFindPercent: 200, level: 7, ilvl: 25, seed, nowMs: now + seed }),
        ...rollBoughtChest({ magicFindPercent: 200, level: 7, ilvl: 25, seed: seed + 1000, nowMs: now + seed }),
        rollRingBonusItem({ boss: true, magicFindPercent: 200, level: 7, ilvl: 25, seed: seed + 2000, nowMs: now + seed }),
      ];
      for (const item of items) {
        expect(item.ilvl).toBe(25);
        for (const key of Object.keys(item.bonus ?? {})) {
          const skillId = skillIdFromBonusKey(key);
          if (skillId === null) continue;
          seenSkills += 1;
          expect(allowedAt7.has(skillId)).toBe(true);
        }
      }
    }
    const idleSkillItems = rollIdle({
      personId: "Held1",
      fromMs: now - 500 * HOUR,
      toMs: now,
      level: 7,
      ilvl: 25,
      magicFindPercent: 200,
    });
    expect(idleSkillItems.length).toBeGreaterThan(0);
    for (const item of idleSkillItems) {
      expect(item.ilvl).toBe(25);
      for (const key of Object.keys(item.bonus ?? {})) {
        const skillId = skillIdFromBonusKey(key);
        if (skillId === null) continue;
        seenSkills += 1;
        expect(allowedAt7.has(skillId)).toBe(true);
      }
    }
    expect(seenSkills).toBeGreaterThan(10);

    // Synchronität von mobDropSlotsForSeed mit rollChest bei Gebiet 2 (ilvl = 11) und Heldenlevel 7
    for (const seed of [3, 19, 77]) {
      const previewWaves = mobDropSlotsForSeed({
        seed,
        boss: false,
        magicFindPercent: 0,
        level: 7,
        ilvl: monsterLevel(21),
      });
      const flatPreview = previewWaves.flat();
      const chestItems = rollChest({
        won: true,
        keyed: true,
        boss: false,
        magicFindPercent: 0,
        level: 7,
        ilvl: monsterLevel(21),
        seed,
        nowMs: 1,
      });
      expect(flatPreview.map((entry) => ({ slot: entry.slot, ilvl: entry.ilvl }))).toEqual(
        chestItems.map((entry) => ({ slot: entry.slot, ilvl: entry.ilvl })),
      );
      for (const entry of flatPreview) {
        expect(entry.ilvl).toBe(11);
      }
    }
  });
});
