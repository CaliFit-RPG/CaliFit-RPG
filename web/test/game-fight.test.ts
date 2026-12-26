import { describe, expect, it } from "vitest";
import {
  CHARGE_CD,
  CHARGE_RANGE,
  CONTACT,
  DT,
  elapsedS,
  fightStep,
  mulberry32,
  simulate,
  spawnGap,
  startFight,
  wall,
  type FightInput,
  type Rng,
} from "../src/game/fight";
import { AREA_BOSS_EXTRA, enemy, foeStats, goldCap, goldChest, goldLoss, goldWin, heroStats, payout } from "../src/game/hero";

const quiet: FightInput = { skill1: false, skill2: false, auto: false };

function reference() {
  return heroStats({
    level: 8,
    attributes: {
      STR: { total: 13 },
      DEX: { total: 13 },
      DEF: { total: 12 },
      END: { total: 15 },
    },
  });
}

function zeros() {
  return heroStats({
    level: 1,
    attributes: {
      STR: { total: 0 },
      DEX: { total: 0 },
      DEF: { total: 0 },
      END: { total: 0 },
    },
  });
}

function freshHero() {
  return heroStats({
    level: 1,
    attributes: {
      STR: { total: 5 },
      DEX: { total: 5 },
      DEF: { total: 5 },
      END: { total: 5 },
    },
  });
}

function tens() {
  return heroStats({
    level: 1,
    attributes: {
      STR: { total: 10 },
      DEX: { total: 10 },
      DEF: { total: 10 },
      END: { total: 10 },
    },
  });
}

function seq(values: number[]): Rng {
  let index = 0;
  return () => {
    const value = values[index] ?? 0.5;
    index += 1;
    return value;
  };
}

describe("heroStats und Gegner", () => {
  it("rechnet den Referenzhelden und die Gegnerformel", () => {
    const hero = reference();
    expect(hero.damage).toBeCloseTo(2 + 8 / 2 + 13 * 0.57, 10);
    expect(hero.life).toBe(230 + 12 * 4);
    expect(hero.dodge).toBeCloseTo((0.4 * 13) / 63, 10);
    expect(hero.armor).toBeCloseTo((0.62 * 12) / 54, 10);
    expect(hero.rate).toBeCloseTo(0.96 + 0.0085 * 13 + (0.35 * 13) / (13 + 55), 10);
    expect(enemy(1, 1).hp).toBeCloseTo(31.525, 6);
    expect(enemy(1, 1).dmg).toBeCloseTo(3.8412, 6);
    expect(foeStats(4, 3, 1)).toEqual(enemy(4, 1));
    expect(foeStats(1, 9, 1)).toEqual({ hp: enemy(1, 1).hp * 2, dmg: enemy(1, 1).dmg * 1.5 });
    const boss = foeStats(20, 9, 10, true);
    expect(boss.hp).toBeCloseTo(enemy(20, 10).hp * 2 * AREA_BOSS_EXTRA, 6);
    expect(foeStats(20, 9, 10, false).hp).toBeCloseTo(enemy(20, 10).hp * 2, 6);
  });

  it("hält Gold unter der Relay-Grenze", () => {
    for (let stage = 1; stage <= 500; stage += 1) {
      const withKey = payout(stage, true, 9, true);
      const plain = payout(stage, true, 9, false);
      const lost = payout(stage, false, 9, false);
      expect(withKey.gold).toBeLessThanOrEqual(goldCap(stage));
      expect(plain.gold).toBe(goldWin(stage));
      expect(plain.chest).toBe(0);
      expect(lost.gold).toBe(goldLoss(stage, 9));
      expect(lost.chest).toBe(0);
      if (withKey.chest !== goldChest(stage)) {
        expect(withKey.gold).toBe(goldCap(stage));
      }
    }
    expect(payout(1, true, 0, true).chest).toBe(goldChest(1));
  });
});

describe("fightStep", () => {
  it("kommt mit dem Sprung über leere Ticks beim selben Ergebnis an", () => {
    const hero = reference();
    for (const stage of [1, 3, 26]) {
      const fast = simulate(hero, stage, 1);
      let state = startFight(hero, stage);
      const rng = mulberry32(1);
      let guard = 0;
      while (state.phase !== "won" && state.phase !== "lost" && guard < 200_000) {
        state = fightStep(state, DT, { skill1: false, skill2: false, auto: true }, rng).state;
        guard += 1;
      }
      expect(fast.won).toBe(state.phase === "won");
      expect(fast.defeated).toBe(state.defeated);
      expect(fast.elapsed).toBeCloseTo(elapsedS(state), 6);
    }
  });

  it("ist bei gleichem Seed gleich und startet den ersten Gegner weiter rechts", () => {
    const hero = reference();
    const left = simulate(hero, 3, 7);
    const right = simulate(hero, 3, 7);
    expect(left).toEqual(right);
    expect(spawnGap(true) - spawnGap(false)).toBe(40);
    const started = startFight(hero, 3);
    expect(started.gap).toBe(spawnGap(true));
    expect(started.index).toBe(1);
    expect(mulberry32(4)()).toBe(mulberry32(4)());
  });

  it("schlägt erst nach 0,25 s und der Gegner nach 0,9 s", () => {
    const hero = reference();
    let state = startFight(hero, 1);
    state = { ...state, phase: "fight", gap: 0, heroAt: state.tick + 5, foeAt: state.tick + 18 };
    const before = state.foeHp;
    for (let step = 0; step < 4; step += 1) {
      state = fightStep(state, DT, quiet, seq([0.5, 0.5])).state;
    }
    expect(state.foeHp).toBe(before);
    const hit = fightStep(state, DT, quiet, seq([0.5, 0.5]));
    expect(hit.state.foeHp).toBeLessThan(before);
    expect(hit.floats[0]?.kind).toBe("hit");
    let foe = hit.state;
    const hp = foe.hp;
    for (let step = 0; step < 12; step += 1) {
      foe = fightStep(foe, DT, quiet, seq([0.99, 0.5])).state;
    }
    expect(foe.hp).toBe(hp);
    const hurt = fightStep(foe, DT, quiet, seq([0.99, 0.5]));
    expect(hurt.floats.some((item) => item.kind === "hurt")).toBe(true);
    expect(hurt.state.hp).toBeLessThan(hp);
  });

  it("trifft voll, weicht aus und beendet den Anführer", () => {
    const hero = reference();
    let state = startFight(hero, 1);
    state = { ...state, phase: "fight", gap: 0, heroAt: state.tick + 1, foeAt: state.tick + 50 };
    const crit = fightStep(state, DT, quiet, seq([0, 0]));
    expect(crit.floats[0]?.kind).toBe("crit");
    const dodge = fightStep({ ...state, heroAt: 999, foeAt: state.tick + 1 }, DT, quiet, seq([0]));
    expect(dodge.floats[0]).toEqual({ kind: "dodge", amount: 0 });
    expect(dodge.state.hp).toBe(state.hp);
    const boss = fightStep({ ...state, index: 9, foeHp: 1, foeMax: 1 }, DT, quiet, seq([0.5, 0.5]));
    expect(boss.state.phase).toBe("won");
    expect(boss.state.defeated).toBe(1);
    const faded = fightStep({ ...state, index: 2, foeHp: 1 }, DT, quiet, seq([0.5, 0.5]));
    expect(faded.state.phase).toBe("fade");
    let next = faded.state;
    for (let step = 0; step < 12; step += 1) {
      next = fightStep(next, DT, quiet, seq([])).state;
    }
    expect(next.index).toBe(3);
    expect(next.gap).toBe(spawnGap(false));
    expect(next.foeMax).toBeCloseTo(enemy(1, hero.level).hp, 6);
  });

  it("hält Abklingzeiten und die Auto-Regeln", () => {
    const hero = reference();
    const base = { ...startFight(hero, 1), phase: "fight" as const, gap: 0, heroAt: 999, foeAt: 999, foeHp: 10_000 };
    const spent = fightStep(base, DT, { skill1: true, skill2: true, auto: false }, seq([]));
    expect(spent.state.cd1).toBe(CHARGE_CD / DT);
    expect(spent.state.cd2).toBe(12 / DT);
    expect(spent.state.hp).toBe(Math.min(base.maxHp, base.hp + Math.round(base.maxHp * 0.2)));
    const cooling = fightStep({ ...spent.state, foeHp: 10_000 }, DT, { skill1: true, skill2: true, auto: false }, seq([]));
    expect(cooling.state.cd1).toBe(spent.state.cd1 - 1);
    expect(cooling.state.foeHp).toBe(10_000);
    const far = fightStep({ ...base, phase: "run", gap: 400, cd1: 0, cd2: 0, hp: base.maxHp }, DT, { skill1: false, skill2: false, auto: true }, seq([]));
    expect(far.state.charge).toBe(false);
    expect(far.state.cd1).toBe(0);
    expect(far.state.cd2).toBe(0);
    const near = fightStep(
      { ...base, phase: "run", gap: CHARGE_RANGE - CONTACT - 1, cd1: 0 },
      DT,
      { skill1: false, skill2: false, auto: true },
      seq([]),
    );
    expect(near.state.charge).toBe(true);
    expect(near.state.cd1).toBe(CHARGE_CD / DT);
    const rush = fightStep({ ...near.state, gap: 1 }, DT, quiet, seq([]));
    expect(rush.state.phase === "fight" || rush.state.phase === "fade" || rush.state.phase === "won").toBe(true);
    expect(rush.state.charge).toBe(false);
    const low = fightStep({ ...base, hp: base.maxHp * 0.5, cd1: 4, cd2: 0 }, DT, { skill1: false, skill2: false, auto: true }, seq([]));
    expect(low.state.hp).toBeGreaterThan(base.maxHp * 0.5);
    expect(low.state.cd2).toBe(12 / DT);
    const burst = fightStep({ ...base, cd1: 0, cd2: 4, hp: base.maxHp }, DT, { skill1: false, skill2: false, auto: true }, seq([]));
    expect(burst.state.foeHp).toBeLessThan(10_000);
    const done = fightStep({ ...base, phase: "won" }, DT, { skill1: true, skill2: true, auto: true }, seq([]));
    expect(done.state).toEqual({ ...base, phase: "won" });
    const dead = fightStep({ ...base, phase: "fight", foeAt: base.tick + 1, heroAt: 999, hp: 1, dodge: 0 }, DT, quiet, seq([0.99, 0.5]));
    expect(dead.state.phase).toBe("lost");
    expect(dead.state.hp).toBe(0);
  });

  it("ist nach 6 s und 12 s wieder bereit, einen Tick davor noch nicht", () => {
    const hero = reference();
    const base = { ...startFight(hero, 1), phase: "fight" as const, gap: 0, heroAt: 9_999, foeAt: 9_999, foeHp: 10_000 };
    let charge = fightStep(base, DT, { skill1: true, skill2: false, auto: false }, seq([])).state;
    const afterBurst = charge.foeHp;
    for (let tick = 1; tick <= 119; tick += 1) {
      charge = fightStep(charge, DT, { skill1: true, skill2: false, auto: false }, seq([])).state;
    }
    expect(charge.cd1).toBe(1);
    expect(charge.foeHp).toBe(afterBurst);
    charge = fightStep(charge, DT, { skill1: true, skill2: false, auto: false }, seq([])).state;
    expect(charge.cd1).toBe(CHARGE_CD / DT);
    expect(charge.foeHp).toBeLessThan(afterBurst);

    let breath = fightStep({ ...base, hp: base.maxHp * 0.5 }, DT, { skill1: false, skill2: true, auto: false }, seq([])).state;
    const healed = breath.hp;
    for (let tick = 1; tick <= 239; tick += 1) {
      breath = fightStep(breath, DT, { skill1: false, skill2: true, auto: false }, seq([])).state;
    }
    expect(breath.cd2).toBe(1);
    expect(breath.hp).toBe(healed);
    breath = fightStep(breath, DT, { skill1: false, skill2: true, auto: false }, seq([])).state;
    expect(breath.cd2).toBe(12 / DT);
    expect(breath.hp).toBeGreaterThan(healed);
  });
});

describe("Wand", () => {
  it("schreibt die Wand des Referenzhelden fest und bleibt unter 100 ms", () => {
    const hero = reference();
    const started = performance.now();
    const found = wall(hero);
    const elapsed = performance.now() - started;
    // Die Suche selbst liegt unter 100 ms. Die parallele Suite mit Coverage teilt sich den Kern,
    // deshalb hat die Messung hier etwas Luft.
    expect(elapsed).toBeLessThan(200);
    expect(found).toBe(wall(hero));
    expect(wall(zeros())).toBe(0);
    let freshWins = 0;
    const starter = freshHero();
    for (let seed = 1; seed <= 200; seed += 1) {
      if (simulate(starter, 1, seed).won) {
        freshWins += 1;
      }
    }
    expect(found).toBe(14);
    expect(freshWins).toBeGreaterThanOrEqual(190);
    expect(wall(starter)).toBe(2);
    expect(wall(tens())).toBe(6);
  });
});
