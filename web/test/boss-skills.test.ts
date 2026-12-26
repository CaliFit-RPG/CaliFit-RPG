import { describe, expect, it } from "vitest";
import {
  BOSS_SKILL_META,
  bossSkillForCycle,
  isAreaBossFight,
  planBossAttack,
  type BossSkillId,
} from "../src/game/boss-skills";
import {
  bossDamageTakenMult,
  bossUpcomingSkill,
  DT,
  elapsedS,
  fightStep,
  FOE_GAP,
  mulberry32,
  nextFoeGap,
  resolveBossAttack,
  simulate,
  startFight,
  type FightInput,
  type FloatText,
} from "../src/game/fight";
import { fightStepLoadout } from "../src/game/fight-skills";
import { heroStats } from "../src/game/hero";

const quiet: FightInput = { skill1: false, skill2: false, auto: false };

function testHero(level = 25) {
  return heroStats({
    level,
    attributes: {
      STR: { total: 10 + level },
      DEX: { total: 10 + level },
      DEF: { total: 10 + level },
      END: { total: 12 + level },
    },
  });
}

describe("Miniboss- und Gebietsboss-Fähigkeiten", () => {
  it("hinterlegt für alle 6 Boss-Fähigkeiten Meta-Daten für Telegraph und Zielanker", () => {
    const ids: readonly BossSkillId[] = [
      "wuchtschlag",
      "panzerhaut",
      "heilschub",
      "sturmhieb",
      "kriegsruf",
      "dornenwelle",
    ];
    for (const id of ids) {
      const meta = BOSS_SKILL_META[id];
      expect(meta.id).toBe(id);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.tint.startsWith("#")).toBe(true);
      expect(meta.target === "hero" || meta.target === "foe").toBe(true);
    }
  });

  it("hält Etappe 1 sanft bei Wuchtschlag und rotiert Minibosse ab Etappe 2", () => {
    expect(isAreaBossFight(1, true)).toBe(false);
    expect(bossSkillForCycle(1, true, 0)).toBe("wuchtschlag");
    expect(bossSkillForCycle(1, true, 1)).toBe("wuchtschlag");

    expect(bossSkillForCycle(2, true, 0)).toBe("wuchtschlag");
    expect(bossSkillForCycle(2, true, 1)).toBe("heilschub");
    expect(bossSkillForCycle(2, true, 2)).toBe("panzerhaut");
    expect(bossSkillForCycle(2, true, 3)).toBe("sturmhieb");
  });

  it("gibt Gebietsbossen abwechselnde Biom-Paare (Wald, Küste, Gebirge) bei Schlag 3 und 5", () => {
    expect(isAreaBossFight(20, true)).toBe(true);
    expect(isAreaBossFight(20, false)).toBe(false);
    expect(bossSkillForCycle(20, true, 0)).toBe("wuchtschlag");
    expect(bossSkillForCycle(20, true, 1)).toBe("heilschub");
    expect(bossSkillForCycle(40, true, 0)).toBe("sturmhieb");
    expect(bossSkillForCycle(40, true, 1)).toBe("panzerhaut");
    expect(bossSkillForCycle(60, true, 0)).toBe("dornenwelle");
    expect(bossSkillForCycle(60, true, 1)).toBe("kriegsruf");
  });

  it("kündigt kommende Boss-Fähigkeit bei Gebietsbossen vor Schlag 3 und Schlag 5 während 1,0s Ausholen an", () => {
    const state = startFight(testHero(15), 40, true);
    state.index = 9;
    state.phase = "fight";
    state.bossHits = 2; // Schlag 3 -> sturmhieb auf Etappe 40
    state.tick = 100;
    state.foeAt = 125;
    expect(bossUpcomingSkill(state)).toBeNull();
    state.foeAt = 120;
    expect(bossUpcomingSkill(state)).toBe("sturmhieb");
    state.bossHits = 4; // Schlag 5 -> panzerhaut auf Etappe 40
    expect(bossUpcomingSkill(state)).toBe("panzerhaut");
  });

  it("aktiviert Panzerhaut-Schild und läuft nach Ablaufdauer sauber ab", () => {
    const state = startFight(testHero(20), 40, true);
    state.index = 9;
    state.phase = "fight";
    state.bossHits = 4; // Schlag 5 (Zyklus 1) auf Etappe 40 -> panzerhaut
    state.tick = 100;
    const floats: FloatText[] = [];
    resolveBossAttack(state, floats);
    expect(state.bossCastSkill).toBe("panzerhaut");
    expect(bossDamageTakenMult(state)).toBeLessThan(1);
    state.tick = state.bossShieldUntil ?? 0;
    expect(bossDamageTakenMult(state)).toBe(1);
  });

  it("heilt Boss über Heilschub gedeckelt auf Max-HP und erzeugt bossHeal-Float", () => {
    const state = startFight(testHero(15), 20, true);
    state.index = 9;
    state.phase = "fight";
    state.bossHits = 4; // Schlag 5 (Zyklus 1) auf Etappe 20 -> heilschub
    state.foeHp = Math.floor(state.foeMax * 0.5);
    const floats: FloatText[] = [];
    resolveBossAttack(state, floats);
    expect(state.bossCastSkill).toBe("heilschub");
    expect(floats.some((f) => f.kind === "bossHeal" && f.amount > 0)).toBe(true);
    expect(state.foeHp).toBeLessThanOrEqual(state.foeMax);

    // Voll geheilter Boss erzeugt keinen 0er-Heal-Float
    state.bossHits = 4;
    state.foeHp = state.foeMax;
    const fullFloats: FloatText[] = [];
    resolveBossAttack(state, fullFloats);
    expect(fullFloats.some((f) => f.kind === "bossHeal")).toBe(false);
  });

  it("wendet Sturmhieb-Doppelschlag, Kriegsruf-Tempo und Dornenwelle-Verzögerung korrekt an", () => {
    const sturmPlan = planBossAttack({ stage: 40, boss: true, hitIndex: 2, furyActive: false });
    expect(sturmPlan.skill).toBe("sturmhieb");
    expect(sturmPlan.hits).toHaveLength(2);

    const furyState = startFight(testHero(30), 60, true);
    furyState.index = 9;
    furyState.phase = "fight";
    furyState.tick = 50;
    furyState.heroAt = 60;
    furyState.bossHits = 2; // Schlag 3 (Zyklus 0) auf Etappe 60 -> dornenwelle
    resolveBossAttack(furyState, null);
    expect(furyState.bossCastSkill).toBe("dornenwelle");
    expect(furyState.heroAt).toBe(70);

    furyState.bossHits = 4; // Schlag 5 (Zyklus 1) auf Etappe 60 -> kriegsruf
    resolveBossAttack(furyState, null);
    expect(furyState.bossCastSkill).toBe("kriegsruf");
    expect(nextFoeGap(furyState)).toBe(FOE_GAP - 3);
    const followPlan = planBossAttack({ stage: 60, boss: true, hitIndex: 5, furyActive: true });
    expect(followPlan.hits[0]).toBeGreaterThan(0.8);
  });

  it("bricht Sturmhieb-Kombo im Loadout sauber ab, wenn der Held durch Treffer 1 fällt", () => {
    const hero = testHero(15);
    const state = startFight(hero, 40, true);
    state.index = 9;
    state.phase = "fight";
    state.bossHits = 2; // sturmhieb (2 Hits)
    state.foeAt = 1;
    state.tick = 0;
    state.hp = 1;
    state.dodge = 0;
    state.block = 0;
    const { floats, state: next } = fightStepLoadout(
      state,
      DT,
      { auto: false, slots: ["charge", "breath", null, null] },
      () => 0.99,
    );
    expect(next.phase).toBe("lost");
    expect(floats.filter((f) => f.kind === "hurt")).toHaveLength(1);
  });

  it("hält simulate und schrittweises fightStep auf Miniboss- und Gebietsboss-Etappen bit-identisch", () => {
    const hero = testHero(25);
    for (const [stage, boss] of [
      [2, true],
      [3, true],
      [4, true],
      [20, true],
      [40, true],
      [60, true],
    ] as const) {
      const fast = simulate(hero, stage, 17, boss);
      let state = startFight(hero, stage, boss);
      const rng = mulberry32(17);
      let steps = 0;
      const auto: FightInput = { ...quiet, auto: true };
      while (state.phase !== "won" && state.phase !== "lost" && steps < 40_000) {
        state = fightStep(state, DT, auto, rng).state;
        steps += 1;
      }
      expect(fast.won, `stage ${stage}`).toBe(state.phase === "won");
      expect(fast.defeated, `stage ${stage}`).toBe(state.defeated);
      expect(fast.elapsed, `stage ${stage}`).toBeCloseTo(elapsedS(state), 6);
    }
  });
});
