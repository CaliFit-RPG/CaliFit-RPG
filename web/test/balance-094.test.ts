import { describe, expect, it } from "vitest";
import { canonicalEventJson, parseEventJson, project } from "../src/engine";
import { startFight } from "../src/game/fight";
import { advanceSkills, wallLoadout } from "../src/game/fight-skills";
import { boostHero, goldChest, goldReplayWin, goldWin, heroStats, payout } from "../src/game/hero";
import { idleGoldAmount } from "../src/game/idle";
import { dayKeyProgress, goldOf, keysOf } from "../src/game/project-game";
import { paidGold, totalGoldBonus } from "../src/game/skills";
import { buyChestLoot, chestPrice, inventory, planLevelStepUpgrade, planLevelUpgrade, planRarityUpgrade, wornItems } from "../src/game/worn";
import { chestBoughtEvent, exerciseEvent, itemEvent, itemUpgradedEvent, missionEvent, voidEvent } from "../src/ui/journal";
import { formatBoardValue } from "../src/ui/board-model";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";

describe("0.9.4 Balance, Skills, Upgrades & Truhen", () => {
  it("unterscheidet Schlüssel-Sieg, Erst-Sieg und schlüssellose Wiederholung (25 % Gold)", () => {
    const keyed = payout(10, true, 9, true, false);
    expect(keyed).toEqual({ gold: goldWin(10) + goldChest(10), chest: goldChest(10) });
    const first = payout(10, true, 9, false, true);
    expect(first).toEqual({ gold: goldWin(10), chest: 0 });
    const replay = payout(10, true, 9, false, false);
    expect(replay).toEqual({ gold: goldReplayWin(10), chest: 0 });
    expect(replay.gold).toBeLessThan(first.gold);
  });

  it("wendet Goldfund-Gear und Goldregen (+25 %) auf Missionen und Idle an", () => {
    const bonus = totalGoldBonus(20, ["charge", "breath", "goldregen", null]);
    expect(bonus).toBe(45);
    const base = paidGold(10, payout(10, true, 9, true, true), ["charge", "breath", null, null], 0);
    const boosted = paidGold(10, payout(10, true, 9, true, true), ["charge", "breath", "goldregen", null], 20);
    expect(boosted.gold).toBeGreaterThan(base.gold);
    expect(idleGoldAmount(10, 24, bonus)).toBeGreaterThan(idleGoldAmount(10, 24, 0));
  });

  it("wertet Gegenstände in Stufe und Seltenheit auf und zieht Gold sauber ab", () => {
    const now = Date.parse("2026-12-05T10:00:00Z");
    const loot = buyChestLoot({ events: [], personId: "Held1", day: "2026-12-05", stage: 1, seed: 42, nowMs: now });
    expect(loot.length).toBeGreaterThanOrEqual(1);
    const mission = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: now,
      stage: 10,
      won: true,
      durationS: 40,
      goldDelta: 2000,
      keyUsed: true,
      loot: [{ itemId: "01ARZ3NDEKTSV4RRFFQ69G5FA1", slot: "waffe", ilvl: 2, quality: 0, bonus: { dmg: 1 } }],
    });
    const equip = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 1000, itemId: "01ARZ3NDEKTSV4RRFFQ69G5FA1", slot: "waffe" });
    const events = [mission, equip];
    const startItem = inventory(events, "Held1", 10)[0];
    if (!startItem) throw new Error("expected item");
    const stepPlan = planLevelStepUpgrade(startItem, 10, 10);
    expect(stepPlan).not.toBeNull();
    expect(stepPlan?.ilvl).toBe(3);
    const lvlPlan = planLevelUpgrade(startItem, 10, 10);
    expect(lvlPlan).not.toBeNull();
    if (!lvlPlan || !stepPlan) throw new Error("expected level plans");
    expect(stepPlan.goldSpent).toBeLessThan(lvlPlan.goldSpent);
    expect(planLevelStepUpgrade({ ...startItem, ilvl: 9 }, 10, 10)).toBeNull();
    const upStep = itemUpgradedEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 1500, ...stepPlan });
    expect(wornItems([...events, upStep], "Held1", 10).waffe?.ilvl).toBe(3);
    const upLvl = itemUpgradedEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 2000, ...lvlPlan });
    expect(parseEventJson(canonicalEventJson(upLvl))).toEqual(upLvl);
    const afterLvl = [...events, upLvl];
    expect(wornItems(afterLvl, "Held1", 10).waffe?.ilvl).toBe(10);
    expect(goldOf(afterLvl, "Held1")).toBe(2000 - lvlPlan.goldSpent);

    const wornWaffe = wornItems(afterLvl, "Held1", 10).waffe;
    expect(wornWaffe).not.toBeNull();
    if (!wornWaffe) throw new Error("expected worn weapon");
    const rarPlan = planRarityUpgrade(wornWaffe, 10, 123);
    expect(rarPlan).not.toBeNull();
    if (!rarPlan) throw new Error("expected rarity plan");
    expect(rarPlan.quality).toBe(1);
    expect(Object.keys(rarPlan.bonus).length).toBe(2);
    const upRar = itemUpgradedEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 3000, ...rarPlan });
    const afterRar = [...afterLvl, upRar];
    expect(wornItems(afterRar, "Held1", 10).waffe?.quality).toBe(1);
    expect(goldOf(afterRar, "Held1")).toBe(2000 - lvlPlan.goldSpent - rarPlan.goldSpent);
  });

  it("kauft eine Schatztruhe gegen Gold und speichert die Beute", () => {
    const now = Date.parse("2026-12-05T10:00:00Z");
    const win = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now, stage: 10, won: true, durationS: 40, goldDelta: 1000, keyUsed: false });
    const price = chestPrice(10);
    const drops = buyChestLoot({ events: [win], personId: "Held1", day: "2026-12-05", stage: 10, seed: 77, nowMs: now + 1000 });
    const bought = chestBoughtEvent({ personId: "Held1", deviceId: DEVICE, nowMs: now + 1000, stage: 10, goldSpent: price, loot: drops });
    expect(parseEventJson(canonicalEventJson(bought))).toEqual(bought);
    expect(goldOf([win, bought], "Held1")).toBe(1000 - price);
    expect(inventory([win, bought], "Held1", 10).length).toBe(drops.length);
  });

  it("wirkt alle 6 neuen Fähigkeiten im Kampf und berücksichtigt Skills in wallLoadout", () => {
    const hero = boostHero(
      heroStats({
        level: 12,
        attributes: { STR: { total: 20 }, DEX: { total: 20 }, DEF: { total: 18 }, END: { total: 22 } },
      }),
      { dmg: 15, life: 15, critChance: 20, critDmg: 50, dodge: 10, hit: 15 },
    );
    expect(hero.critChance).toBeCloseTo(0.08 + (0.24 * 20) / 95 + 0.2);
    expect(hero.critMult).toBeCloseTo(2.5);

    const state = startFight(hero, 10, false);
    state.phase = "fight";
    state.gap = 0;
    state.heroAt = 1;
    state.foeAt = 100;
    state.foeHp = 500;
    state.hp = 100;
    advanceSkills(state, ["scharfblick", "kampfrausch", "blutdurst", "dornenschild"], [true, true, true, true], false, () => 0.25, []);
    expect((state.kit?.scharfblick ?? 0)).toBeGreaterThan(0);
    expect((state.kit?.kampfrausch ?? 0)).toBeGreaterThan(0);
    expect((state.kit?.blutdurst ?? 0)).toBeGreaterThan(0);
    expect((state.kit?.dornenschild ?? 0)).toBeGreaterThan(0);
    expect(state.hp).toBeGreaterThan(100); // Blutdurst geheilt

    // Dornenschild reflektiert Gegnerschaden
    state.foeAt = state.tick + 1;
    state.heroAt = 9999;
    const foeBefore = state.foeHp;
    advanceSkills(state, ["scharfblick", "kampfrausch", "blutdurst", "dornenschild"], [false, false, false, false], false, () => 0.99, []);
    expect(state.foeHp).toBeLessThan(foeBefore);

    // Giftklinge verursacht Initial- und Folgeschaden
    const pState = startFight(hero, 10, false);
    pState.phase = "fight";
    pState.gap = 0;
    pState.heroAt = 9999;
    pState.foeAt = 9999;
    pState.foeHp = 500;
    advanceSkills(pState, ["giftklinge", null, null, null], [true, false, false, false], false, () => 0.5, []);
    expect(pState.foeHp).toBeLessThan(500);
    expect(pState.kit?.giftTicks).toBe(6);

    const wallDefault = wallLoadout(hero, ["charge", "breath", null, null]);
    const wallStrong = wallLoadout(hero, ["charge", "breath", "donnerschlag", "ruhepol"]);
    expect(wallStrong).toBeGreaterThanOrEqual(wallDefault);
  });

  it("zählt Aktivtage je Zeitraum für die faire Familien-Bestenliste", () => {
    const ev = [
      exerciseEvent({ personId: "Held3", deviceId: DEVICE, exercise: "PUSHUP", amount: 10, localDate: "2026-12-01", nowMs: Date.parse("2026-12-01T10:00:00Z") }),
      exerciseEvent({ personId: "Held3", deviceId: DEVICE, exercise: "SQUAT", amount: 15, localDate: "2026-12-01", nowMs: Date.parse("2026-12-01T10:05:00Z") }),
      exerciseEvent({ personId: "Held3", deviceId: DEVICE, exercise: "PLANK", amount: 30, localDate: "2026-12-03", nowMs: Date.parse("2026-12-03T10:00:00Z") }),
    ];
    const proj = project(ev, "2026-12-05").Held3.board;
    expect(proj.activeDays.week).toBe(2);
    expect(proj.activeDays.month).toBe(2);
    expect(proj.activeDays.all).toBe(2);
    expect(formatBoardValue("days", 1)).toBe("1 Tag");
    expect(formatBoardValue("days", 2)).toBe("2 Tage");
  });

  it("vergibt 1. Schlüssel bei 3 Sätzen einer Übung und 2. Schlüssel bei 3×3 Sätzen am selben Tag", () => {
    const day = "2026-12-05";
    const t0 = Date.parse("2026-12-05T08:00:00Z");
    const sets = (exercise: "SITUP" | "JOG" | "PUSHUP" | "PLANK", offset: number) =>
      [0, 1, 2].map((i) =>
        exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise, amount: 20, localDate: day, nowMs: t0 + (offset + i) * 60_000 }),
      );
    const situp3 = sets("SITUP", 0);
    const jog3 = sets("JOG", 3);
    const pushup3 = sets("PUSHUP", 6);
    const plank3 = sets("PLANK", 9);

    expect(keysOf([], "Held1")).toBe(0);
    expect(dayKeyProgress([], "Held1", day)).toMatchObject({ maxSetsOneExercise: 0, exercisesWith3Sets: 0, earnedToday: 0 });

    // 2 Sätze reichen noch nicht für den 1. Schlüssel
    expect(keysOf(situp3.slice(0, 2), "Held1")).toBe(0);
    expect(dayKeyProgress(situp3.slice(0, 2), "Held1", day)).toMatchObject({ maxSetsOneExercise: 2, exercisesWith3Sets: 0, earnedToday: 0 });

    // 3 Sätze einer Übung → 1. Schlüssel!
    expect(keysOf(situp3, "Held1")).toBe(1);
    expect(dayKeyProgress(situp3, "Held1", day)).toMatchObject({ maxSetsOneExercise: 3, exercisesWith3Sets: 1, earnedToday: 1 });

    // 2×3 Sätze bleiben bei 1 Schlüssel
    expect(keysOf([...situp3, ...jog3], "Held1")).toBe(1);
    expect(dayKeyProgress([...situp3, ...jog3], "Held1", day)).toMatchObject({ exercisesWith3Sets: 2, earnedToday: 1 });

    // 3×3 Sätze schalten den 2. Schlüssel frei!
    const threeByThree = [...situp3, ...jog3, ...pushup3];
    expect(keysOf(threeByThree, "Held1")).toBe(2);
    expect(dayKeyProgress(threeByThree, "Held1", day)).toMatchObject({ exercisesWith3Sets: 3, earnedToday: 2 });

    // 4×3 Sätze bleiben bei max. 2 Sport-Schlüsseln/Tag (3. Schlüssel kommt über alle 3 Tagesaufgaben)
    expect(keysOf([...threeByThree, ...plank3], "Held1")).toBe(2);

    // Rücknahme eines Satzes der 3. Übung nimmt den 2. Schlüssel wieder zurück
    const undo = voidEvent({ personId: "Held1", deviceId: DEVICE, targetId: pushup3[2].id, nowMs: t0 + 900_000 });
    expect(keysOf([...threeByThree, undo], "Held1")).toBe(1);
    expect(dayKeyProgress([...threeByThree, undo], "Held1", day)).toMatchObject({ exercisesWith3Sets: 2, earnedToday: 1 });
  });
});
