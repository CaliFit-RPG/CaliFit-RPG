import { describe, expect, it } from "vitest";
import { DT, fightStep, startFight, type FightState, type Rng } from "../src/game/fight";
import { advanceSkills } from "../src/game/fight-skills";
import { heroStats, type HeroStats } from "../src/game/hero";

const quiet = [false, false, false, false] as const;
const zero: Rng = () => 0;

describe("aktiver Kampf ohne Auto", () => {
  it("heilt und stürmt im Standardkampf nur nach Tippen", () => {
    const low = startFight(pinned(10), 1, false);
    low.hp = 10;
    low.maxHp = 100;
    const untouched = fightStep(low, DT, { skill1: false, skill2: false, auto: false }, zero).state;
    expect(untouched.hp).toBe(10);
    expect(untouched.cd2).toBe(0);
    const healed = fightStep(untouched, DT, { skill1: false, skill2: true, auto: false }, zero).state;
    expect(healed.hp).toBe(30);
    expect(healed.cd2).toBeGreaterThan(0);

    const running = startFight(pinned(10), 1, false);
    running.gap = 40;
    const walking = fightStep(running, DT, { skill1: false, skill2: false, auto: false }, zero).state;
    expect(walking.charge).toBe(false);
    const rushed = fightStep(walking, DT, { skill1: true, skill2: false, auto: false }, zero).state;
    expect(rushed.charge).toBe(true);
  });

  it("löst Schutz und Heilung nur nach Tippen aus", () => {
    const calm = clash();
    calm.hp = 30;
    calm.maxHp = 100;
    advanceSkills(calm, ["breath", "ruhepol", null, null], quiet, false, zero, null);
    expect(calm.hp).toBe(30);
    advanceSkills(calm, ["breath", "ruhepol", null, null], [true, false, false, false], false, zero, null);
    expect(calm.hp).toBe(50);
    const rested = clash();
    rested.hp = 30;
    rested.maxHp = 100;
    advanceSkills(rested, ["ruhepol", null, null, null], [true, false, false, false], false, zero, null);
    expect(rested.hp).toBe(56);
    expect(rested.kit?.ruheRegenTicks).toBe(4);

    const exposed = hurt(50, 100);
    advanceSkills(exposed, ["standfest", null, null, null], quiet, false, zero, null);
    expect(exposed.hp).toBe(0);
    expect(exposed.kit?.cd[0]).toBe(0);
    const braced = hurt(50, 100);
    braced.foeAt = 100;
    advanceSkills(braced, ["standfest", null, null, null], [true, false, false, false], false, zero, null);
    braced.foeAt = braced.tick;
    advanceSkills(braced, ["standfest", null, null, null], quiet, false, zero, null);
    expect(braced.hp).toBe(6);
    expect(braced.kit?.standfest).toBeGreaterThan(0);

    const seen = hurt(50, 100);
    advanceSkills(seen, ["felsblick", null, null, null], quiet, false, zero, null);
    expect(seen.hp).toBe(0);
    const hidden = hurt(50, 100);
    hidden.foeAt = 100;
    advanceSkills(hidden, ["felsblick", null, null, null], [true, false, false, false], false, zero, null);
    hidden.foeAt = hidden.tick;
    advanceSkills(hidden, ["felsblick", null, null, null], quiet, false, zero, null);
    expect(hidden.hp).toBe(50);
    expect(hidden.kit?.miss).toBe(true);
    hidden.foeAt = hidden.tick;
    advanceSkills(hidden, ["felsblick", null, null, null], quiet, false, zero, null);
    expect(hidden.hp).toBe(50);
    expect(hidden.kit?.miss).toBe(false);

    const grounded = hurt(40, 100);
    grounded.dodge = 0;
    grounded.foeHp = 1_000;
    advanceSkills(grounded, ["mutsprung", null, null, null], quiet, false, () => 0.5, null);
    expect(grounded.hp).toBeLessThan(40);
    expect(grounded.kit?.mutsprung).toBe(0);
    const leaping = clash();
    leaping.damage = 10;
    leaping.foeHp = 1_000;
    leaping.foeAt = 100;
    advanceSkills(leaping, ["mutsprung", null, null, null], [true, false, false, false], false, () => 0.5, null);
    expect(leaping.foeHp).toBeCloseTo(1_000 - 16);
    expect(leaping.foeAt).toBe(112);
    expect(leaping.kit?.mutsprung).toBeGreaterThan(0);

    // Notfunke wirkt passiv 1× pro Kampf automatisch, wenn er im Loadout liegt
    const saved = hurt(20, 100);
    advanceSkills(saved, ["notfunke", null, null, null], quiet, false, zero, null);
    expect(saved.hp).toBe(15);
    expect(saved.kit?.spark).toBe(false);
    expect(saved.kit?.notfunkeDr).toBeGreaterThan(0);
    saved.foeAt = saved.tick;
    advanceSkills(saved, ["notfunke", null, null, null], quiet, false, zero, null);
    expect(saved.hp).toBe(0);
    expect(saved.phase).toBe("lost");
  });
});

function pinned(level: number): HeroStats {
  const stat = 4 + level;
  return heroStats({
    level,
    attributes: { STR: { total: stat }, DEX: { total: stat }, DEF: { total: stat }, END: { total: stat } },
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
