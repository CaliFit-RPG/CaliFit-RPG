import { describe, expect, it } from "vitest";
import { advanceSkills } from "../src/game/fight-skills";
import { startFight, type FightState, type Rng } from "../src/game/fight";
import { heroStats, type HeroStats } from "../src/game/hero";

const quiet: readonly boolean[] = [false, false, false, false];
const zero: Rng = () => 0;
const mid: Rng = () => 0.5;

describe("Fähigkeiten sperren sich nicht", () => {
  it("heilt im selben Tick und holt den zweiten Schlag erst danach", () => {
    const state = clash();
    state.foeHp = 500;
    state.hp = state.maxHp * 0.3;
    advanceSkills(state, ["wirbel", "breath", "donnerschlag", null], quiet, true, mid, null);
    expect(state.kit?.cd).toEqual([160, 240, 0, 0]);
    advanceSkills(state, ["wirbel", "breath", "donnerschlag", null], quiet, true, mid, null);
    expect(state.kit?.cd[2]).toBe(200);
  });

  it("lässt einen Handtipp hinter dem Schlag im selben Tick wirken", () => {
    const state = clash();
    advanceSkills(state, ["wirbel", "standfest", null, null], [true, true, false, false], false, zero, null);
    expect(state.kit?.cd[0]).toBe(160);
    expect(state.kit?.cd[1]).toBe(280);
    expect(state.kit?.standfest).toBeGreaterThan(0);
  });

  it("löst von zwei bereiten Schlägen nur den linken im ersten Tick aus", () => {
    const state = clash();
    state.damage = 10;
    state.foeHp = 500;
    advanceSkills(state, ["wirbel", "donnerschlag", null, null], quiet, true, zero, null);
    expect(state.kit?.cd[0]).toBe(160);
    expect(state.kit?.cd[1]).toBe(0);
  });
});

function clash(): FightState {
  const state = startFight(pinned(10), 1, false);
  state.phase = "fight";
  state.gap = 0;
  state.heroAt = 99_999;
  state.foeAt = 99_999;
  return state;
}

function pinned(level: number): HeroStats {
  const stat = 4 + level;
  return heroStats({
    level,
    attributes: { STR: { total: stat }, DEX: { total: stat }, DEF: { total: stat }, END: { total: stat } },
  });
}
