import { describe, expect, it } from "vitest";
import { berlinDate, plusDays, project, type Attribute, type Exercise, type GameEvent } from "../src/engine";
import { areaById, isAreaBoss, monsterLevel, stageForMonster } from "../src/game/areas";
import { BONUS_KEYS } from "../src/game/bonus-keys";
import { bonusFromGear } from "../src/game/worn";
import { simulate } from "../src/game/fight";
import { heroStats, type HeroStats } from "../src/game/hero";
import { areaArt } from "../src/ui/area-art";
import { exerciseEvent, pointEvent } from "../src/ui/journal";
import { UNIQUES as UNIQUE_TABLE } from "../src/game/uniques";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const ORDER = ["STR", "END", "DEX", "DEF"] as const satisfies readonly Attribute[];

function hero(level: number, str: number, dex: number, def: number, end: number): HeroStats {
  return heroStats({
    level,
    attributes: { STR: { total: str }, DEX: { total: dex }, DEF: { total: def }, END: { total: end } },
  });
}

function geared(base: HeroStats, percent: number): HeroStats {
  const factor = 1 + percent / 100;
  return { ...base, damage: base.damage * factor, life: base.life * factor };
}

function wins(sample: HeroStats, level: number, boss = false): number {
  const stage = boss ? areaBoss(level) : stageForMonster(level);
  let count = 0;
  for (let seed = 1; seed <= 200; seed += 1) {
    if (simulate(sample, stage, seed, boss).won) {
      count += 1;
    }
  }
  return count;
}

function areaBoss(level: number): number {
  for (let stage = 1; stage <= 500; stage += 1) {
    if (monsterLevel(stage) === level && isAreaBoss(stage)) {
      return stage;
    }
  }
  throw new Error("Boss");
}

function train(): Map<number, { str: number; dex: number; def: number; end: number }> {
  const events: GameEvent[] = [];
  const found = new Map<number, { str: number; dex: number; def: number; end: number }>();
  let date = "2026-01-05";
  let stamp = 0;
  let spent = 0;
  const day: readonly [Exercise, number][] = [
    ["PUSHUP", 40],
    ["SQUAT", 40],
    ["SITUP", 40],
    ["PLANK", 540],
    ["JOG", 30],
  ];
  for (let step = 0; step < 900 && found.size < 40; step += 1) {
    const now = Date.parse(`${date}T10:00:00Z`);
    for (const [exercise, amount] of day) {
      stamp += 1;
      events.push(exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise, amount, localDate: berlinDate(now), nowMs: now + stamp }));
    }
    let view = project(events, date).Held1.view;
    while (view.level - 1 > spent) {
      stamp += 1;
      const attribute = ORDER[spent % ORDER.length] ?? "STR";
      events.push(pointEvent({ personId: "Held1", deviceId: DEVICE, attribute, nowMs: now + stamp }));
      spent += 1;
      view = project(events, date).Held1.view;
    }
    if (!found.has(view.level)) {
      found.set(view.level, {
        str: view.attributes.STR.total,
        dex: view.attributes.DEX.total,
        def: view.attributes.DEF.total,
        end: view.attributes.END.total,
      });
    }
    if (view.level >= 40) {
      break;
    }
    date = plusDays(date, 1);
  }
  return found;
}

describe("Gebietstabelle", () => {
  it("gibt Gebiet 1 zwei Missionen je Stufe und folgt ab Gebiet 4 der Formel", () => {
    for (let level = 1; level <= 10; level += 1) {
      expect(monsterLevel(level * 2 - 1)).toBe(level);
      expect(monsterLevel(level * 2)).toBe(level);
    }
    expect(monsterLevel(21)).toBe(11);
    expect(monsterLevel(60)).toBe(25);
    expect(isAreaBoss(20)).toBe(true);
    expect(isAreaBoss(19)).toBe(false);
    const fourth = areaById(4);
    expect(fourth?.first).toBe(61);
    expect(fourth?.lMin).toBe(26);
    expect(fourth?.lMax).toBe(28);
    expect(monsterLevel(80)).toBe(28);
    expect(monsterLevel(500)).toBe(99);
    expect(areaById(25)?.last).toBe(500);
    expect(areaById(0)).toBeNull();
    expect(areaArt("wiese")).toContain("svg");
    expect(areaArt("wald")).toContain("svg");
    expect(areaArt("huegel")).toContain("svg");
  });
});

describe("Gegnerkurve", () => {
  const trained = train();

  it("erreicht mit der belohnenderen Frühkurve Stufe 10 und 20 zuverlässig mit wachsenden Werten", () => {
    const lv10 = [...trained.entries()].find(([lvl]) => lvl >= 10)?.[1];
    const lv20 = [...trained.entries()].find(([lvl]) => lvl >= 20)?.[1];
    expect(lv10).toBeDefined();
    expect(lv20).toBeDefined();
    expect(lv10!.end).toBeGreaterThanOrEqual(18);
    expect(lv20!.end).toBeGreaterThan(lv10!.end);
  });

  it("skaliert Siege mit Gear und Monsterstufe monoton (Audit 0.16.0)", () => {
    const base10 = hero(10, 21, 18, 18, 25);
    const good10 = geared(base10, 14);
    const cap10 = geared(base10, 25);
    expect(wins(base10, 10)).toBeGreaterThanOrEqual(190);
    expect(wins(good10, 12)).toBeGreaterThanOrEqual(wins(base10, 12));
    expect(wins(cap10, 13)).toBeGreaterThanOrEqual(wins(good10, 13));
    expect(wins(base10, 10)).toBeGreaterThan(wins(base10, 13));

    const base20 = hero(20, 37, 35, 34, 46);
    const good20 = geared(base20, 14);
    expect(wins(base20, 20)).toBeGreaterThanOrEqual(190);
    expect(wins(good20, 22)).toBeGreaterThanOrEqual(wins(base20, 22));
    expect(wins(base20, 20)).toBeGreaterThan(wins(base20, 24));
  });

  it("erfüllt die Regel für Referenz-Stufe 10 und den neuen Helden", () => {
    const base = hero(10, 21, 18, 18, 25);
    const good = geared(base, 14);
    expect(wins(base, 10)).toBeGreaterThanOrEqual(190);
    expect(wins(base, 12)).toBeLessThanOrEqual(100);
    expect(wins(good, 12)).toBeGreaterThanOrEqual(170);
    expect(wins(good, 13)).toBeGreaterThanOrEqual(80);
    expect(wins(good, 13)).toBeLessThanOrEqual(185);
    let fresh = 0;
    const starter = hero(1, 5, 5, 5, 5);
    for (let seed = 1; seed <= 200; seed += 1) {
      if (simulate(starter, 1, seed, false).won) {
        fresh += 1;
      }
    }
    expect(fresh).toBeGreaterThanOrEqual(190);
  });

  it("lässt den Gebietsboss der Stufe 10 über den Böden", () => {
    const base = hero(10, 21, 18, 18, 25);
    expect(wins(base, 10, true)).toBeGreaterThanOrEqual(120);
    expect(wins(geared(base, 14), 10, true)).toBeGreaterThanOrEqual(180);
  });
});

describe("Bekannte Helden", () => {
  it("skaliert Held1 und den Referenzhelden sauber mit Ausrüstung", () => {
    const held1 = hero(5, 13, 11, 10, 11);
    expect(wins(held1, 4)).toBeGreaterThanOrEqual(195);
    expect(wins(held1, 5)).toBeGreaterThanOrEqual(150);
    expect(wins(geared(held1, 14), 5)).toBeGreaterThanOrEqual(195);
    expect(wins(geared(held1, 14), 6)).toBeGreaterThan(wins(held1, 6));
    const reference = hero(8, 13, 13, 12, 15);
    expect(wins(reference, 7)).toBeGreaterThanOrEqual(140);
    expect(wins(geared(reference, 14), 7)).toBeGreaterThanOrEqual(190);
  });
});

describe("Bonusformat", () => {
  it("aktiviert alle 9 bekannten Schlüssel und ignoriert unbekannte", () => {
    expect(UNIQUE_TABLE.map((item) => item.uniqueId)).toEqual(["laubwacht", "wellenschild", "sturmherz", "moorlaeufer", "vulkanbrecher"]);
    expect(BONUS_KEYS.dmg.active).toBe(true);
    expect(BONUS_KEYS.life.active).toBe(true);
    expect(BONUS_KEYS.block.active).toBe(true);
    expect(BONUS_KEYS.magicFind.active).toBe(true);
    expect(BONUS_KEYS.gold.active).toBe(true);
    expect(BONUS_KEYS.critChance.active).toBe(true);
    expect(BONUS_KEYS.critDmg.active).toBe(true);
    expect(BONUS_KEYS.dodge.active).toBe(true);
    expect(BONUS_KEYS.hit.active).toBe(true);
    expect(BONUS_KEYS.block.cap).toBe(50);
    expect(BONUS_KEYS.magicFind.softCap).toBe(60);
    expect(BONUS_KEYS.magicFind.cap).toBe(120);
    const totals = bonusFromGear(
      [{ itemId: "01ARZ3NDEKTSV4RRFFQ69G5FAV", slot: "ring", ilvl: 10, quality: 1, bonus: { gold: 40, nochNicht: 9 } }],
      10,
    );
    expect(totals.gold).toBe(40);
    expect(totals.dmg).toBe(0);
    expect("nochNicht" in totals).toBe(false);
  });

  it("dämpft Schaden und Leben ab Soft-Cap 40 sanft und lässt eine falsche Anzahl aus", () => {
    const capped = bonusFromGear(
      [{ itemId: "01ARZ3NDEKTSV4RRFFQ69G5FAV", slot: "waffe", ilvl: 10, quality: 0, bonus: { dmg: 50 } }],
      10,
    );
    expect(capped.dmg).toBe(48.9);
    const ignored = bonusFromGear(
      [{ itemId: "01ARZ3NDEKTSV4RRFFQ69G5FAV", slot: "waffe", ilvl: 10, quality: 0, bonus: { dmg: 4, life: 4 } }],
      10,
    );
    expect(ignored.dmg).toBe(0);
    expect(Object.values(bonusFromGear([], 10)).every((value) => value === 0)).toBe(true);
  });
});
