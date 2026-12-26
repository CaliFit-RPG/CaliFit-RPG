import { describe, expect, it } from "vitest";
import { baseValue, xpWholeToReach } from "../src/engine/mechanics";
import { mulberry32, startFight, wall, type FightState, type FloatText, type Rng } from "../src/game/fight";
import { advanceSkills, simulateLoadout, wallLoadout } from "../src/game/fight-skills";
import { heroStats, type HeroStats } from "../src/game/hero";
import { DEFAULT_LOADOUT, SKILLS, type SkillId } from "../src/game/skills";

function mkHero(level: number, stat = 4 + level, overrides?: Partial<HeroStats>): HeroStats {
  const base = heroStats({
    level,
    attributes: {
      STR: { total: stat },
      DEX: { total: stat },
      DEF: { total: stat },
      END: { total: stat },
    },
  });
  return { ...base, ...overrides };
}

function realisticHero(level: number): HeroStats {
  const xp = xpWholeToReach(level);
  const base = baseValue(Math.floor((xp * 10) / 4));
  const form = Math.floor(base * 0.5);
  const free = Math.max(0, level - 1);
  const q = Math.floor(free / 4);
  return heroStats({
    level,
    attributes: {
      STR: { total: base + form + q },
      DEX: { total: base + form + q },
      DEF: { total: base + form + q },
      END: { total: base + form + (free - 3 * q) },
    },
  });
}

function clash(hero = mkHero(10, 14, { damage: 10, damageMin: 7, damageMax: 13, critChance: 0.35, critMult: 2.2 })): FightState {
  const state = startFight(hero, 1, false);
  state.phase = "fight";
  state.gap = 0;
  state.heroAt = 99_999;
  state.foeAt = 99_999;
  state.foeHp = 5_000;
  state.foeMax = 5_000;
  return state;
}

const quiet = [false, false, false, false] as const;

describe("Skill-Krits, Waffenspanne, Buff-Synergien & Tier-Balancing (v0.30.9)", () => {
  it("lässt Wirbel mit echtem RNG + Waffenspanne unterschiedliche Einzeltreffer und gemischte Krits würfeln", () => {
    const sawMixedBurst = (() => {
      for (let seed = 1; seed <= 40; seed += 1) {
        const state = clash();
        const floats: FloatText[] = [];
        advanceSkills(state, ["wirbel", null, null, null], quiet, true, mulberry32(seed), floats);
        const amounts = floats.map((f) => f.amount);
        const kinds = floats.map((f) => f.kind);
        if (new Set(amounts).size >= 3 && kinds.includes("crit") && kinds.includes("hit")) {
          return { amounts, kinds };
        }
      }
      return null;
    })();

    expect(sawMixedBurst).not.toBeNull();
    expect(sawMixedBurst!.amounts).toHaveLength(4);
    expect(sawMixedBurst!.kinds).toContain("crit");
    expect(sawMixedBurst!.kinds).toContain("hit");

    // Jeder Treffer würfelt unabhängig (keine starr gekoppelte 4-4-4-4-Reihe)
    const state = clash();
    const floats: FloatText[] = [];
    advanceSkills(state, ["wirbel", null, null, null], quiet, true, mulberry32(7), floats);
    expect(floats).toHaveLength(4);
    expect(new Set(floats.map((f) => f.amount)).size).toBeGreaterThanOrEqual(2);
  });

  it("lässt jeden aktiven Einzel- & Multi-Hit-Skill kritisch treffen und respektiert die Waffenspanne", () => {
    const activeSkills: SkillId[] = [
      "charge",
      "wirbel",
      "flinkstich",
      "klingensturm",
      "zeitklinge",
      "donnerschlag",
      "lichtfunke",
      "giftklinge",
      "schildstoss",
      "kraftwelle",
      "erdbeben",
      "sternenkomet",
      "spaltklinge",
    ];
    // Niedriger RNG-Wert (0.05 < critChance 0.4) trifft auf Minimalrolle (damageMin = 8) und krittet
    const lowCritRng: Rng = () => 0.05;
    // Hoher RNG-Wert (0.95 >= critChance 0.4) trifft nahe damageMax = 16 ohne Krit
    const highNoCritRng: Rng = () => 0.95;

    for (const id of activeSkills) {
      const hero = mkHero(20, 20, { damage: 12, damageMin: 8, damageMax: 16, critChance: 0.4, critMult: 2.2 });

      const critState = clash(hero);
      const critFloats: FloatText[] = [];
      advanceSkills(critState, [id, null, null, null], [true, false, false, false], false, lowCritRng, critFloats);
      expect(critFloats.length, `${id} muss Treffer emittieren`).toBeGreaterThanOrEqual(1);
      expect(critFloats.every((f) => f.kind === "crit"), `${id} muss kritisch treffen`).toBe(true);

      const normState = clash(hero);
      const normFloats: FloatText[] = [];
      advanceSkills(normState, [id, null, null, null], [true, false, false, false], false, highNoCritRng, normFloats);
      expect(normFloats.every((f) => f.kind === "hit"), `${id} darf über Crit-Schwelle nicht kritten`).toBe(true);

      // Waffenspanne: High-Roll vs Mid-Roll skaliert spürbar
      const midState = clash(hero);
      advanceSkills(midState, [id, null, null, null], [true, false, false, false], false, () => 0.5, null);
      const midDmg = 5_000 - midState.foeHp;
      const highDmg = 5_000 - normState.foeHp;
      expect(highDmg, `${id} muss Waffenspanne (damageMax) nutzen`).toBeGreaterThan(midDmg * 1.2);
    }
  });

  it("verbindet Scharfblick, Mutsprung, Kampfrausch, Berserkerzorn, Seelenfeuer & Schatten-Zwilling mit aktiven Skills", () => {
    const hero = mkHero(30, 30, { damage: 100, damageMin: 100, damageMax: 100, critChance: 0.0, critMult: 2.0 });

    // Scharfblick verleiht Wirbel +45 % Krit-Chance & +0,5× Krit-Schaden -> rng=0.3 krittet und trifft mit 2.5×
    const withScharf = clash(hero);
    const scharfFloats: FloatText[] = [];
    advanceSkills(withScharf, ["scharfblick", "wirbel", null, null], [true, true, false, false], false, () => 0.3, scharfFloats);
    expect(scharfFloats).toHaveLength(4);
    expect(scharfFloats.every((f) => f.kind === "crit")).toBe(true);
    expect(5_000 - withScharf.foeHp).toBeCloseTo(4 * 100 * 0.75 * 2.5, 4);

    // Wuchthieb nutzt ebenfalls Scharfblick-Bonus-Kritschaden (+0.5× -> 2.5×)
    const wuchtBase = clash(hero);
    advanceSkills(wuchtBase, ["wuchthieb", null, null, null], [true, false, false, false], false, () => 0.5, null);
    const wuchtScharf = clash(hero);
    advanceSkills(wuchtScharf, ["scharfblick", "wuchthieb", null, null], [true, true, false, false], false, () => 0.5, null);
    expect(5_000 - wuchtBase.foeHp).toBeCloseTo(100 * 2.3 * 2.0, 4);
    expect(5_000 - wuchtScharf.foeHp).toBeCloseTo(100 * 2.3 * 2.5, 4);

    // Mutsprung, Kampfrausch, Seelenfeuer & Berserkerzorn erhöhen aktiven Skill-Schaden
    for (const buff of ["mutsprung", "kampfrausch", "seelenfeuer", "berserkerzorn"] as const) {
      const base = clash(hero);
      advanceSkills(base, ["donnerschlag", null, null, null], [true, false, false, false], false, () => 0.5, null);
      const buffed = clash(hero);
      advanceSkills(buffed, [buff, "donnerschlag", null, null], [true, false, false, false], false, () => 0.5, null);
      const afterBuff = 5_000 - buffed.foeHp;
      advanceSkills(buffed, [buff, "donnerschlag", null, null], [false, true, false, false], false, () => 0.5, null);
      const thunderPart = (5_000 - buffed.foeHp) - afterBuff;
      expect(thunderPart, `${buff} muss Donnerschlag verstärken`).toBeGreaterThan(5_000 - base.foeHp);
    }

    // Schatten-Zwilling löst 50 % Echo sowohl auf Wirbel als auch auf Donnerschlag aus
    const twinWhirl = clash(hero);
    const twinFloats: FloatText[] = [];
    advanceSkills(twinWhirl, ["schattenzwilling", "wirbel", null, null], [true, true, false, false], false, () => 0.5, twinFloats);
    expect(twinFloats).toHaveLength(5);
    expect(twinFloats[4]?.delayMs).toBe(420);
    expect(5_000 - twinWhirl.foeHp).toBeCloseTo(4 * 100 * 0.75 * 1.5, 4);

    const twinThunder = clash(hero);
    advanceSkills(twinThunder, ["schattenzwilling", "donnerschlag", null, null], [true, true, false, false], false, () => 0.5, null);
    expect(5_000 - twinThunder.foeHp).toBeCloseTo(100 * 2 * 1.5, 4);

    // Klingensturm (T3, 375 %) übertrifft Wirbel (T1, 300 %) deutlich
    const wirbelF = clash(hero);
    advanceSkills(wirbelF, ["wirbel", null, null, null], [true, false, false, false], false, () => 0.5, null);
    const klingenF = clash(hero);
    advanceSkills(klingenF, ["klingensturm", null, null, null], [true, false, false, false], false, () => 0.5, null);
    expect(5_000 - klingenF.foeHp).toBeGreaterThan(5_000 - wirbelF.foeHp);
  });

  it("nutzt Spaltklinge über 65 % Gegner-LP, spart zwischen 50 % und 65 % auf und richtet <= 50 % hin", () => {
    const high = clash(mkHero(25, 25, { damage: 20, critChance: 0 }));
    high.foeMax = 1_000;
    high.foeHp = 800;
    advanceSkills(high, ["spaltklinge", null, null, null], quiet, true, () => 0.5, null);
    expect(high.kit?.cd[0]).toBeGreaterThan(0);
    expect(800 - high.foeHp).toBeCloseTo(20 * 3.4, 4);

    const state = clash(mkHero(25, 25, { damage: 20, critChance: 0 }));
    state.foeMax = 1_000;
    state.foeHp = 600;
    advanceSkills(state, ["spaltklinge", null, null, null], quiet, true, () => 0.5, null);
    expect(state.kit?.cd[0] ?? 0).toBe(0);
    expect(state.foeHp).toBe(600);

    state.foeHp = 450;
    advanceSkills(state, ["spaltklinge", null, null, null], quiet, true, () => 0.5, null);
    expect(state.kit?.cd[0]).toBeGreaterThan(0);
    expect(450 - state.foeHp).toBeCloseTo(20 * 4.8, 4);
  });

  it("sichert streng monotone Tier-Stärke (T1 < T2 < T3 < T4 < T5) und lässt Default-simulate unverändert", () => {
    const h50 = realisticHero(50);
    const baseWall = wall(h50);
    const avgs: number[] = [];
    for (const tier of [1, 2, 3, 4, 5] as const) {
      const combatTierSkills = SKILLS.filter((s) => s.tier === tier && !s.ownedByDefault && s.id !== "glueckspfad" && s.id !== "goldregen");
      const totalGain = combatTierSkills.reduce((sum, s) => sum + (wallLoadout(h50, ["charge", "breath", s.id, null]) - baseWall), 0);
      avgs.push(totalGain / combatTierSkills.length);
    }
    expect(avgs[1]).toBeGreaterThan(avgs[0]);
    expect(avgs[2]).toBeGreaterThan(avgs[1]);
    expect(avgs[3]).toBeGreaterThan(avgs[2]);
    expect(avgs[4]).toBeGreaterThan(avgs[3]);

    // Default-Loadout läuft deterministisch über advanceSkills (kein getrennter Fast-Path)
    const body = mkHero(15, 20);
    const stepSim = simulateLoadout(body, 20, 7, true, DEFAULT_LOADOUT);
    expect(stepSim.won).toBe(true);
    expect(stepSim).toEqual(simulateLoadout(body, 20, 7, true, ["charge", "breath", "goldregen", null]));
  });
});
