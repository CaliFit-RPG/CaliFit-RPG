import { describe, expect, it } from "vitest";
import { simulateLoadout } from "../src/game/fight-skills";
import { heroStats, type HeroStats } from "../src/game/hero";
import { DEFAULT_LOADOUT, type SkillId } from "../src/game/skills";

const extra: SkillId[] = [
  "standfest",
  "wirbel",
  "spurt",
  "mutsprung",
  "felsblick",
  "donnerschlag",
  "ruhepol",
  "notfunke",
  "glueckspfad",
  "lichtfunke",
  "sternenkomet",
  "schattenzwilling",
  "titanenbollwerk",
  "phoenixherz",
];

describe("Siegraten der neuen Fähigkeiten", () => {
  it("verbessert die Siegchance gegen Gebietsbosse ohne schädigende Skills", () => {
    const base15 = rate(pinned(15), 20, DEFAULT_LOADOUT);
    const base25 = rate(pinned(25), 40, DEFAULT_LOADOUT);
    expect(base15).toBeGreaterThanOrEqual(120);
    const found: Record<string, [number, number, number]> = {};
    for (const id of extra) {
      const slots = ["charge", "breath", id, null] as const;
      found[id] = [rate(pinned(10), 20, slots), rate(pinned(15), 20, slots), rate(pinned(25), 40, slots)];
    }
    expect(found.standfest[1]).toBeGreaterThanOrEqual(base15);
    expect(found.wirbel[1]).toBeGreaterThanOrEqual(base15);
    expect(found.spurt[1]).toBeGreaterThanOrEqual(base15);
    expect(found.donnerschlag[1]).toBeGreaterThanOrEqual(base15);
    expect(found.ruhepol[1]).toBeGreaterThanOrEqual(base15);
    expect(found.notfunke[1]).toBeGreaterThanOrEqual(base15);
    expect(found.lichtfunke[1]).toBeGreaterThanOrEqual(base15);
    expect(found.glueckspfad[1]).toBe(base15);
    expect(found.glueckspfad[2]).toBe(base25);
    expect(found.sternenkomet[2]).toBeGreaterThanOrEqual(base25);
    expect(found.schattenzwilling[2]).toBeGreaterThanOrEqual(base25);
    expect(found.titanenbollwerk[2]).toBeGreaterThanOrEqual(base25);
    expect(found.phoenixherz[2]).toBeGreaterThanOrEqual(base25);
  });
});

function rate(hero: HeroStats, stage: number, slots: readonly (SkillId | null)[]): number {
  let wins = 0;
  for (let seed = 1; seed <= 200; seed += 1) {
    const result = simulateLoadout(hero, stage, seed, true, slots);
    if (result.won) {
      wins += 1;
    }
  }
  return wins;
}

function pinned(level: number): HeroStats {
  const stat = 4 + level;
  return heroStats({
    level,
    attributes: { STR: { total: stat }, DEX: { total: stat }, DEF: { total: stat }, END: { total: stat } },
  });
}
