import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { advanceSkills, fightStepLoadout, simulateLoadout } from "../src/game/fight-skills";
import { DT, simulate, startFight, type FightState, type FloatText, type Rng } from "../src/game/fight";
import { AREA_BOSS_EXTRA, heroStats, payout, type HeroStats } from "../src/game/hero";
import { DEFAULT_LOADOUT, isDefaultLoadout, paidGold } from "../src/game/skills";

const fightSrc = readFileSync(new URL("../src/game/fight.ts", import.meta.url), "utf8");
const skillSrc = readFileSync(new URL("../src/game/fight-skills.ts", import.meta.url), "utf8");

describe("Kampfanbindung", () => {
  it("lässt den Default-Pfad und den Golden-Hash unangetastet", () => {
    expect(fightSrc).toContain("export function simulate(hero: HeroStats, stage: number, seed: number, boss = true)");
    expect(fightSrc).toContain("skill1: false, skill2: false, auto: true");
    expect(fightSrc).not.toContain("skillStyleBonus");
    expect(skillSrc).toContain("skillStyleBonus");
    expect(fightSrc).toContain("const wantBreath = input.skill2 || (input.auto && state.hp < state.maxHp * 0.6)");
    expect(AREA_BOSS_EXTRA).toBe(1.22);
    const hero = pinned(10);
    for (const level of [1, 10, 25]) {
      const body = pinned(level);
      for (let stage = 1; stage <= 60; stage += 1) {
        const plain = simulateLoadout(body, stage, 1, true, DEFAULT_LOADOUT);
        const same = simulateLoadout(body, stage, 1, true, ["charge", "breath", "glueckspfad", null]);
        expect(same).toEqual(plain);
      }
    }
    expect(simulate(hero, 4, 3, true).won).toBe(true);
    expect(simulateLoadout(hero, 4, 3, true, ["charge", "breath", null, null])).toEqual(
      simulateLoadout(hero, 4, 3, true, DEFAULT_LOADOUT),
    );
    expect(isDefaultLoadout(["breath", "charge", null, null])).toBe(false);
  });

  it("rechnet die neuen Wirkungen und lässt Glückspfad aus dem Kampf", () => {
    const quiet = [false, false, false, false];
    const mid: Rng = () => 0.5;
    const held = clash();
    held.damage = 10;
    held.foeHp = 100;
    advanceSkills(held, ["wirbel", null, null, null], quiet, true, mid, []);
    expect(held.foeHp).toBeCloseTo(100 - 30);
    expect(held.kit?.cd[0]).toBe(160);

    const thunder = clash();
    thunder.damage = 10;
    thunder.foeAt = 100;
    advanceSkills(thunder, ["donnerschlag", null, null, null], quiet, true, mid, null);
    expect(thunder.foeHp).toBeCloseTo(thunder.foeMax - 20);
    expect(thunder.foeAt).toBe(120);

    const spark = clash();
    spark.damage = 10;
    spark.hp = 50;
    spark.maxHp = 100;
    spark.foeDmg = 10;
    spark.armor = 0;
    spark.dodge = 0;
    const floats: FloatText[] = [];
    advanceSkills(spark, ["lichtfunke", null, null, null], quiet, true, mid, floats);
    expect(spark.foeHp).toBeCloseTo(spark.foeMax - 15);
    expect(spark.hp).toBe(50);
    expect(spark.kit?.lichtSchildHp).toBe(14);
    expect(floats[0]?.amount).toBe(15);
    spark.foeAt = spark.tick;
    advanceSkills(spark, ["lichtfunke", null, null, null], quiet, false, mid, floats);
    expect(spark.hp).toBe(50);
    expect(spark.kit?.lichtSchildHp).toBeLessThan(14);

    const heal = clash();
    heal.hp = 50;
    heal.maxHp = 100;
    advanceSkills(heal, ["breath", null, null, null], [true, false, false, false], false, zero, null);
    expect(heal.hp).toBe(70);
    const full = clash();
    full.hp = 100;
    full.maxHp = 100;
    advanceSkills(full, ["breath", null, null, null], quiet, true, zero, null);
    expect(full.hp).toBe(100);
    expect(full.kit?.cd[0] ?? 0).toBe(0);

    const calm = clash();
    calm.hp = 300;
    calm.maxHp = 1000;
    advanceSkills(calm, ["ruhepol", null, null, null], quiet, true, zero, null);
    expect(calm.hp).toBe(560);
    for (let t = 0; t < 100; t += 1) {
      advanceSkills(calm, ["ruhepol", null, null, null], quiet, false, zero, null);
    }
    expect(calm.hp).toBe(700);

    const run = startFight(pinned(10), 1, false);
    run.gap = 200;
    const before = run.gap;
    advanceSkills(run, ["spurt", null, null, null], quiet, true, zero, null);
    expect(before - run.gap).toBeCloseTo((140 + 35) * DT);
    const plain = startFight(pinned(10), 1, false);
    plain.gap = 200;
    advanceSkills(plain, [null, null, null, null], quiet, true, zero, null);
    expect(before - plain.gap).toBeCloseTo((70 + 35) * DT);
    const dashing = startFight(pinned(10), 1, false);
    dashing.gap = 200;
    dashing.charge = true;
    advanceSkills(dashing, [null, null, null, null], quiet, true, zero, null);
    expect(200 - dashing.gap).toBeCloseTo((280 + 35) * DT);

    const braced = hurt(50, 100);
    advanceSkills(braced, ["standfest", null, null, null], quiet, true, zero, null);
    expect(braced.hp).toBe(6);
    expect(braced.phase).toBe("fight");
    const already = hurt(50, 100);
    already.kit = { cd: [0, 0, 0, 0], standfest: 4, mutsprung: 0, spurt: false, miss: false, spark: true };
    advanceSkills(already, [null, null, null, null], quiet, true, zero, null);
    expect(already.hp).toBe(6);

    const miss = hurt(50, 100);
    advanceSkills(miss, ["felsblick", "standfest", null, null], quiet, true, zero, null);
    expect(miss.hp).toBe(50);
    expect(miss.kit?.cd[1] ?? 0).toBe(0);
    const armed = hurt(50, 100);
    armed.kit = { cd: [0, 0, 0, 0], standfest: 0, mutsprung: 0, spurt: false, miss: true, spark: true };
    const blockFloats: FloatText[] = [];
    advanceSkills(armed, [null, null, null, null], quiet, true, zero, blockFloats);
    expect(armed.hp).toBe(50);
    expect(armed.kit?.miss).toBe(false);
    expect(blockFloats.some((f) => f.kind === "block")).toBe(true);

    const leap = clash();
    leap.damage = 10;
    leap.foeHp = 1_000;
    leap.foeAt = 100;
    advanceSkills(leap, ["mutsprung", null, null, null], quiet, true, () => 0.5, null);
    expect(leap.foeHp).toBeCloseTo(1_000 - 16);
    expect(leap.foeAt).toBe(112);
    expect(leap.stunTicks).toBe(12);
    expect(leap.kit?.cd[0]).toBe(240);
    expect(leap.kit?.mutsprung).toBe(80);

    // Manuelles Auslösen von Mutsprung aus großer Entfernung startet einen flüssigen Sprungflug (~1,25× Lauftempo) und schlägt erst bei Landung ein
    const runLeap = startFight(pinned(10), 1, false);
    runLeap.phase = "run";
    runLeap.gap = 120;
    runLeap.damage = 10;
    runLeap.foeHp = 1_000;
    advanceSkills(runLeap, ["mutsprung", null, null, null], [true, false, false, false], false, () => 0.5, null);
    expect(runLeap.phase).toBe("run");
    expect(runLeap.kit?.leapFlight).toBe(true);
    expect(runLeap.kit?.leapStartGap).toBe(120);
    expect(runLeap.gap).toBeCloseTo(120 - (70 * 1.25 + 35) * 0.05);
    expect(runLeap.foeHp).toBe(1_000);
    for (let i = 0; i < 25 && runLeap.phase === "run"; i += 1) {
      advanceSkills(runLeap, ["mutsprung", null, null, null], quiet, false, () => 0.5, null);
    }
    expect(runLeap.phase).toBe("fight");
    expect(runLeap.gap).toBe(0);
    expect(runLeap.kit?.leapFlight).toBe(false);
    expect(runLeap.kit?.leapLandSeq).toBe(1);
    expect(runLeap.foeHp).toBeCloseTo(1_000 - 16);
    expect(runLeap.stunTicks).toBe(12);
    expect(runLeap.kit?.mutsprung).toBe(80);

    // Aus kurzer Entfernung (gap <= 24) schließt Mutsprung sofort die Lücke und landet im Nahkampf-Sprung
    const closeRunLeap = startFight(pinned(10), 1, false);
    closeRunLeap.phase = "run";
    closeRunLeap.gap = 15;
    closeRunLeap.damage = 10;
    closeRunLeap.foeHp = 1_000;
    advanceSkills(closeRunLeap, ["mutsprung", null, null, null], [true, false, false, false], false, () => 0.5, null);
    expect(closeRunLeap.phase).toBe("fight");
    expect(closeRunLeap.gap).toBe(0);
    expect(closeRunLeap.foeHp).toBeCloseTo(1_000 - 16);
    expect(closeRunLeap.stunTicks).toBe(12);
    expect(closeRunLeap.kit?.mutsprung).toBe(80);

    // Lichtfunke & Titanen-Bollwerk senden shieldAbsorb (✨ bzw. 🛡️) statt Schneeflocke
    const shieldSpark = clash();
    shieldSpark.damage = 10;
    shieldSpark.hp = 100;
    shieldSpark.maxHp = 100;
    shieldSpark.foeDmg = 10;
    shieldSpark.armor = 0;
    shieldSpark.dodge = 0;
    const shieldFloats: FloatText[] = [];
    advanceSkills(shieldSpark, ["lichtfunke", null, null, null], [true, false, false, false], false, () => 0.5, shieldFloats);
    shieldSpark.foeAt = shieldSpark.tick;
    advanceSkills(shieldSpark, ["lichtfunke", null, null, null], quiet, false, () => 0.5, shieldFloats);
    expect(shieldFloats.some((f) => f.kind === "shieldAbsorb" && f.label === "✨")).toBe(true);
    const cappedDodge = hurt(40, 100);
    cappedDodge.dodge = 0.6;
    cappedDodge.kit = { cd: [0, 0, 0, 0], standfest: 0, mutsprung: 0, klingenDodge: 5, spurt: false, miss: false, spark: true };
    advanceSkills(cappedDodge, [null, null, null, null], quiet, true, () => 0.68, null);
    expect(cappedDodge.hp).toBe(40);

    const saved = hurt(20, 100);
    advanceSkills(saved, ["notfunke", null, null, null], quiet, false, zero, null);
    expect(saved.hp).toBe(15);
    expect(saved.kit?.spark).toBe(false);
    expect(saved.kit?.notfunkeDr).toBe(50);
    saved.foeAt = saved.tick;
    advanceSkills(saved, ["notfunke", null, null, null], quiet, false, zero, null);
    expect(saved.hp).toBe(0);
    expect(saved.phase).toBe("lost");
    const scratch = hurt(90, 100);
    advanceSkills(scratch, ["notfunke", null, null, null], quiet, false, zero, null);
    expect(scratch.hp).toBe(2);
    expect(scratch.kit?.spark).toBe(true);

    const both = hurt(10, 100);
    advanceSkills(both, ["standfest", "notfunke", null, null], quiet, true, zero, null);
    expect(both.hp).toBe(15);
    expect(both.kit?.spark).toBe(false);

    const won = clash();
    won.phase = "won";
    advanceSkills(won, ["wirbel", null, null, null], quiet, true, zero, null);
    expect(won.tick).toBe(0);
    const lost = clash();
    lost.phase = "lost";
    advanceSkills(lost, ["wirbel", null, null, null], quiet, true, zero, null);
    expect(lost.tick).toBe(0);

    const cooling = clash();
    cooling.kit = { cd: [2, 0, 0, 0], standfest: 0, mutsprung: 0, spurt: false, miss: false, spark: true };
    cooling.hp = 10;
    advanceSkills(cooling, ["breath", null, null, null], [true, false, false, false], false, zero, null);
    expect(cooling.hp).toBe(10);
    expect(cooling.kit?.cd[0]).toBe(1);

    const rush = clash();
    rush.damage = 10;
    rush.foeHp = 500;
    advanceSkills(rush, ["wirbel", "charge", null, null], quiet, true, zero, null);
    expect(rush.kit?.cd[0]).toBe(160);
    expect(rush.kit?.cd[1]).toBe(0);

    const far = startFight(pinned(10), 1, false);
    far.gap = 200;
    far.kit = { cd: [0, 0, 0, 0], standfest: 0, mutsprung: 0, spurt: true, miss: false, spark: true };
    advanceSkills(far, ["spurt", "wirbel", "donnerschlag", "lichtfunke"], [false, true, true, true], true, zero, null);
    expect(far.kit?.cd).toEqual([0, 0, 0, 0]);
    const manual = clash();
    manual.foeHp = 10_000;
    advanceSkills(manual, ["standfest", "mutsprung", "felsblick", "spurt"], [true, true, true, true], false, zero, null);
    expect(manual.kit?.standfest).toBeGreaterThan(0);
    expect(manual.kit?.mutsprung).toBeGreaterThan(0);
    expect(manual.kit?.miss).toBe(true);
    expect(manual.kit?.missCharges).toBe(2);
    expect(manual.kit?.cd[3]).toBeGreaterThan(0);
    expect(manual.kit?.spurtFight).toBeGreaterThan(0);
    const heldCharge = clash();
    heldCharge.charge = true;
    advanceSkills(heldCharge, ["charge", null, null, null], [true, false, false, false], false, zero, null);
    expect(heldCharge.kit?.cd[0]).toBe(0);
    const strike = clash();
    strike.damage = 10;
    strike.foeHp = 500;
    advanceSkills(strike, ["charge", null, null, null], quiet, true, mid, null);
    expect(strike.foeHp).toBeCloseTo(500 - 30);
    expect(strike.kit?.cd[0]).toBe(120);
    const contact = startFight(pinned(10), 1, false);
    contact.gap = 1;
    advanceSkills(contact, [null, null, null, null], quiet, true, zero, null);
    expect(contact.phase).toBe("fight");
    const waiting = startFight(pinned(10), 1, false);
    waiting.phase = "fade";
    waiting.fade = 3;
    waiting.lunge = 2;
    advanceSkills(waiting, [null, null, null, null], quiet, true, zero, null);
    expect(waiting.fade).toBe(2);
    expect(waiting.lunge).toBe(1);
    const survivor = clash();
    survivor.heroAt = 1;
    survivor.foeHp = 10_000;
    survivor.damage = 10;
    const beforeHp = survivor.foeHp;
    advanceSkills(survivor, [null, null, null, null], quiet, true, zero, null);
    expect(survivor.phase).toBe("fight");
    expect(survivor.foeHp).toBeLessThan(beforeHp);
    const dodged = hurt(80, 100);
    dodged.dodge = 1;
    advanceSkills(dodged, [null, null, null, null], quiet, true, zero, null);
    expect(dodged.hp).toBe(80);

    const opening = startFight(pinned(10), 1, false);
    opening.gap = 50;
    advanceSkills(opening, ["charge", null, null, null], quiet, true, zero, null);
    expect(opening.charge).toBe(true);
    expect(opening.kit?.cd[0]).toBe(120);
    const arriving = startFight(pinned(10), 1, false);
    arriving.gap = 1;
    arriving.charge = true;
    arriving.foeHp = 1;
    arriving.damage = 10;
    advanceSkills(arriving, [null, null, null, null], quiet, true, zero, null);
    expect(arriving.phase).toBe("fade");
    expect(arriving.defeated).toBe(1);

    const fading = startFight(pinned(10), 1, false);
    fading.phase = "fade";
    fading.fade = 1;
    advanceSkills(fading, ["charge", "glueckspfad", null, null], [true, true, false, false], true, zero, null);
    expect(fading.phase).toBe("run");
    expect(fading.index).toBe(2);

    const swinging = clash();
    swinging.heroAt = 1;
    swinging.foeAt = 9_999;
    swinging.foeHp = 1;
    swinging.damage = 100;
    advanceSkills(swinging, [null, null, null, null], quiet, true, zero, null);
    expect(swinging.phase).toBe("fade");

    const boss = clash();
    boss.index = 9;
    boss.foeHp = 1;
    boss.damage = 10;
    advanceSkills(boss, ["wirbel", null, null, null], quiet, true, zero, null);
    expect(boss.phase).toBe("won");

    const withLuck = simulateLoadout(pinned(12), 3, 2, true, ["charge", "breath", "wirbel", "glueckspfad"]);
    const without = simulateLoadout(pinned(12), 3, 2, true, ["charge", "breath", "wirbel", null]);
    expect(withLuck).toEqual(without);

    const idle = fightStepLoadout(startFight(pinned(5), 1, false), 0, { auto: true, slots: ["spurt", null, null, null] }, zero);
    expect(idle.state.tick).toBe(0);
    const back = fightStepLoadout(startFight(pinned(5), 1, false), -1, { auto: false, slots: ["spurt", null, null, null] }, zero);
    expect(back.state.tick).toBe(0);
    const stepped = fightStepLoadout(clash(), DT, { auto: true, slots: ["wirbel", null, null, null] }, zero);
    expect(stepped.floats.length).toBe(4);
    expect(stepped.state.foeHp).toBeLessThan(stepped.state.foeMax);

    const plainPay = payout(20, true, 9, true);
    expect(paidGold(20, plainPay, DEFAULT_LOADOUT)).toEqual({ gold: plainPay.gold, chest: plainPay.chest });
    const lucky = paidGold(20, plainPay, ["charge", "breath", "glueckspfad", null]);
    expect(lucky.gold).toBe(plainPay.gold + Math.round(plainPay.chest * 0.1));
    expect(lucky.chest).toBe(plainPay.chest + Math.round(plainPay.chest * 0.1));
    expect(paidGold(20, payout(20, true, 9, false), ["glueckspfad", null, null, null]).gold).toBe(payout(20, true, 9, false).gold);
    const capped = paidGold(1, { gold: 215, chest: 40 }, ["glueckspfad", null, null, null]);
    expect(capped.gold).toBeLessThanOrEqual(220);
    expect(capped.gold).toBeGreaterThan(215);
  });
});

const zero: Rng = () => 0;

function pinned(level: number): HeroStats {
  const stat = 4 + level;
  return heroStats({
    level,
    attributes: {
      STR: { total: stat },
      DEX: { total: stat },
      DEF: { total: stat },
      END: { total: stat },
    },
  });
}

function clash(): FightState {
  const state = startFight(pinned(10), 1, false);
  state.phase = "fight";
  state.gap = 0;
  state.heroAt = 99_999;
  state.foeAt = 99_999;
  return state;
}

function hurt(hp: number, max: number): FightState {
  const state = clash();
  state.hp = hp;
  state.maxHp = max;
  state.foeDmg = 100;
  state.armor = 0;
  state.dodge = 0;
  state.foeAt = 1;
  return state;
}
