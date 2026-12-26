import { describe, expect, it } from "vitest";
import { areaById, monsterLevel } from "../src/game/areas";
import { bossSkillForCycle, isAreaBossFight } from "../src/game/boss-skills";
import { DT, MOOR_JUMP_DMG_MULT, MOOR_JUMP_INTERVAL_TICKS, fightStep, mulberry32, startFight } from "../src/game/fight";
import { fightStepLoadout } from "../src/game/fight-skills";
import { heroStats } from "../src/game/hero";
import { AREA_MONSTERS, kindFor } from "../src/game/monsters";
import { uniqueById, uniqueForStage } from "../src/game/uniques";
import { APP_VERSION } from "../src/version";
import { combatActiveBuffs } from "../src/ui/combat-hud-model";
import { UI_AREA_CAP, UI_STAGE_CAP, shownAreas } from "../src/ui/mission-choice";

function testHero(level = 28) {
  return heroStats({
    level,
    attributes: {
      STR: { total: 40 },
      DEX: { total: 35 },
      DEF: { total: 30 },
      END: { total: 35 },
    },
  });
}

describe("Gebiet 4 Modder-Moor, König Quakbart & Moorläufer-Stiefel (0.32.0)", () => {
  it("schaltet Gebiet 4 (Etappen 61–80, St. 26–28) mit Modder-Moor & König Quakbart frei", () => {
    expect(APP_VERSION).toBe("1.7.0");
    expect(UI_AREA_CAP).toBe(5);
    expect(UI_STAGE_CAP).toBe(100);
    expect(shownAreas().map((a) => a.id)).toEqual([1, 2, 3, 4, 5]);

    const moor = areaById(4);
    expect(moor).toMatchObject({ id: 4, name: "Modder-Moor", art: "moor", first: 61, last: 80, lMin: 26, lMax: 28, boss: 80 });
    expect(monsterLevel(61)).toBe(26);
    expect(monsterLevel(80)).toBe(28);

    expect(AREA_MONSTERS.find((p) => p.areaId === 4)?.species).toHaveLength(7);
    expect(kindFor(61, 1)?.kindId).toBe("moorfrosch");
    expect(kindFor(80, 9)).toMatchObject({ kindId: "koenig-quakbart", role: "boss" });

    expect(isAreaBossFight(80, true)).toBe(true);
    expect(bossSkillForCycle(80, true, 0)).toBe("panzerhaut");
    expect(bossSkillForCycle(80, true, 1)).toBe("heilschub");
    expect(bossSkillForCycle(80, true, 2)).toBe("dornenwelle");
    expect(bossSkillForCycle(80, true, 3)).toBe("panzerhaut");

    const boots = uniqueForStage(80);
    expect(boots).toMatchObject({
      uniqueId: "moorlaeufer",
      name: "Moorläufer-Stiefel",
      slot: "schuhe",
      areaId: 4,
      bossStage: 80,
      ilvl: 28,
      bonus: { life: 10, dodge: 6, dmg: 6 },
    });
    expect(uniqueById("moorlaeufer")?.legendaryPower?.id).toBe("moorlaeufer_jump");
  });

  it("löst Moor-Sprung alle 8 s im Kampf aus: garantiertes Ausweichen & +40 % Gegensprung-Schaden", () => {
    const hero = { ...testHero(28), dodge: 0, critChance: 0, critMult: 1.5 };
    let state = startFight(hero, 61, false, { uniques: ["moorlaeufer"], waves: 1 });
    state.phase = "fight";
    state.gap = 0;
    state.foeHp = 50_000;
    state.foeMax = 50_000;
    state.foeDmg = 100;
    state.heroAt = 9999;
    state.foeAt = 9999;

    // 159 Ticks vergehen: noch kein Sprung
    const rng = mulberry32(42);
    for (let i = 0; i < MOOR_JUMP_INTERVAL_TICKS - 1; i += 1) {
      state = fightStep(state, DT, { skill1: false, skill2: false, auto: false }, rng).state;
    }
    expect(state.moorJumpSeq).toBe(0);
    expect(state.moorJumpDodge).toBe(false);

    // 160. Tick (8,0 s): Moor-Sprung löst aus!
    const jumpStep = fightStep(state, DT, { skill1: false, skill2: false, auto: false }, rng);
    state = jumpStep.state;
    expect(state.moorJumpSeq).toBe(1);
    expect(state.moorJumpDodge).toBe(true);
    expect(state.moorJumpCounter).toBe(true);
    expect(state.moorJumpCd).toBe(MOOR_JUMP_INTERVAL_TICKS);
    expect(jumpStep.floats.some((f) => f.kind === "moorJump")).toBe(true);

    const buffsBefore = combatActiveBuffs({
      kit: undefined,
      frostShield: 0,
      puddleTicks: 0,
      stunTicks: 0,
      timeFreezeTicks: 0,
      moorJumpDodge: state.moorJumpDodge,
      moorJumpCounter: state.moorJumpCounter,
    });
    expect(buffsBefore.some((b) => b.label.includes("Sprung +40%"))).toBe(true);

    // Gegnerischer Angriff wird garantiert ausgewichen (trotz dodge=0)
    const hpBefore = state.hp;
    state.foeAt = state.tick + 1;
    const dodgeStep = fightStep(state, DT, { skill1: false, skill2: false, auto: false }, rng);
    state = dodgeStep.state;
    expect(state.hp).toBe(hpBefore);
    expect(state.moorJumpDodge).toBe(false);
    expect(dodgeStep.floats.some((f) => f.kind === "dodge")).toBe(true);
    expect(state.moorJumpCounter).toBe(true);

    // Nächster Heldenangriff verbraucht den +40-%-Gegensprung-Bonus
    const foeHpBefore = state.foeHp;
    state.heroAt = state.tick + 1;
    state = fightStep(state, DT, { skill1: false, skill2: false, auto: false }, mulberry32(7)).state;
    const jumpDealt = foeHpBefore - state.foeHp;
    expect(state.moorJumpCounter).toBe(false);

    // Vergleich ohne Moor-Sprung mit identischem Seed
    let plain = startFight(hero, 61, false, { waves: 1 });
    plain.phase = "fight";
    plain.gap = 0;
    plain.foeHp = 50_000;
    plain.foeMax = 50_000;
    plain.foeAt = 9999;
    plain.heroAt = plain.tick + 1;
    plain = fightStep(plain, DT, { skill1: false, skill2: false, auto: false }, mulberry32(7)).state;
    const plainDealt = 50_000 - plain.foeHp;
    expect(jumpDealt / plainDealt).toBeCloseTo(MOOR_JUMP_DMG_MULT, 1);
  });

  it("wirkt im Skill-Loadout-Pfad identisch für Ausweichen & Skill-Schaden", () => {
    const hero = { ...testHero(28), dodge: 0, critChance: 0, critMult: 1.5 };
    let state = startFight(hero, 61, false, { uniques: ["moorlaeufer"], waves: 1 });
    state.phase = "fight";
    state.gap = 0;
    state.foeHp = 50_000;
    state.foeMax = 50_000;
    state.heroAt = 9999;
    state.foeAt = 9999;
    state.moorJumpCd = 1;

    const slots = ["wuchthieb", null, null, null] as const;
    const rng = mulberry32(11);
    state = fightStepLoadout(state, DT, { auto: false, slots, pressed: [false, false, false, false] }, rng).state;
    expect(state.moorJumpDodge).toBe(true);
    expect(state.moorJumpCounter).toBe(true);

    state.foeAt = state.tick + 1;
    const hpBefore = state.hp;
    state = fightStepLoadout(state, DT, { auto: false, slots, pressed: [false, false, false, false] }, rng).state;
    expect(state.hp).toBe(hpBefore);
    expect(state.moorJumpDodge).toBe(false);

    const foeBefore = state.foeHp;
    state = fightStepLoadout(state, DT, { auto: false, slots, pressed: [true, false, false, false] }, mulberry32(3)).state;
    expect(foeBefore - state.foeHp).toBeGreaterThan(hero.damage * 2 * 1.2);
    expect(state.moorJumpCounter).toBe(false);
  });
});
