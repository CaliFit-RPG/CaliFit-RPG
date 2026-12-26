import { describe, expect, it } from "vitest";
import { amountAccepted, basisTenths, commercialWholeXp, levelFormulaXp, xpWholeToReach } from "../src/engine/mechanics";
import { envelopeAccepted } from "../src/engine/entries";
import { canonicalEventJson, parseEventJson, parseStrictEventJson } from "../src/engine/json";
import { projectPerson } from "../src/engine/project";
import type { GameEvent } from "../src/engine/types";
import { areaById, monsterLevel, stageForMonster } from "../src/game/areas";
import { BOSS_SKILL_META } from "../src/game/boss-skills";
import { capBonusValue, type BonusName } from "../src/game/bonus-keys";
import { dropWeights, rollFullSet } from "../src/game/drops";
import { winterPeriodKeyFor, winterTreeProgress } from "../src/game/events";
import { familyBossMaxHp, familyBossStatus, weekGrowthFactor } from "../src/game/family-boss";
import { mulberry32, startFamilyBossFight, startFight } from "../src/game/fight";
import { advanceSkills, simulateLoadout } from "../src/game/fight-skills";
import { projectWeeklyGoals } from "../src/game/goals";
import { boostHero, goldWin, heroDps, heroStats } from "../src/game/hero";
import { idleGoldAmount } from "../src/game/idle";
import { goldOf, keysOf, skillNudge } from "../src/game/project-game";
import { SKILL_FACTS, skillLineText } from "../src/game/skill-facts";
import {
  SKILLS,
  notfunkeRevivePct,
  skillCdMult,
  skillPowerMult,
  skillStyleBonus,
  type SkillId,
} from "../src/game/skills";
import { WEAPON_ARCHETYPES } from "../src/game/weapons";
import { bonusFromGear, bossTrophy, planLevelStepUpgrade, planLevelUpgrade, planRarityUpgrade, rarityMainKey } from "../src/game/worn";
import { combatActiveBuffs } from "../src/ui/combat-hud-model";
import { skillUnlockEvent } from "../src/ui/journal";
import { UI_AREA_CAP, UI_STAGE_CAP } from "../src/ui/mission-choice";
import { diagnoseMissionDefeat, estimateMissionDifficulty } from "../src/ui/mission-screen-model";

function ev(
  id: string,
  personId: string,
  localDate: string,
  createdAt: string,
  payload: GameEvent["payload"],
): GameEvent {
  return {
    id,
    personId,
    deviceId: "01J00000000000000000000001",
    createdAt,
    localDate,
    schemaVersion: 1,
    payload,
  };
}

function sv(level: number, str: number, dex: number, def: number, end: number) {
  return {
    level,
    attributes: {
      STR: { total: str },
      DEX: { total: dex },
      DEF: { total: def },
      END: { total: end },
    },
  };
}

function makeGearHero(level: number, quality: 0 | 1 | 2 | 3 | 4 | 5 = 4) {
  const a = {
    str: 5 + Math.floor(level * 1.1),
    dex: 5 + Math.floor(level * 1.1),
    def: 5 + Math.floor(level * 1.1),
    end: 5 + Math.floor(level * 1.1),
  };
  const base = heroStats(sv(level, a.str, a.dex, a.def, a.end));
  const rng = mulberry32(1000 + level * 17 + quality);
  const items = rollFullSet(quality, rng, level);
  const bonus = bonusFromGear(items, level);
  const weapon = items.find((i) => i.slot === "waffe");
  const boosted = boostHero(base, {
    ...bonus,
    weaponSpeed: 1.08,
    weaponDamage: 0.95,
    weaponMin: weapon ? (2.6 + 0.58 * level) * 0.95 * 0.9 : undefined,
    weaponMax: weapon ? (2.6 + 0.58 * level) * 0.95 * 1.1 : undefined,
  });
  return { base, boosted };
}

function maxCappedHero(level: number, twoHand = false) {
  const per = 5 + Math.floor((level - 1) * 0.6) + Math.floor((level - 1) / 4);
  const base = heroStats(sv(level, per + 25, per, per, per));
  const maxBonus: Record<BonusName, number> = {
    dmg: 120,
    life: 120,
    armor: 40,
    block: twoHand ? 0 : 50,
    cdr: 35,
    thorns: 80,
    gold: 100,
    critChance: 55,
    critDmg: 240,
    dodge: 40,
    hit: 75,
    magicFind: 120,
  };
  const center = (2.6 + 0.58 * level) * (twoHand ? 1.44 : 1.15);
  return boostHero(base, {
    ...maxBonus,
    weaponSpeed: twoHand ? 0.74 : 0.9,
    weaponDamage: twoHand ? 1.44 : 1.15,
    weaponMin: center * (twoHand ? 0.72 : 0.76) * 1.08,
    weaponMax: center * (twoHand ? 1.28 : 1.24) * 1.08,
  });
}

describe("Audit Remediation 0.31.0", () => {
  it("keeps numerical stability, boundaries, and stage guards intact", () => {
    for (let l = 1; l <= 99; l += 1) {
      expect(xpWholeToReach(l)).toBe(commercialWholeXp(levelFormulaXp(l)));
    }
    expect(amountAccepted("PUSHUP", 0.5)).toBe(false);
    expect(amountAccepted("PUSHUP", 15)).toBe(true);
    expect(basisTenths("PLANK", 360)).toBeGreaterThan(0);
    expect(Number.isFinite(capBonusValue("dmg", Number.NaN))).toBe(true);
    expect(Number.isFinite(skillPowerMult(Number.NaN))).toBe(true);
    expect(Number.isFinite(skillCdMult(Number.NaN))).toBe(true);
    expect(idleGoldAmount(501, 10, 0, ["laubwacht"])).toBe(idleGoldAmount(500, 10, 0, ["laubwacht"]));
    expect(() =>
      startFamilyBossFight(heroStats(sv(10, 15, 15, 15, 15)), {
        bossId: "borkengolem",
        bossMaxHp: 1000,
        bossRemainingHp: 1000,
        teamCount: 0,
      }),
    ).not.toThrow();
    expect(() =>
      startFamilyBossFight({ ...heroStats(sv(10, 15, 15, 15, 15)), level: Number.NaN }, {
        bossId: "borkengolem",
        bossMaxHp: Number.NaN,
        bossRemainingHp: Number.NaN,
        teamCount: 0,
      }),
    ).not.toThrow();
  });

  it("ensures all 40 skill facts, Notfunke scaling, tied style bonus, and Seelenfinder 100th kill", () => {
    expect(SKILLS.every((s) => (SKILL_FACTS[s.id]?.length ?? 0) > 0)).toBe(true);
    expect(notfunkeRevivePct(2, 1.1)).toBeGreaterThan(notfunkeRevivePct(1, 1.1));
    expect(notfunkeRevivePct(13, 1.0)).toBeLessThanOrEqual(55);
    expect(skillLineText({ icon: "hourglass", form: "sec", n: 3 }, 10, 1, "standfest")).toContain("3s");
    expect(skillLineText({ icon: "hourglass", form: "sec", n: 3 }, 10, 14, "standfest")).toBe("4,3s");
    expect(skillStyleBonus("charge", { str: 20, dex: 20, def: 10, end: 10 })).toBe(0.05);

    const hero = heroStats(sv(10, 16, 15, 15, 15));
    const ringState = startFight(hero, 1, false, { uniques: ["seelenfinder"], ringCharges: 0 });
    const rng = mulberry32(42);
    let killsForFirstDrop = 0;
    for (let t = 0; t < 10_000; t += 1) {
      ringState.foeHp = 1;
      ringState.phase = "fight";
      advanceSkills(ringState, ["charge", "breath", null, null], [false, false, false, false], true, rng, null);
      const nextPhase = (ringState as { phase: string }).phase;
      if (nextPhase === "fade" || nextPhase === "won") {
        killsForFirstDrop += 1;
        if ((ringState.ringDropSeq ?? 0) > 0) break;
        ringState.index = 1;
        ringState.phase = "fight";
      }
    }
    expect(killsForFirstDrop).toBe(100);
  });

  it("prevents permanent boss stunlocks and solo one-shots of a 4-player family boss", () => {
    const hero99 = maxCappedHero(99, false);
    const lv13 = Object.fromEntries(SKILLS.map((s) => [s.id, 13])) as Record<SkillId, number>;
    const stunState = startFight(hero99, 100, true, { uniques: ["zeitgreifer", "donnerkeil"] });
    stunState.skillLevels = lv13;
    const rng = mulberry32(1);
    let maxStunCapObserved = 0;
    for (let t = 0; t < 5000 && stunState.phase !== "won" && stunState.phase !== "lost"; t += 1) {
      advanceSkills(stunState, ["zeitklinge", "erdbeben", "schildstoss", "donnerschlag"], [false, false, false, false], true, rng, null);
      if (stunState.index === 9) {
        maxStunCapObserved = Math.max(maxStunCapObserved, stunState.bossStunCount ?? 0);
      }
    }
    expect(maxStunCapObserved).toBeLessThanOrEqual(3);

    const lv50Gear = makeGearHero(50, 3).boosted;
    const tierLoadoutFactor50 = 1.45 + Math.min(1.55, Math.floor(50 / 10) * 0.31);
    const maxHp4pLv50 =
      Math.round((4 * 10 * Math.round(heroDps(lv50Gear) * 24 * tierLoadoutFactor50 * weekGrowthFactor(50))) / 100) * 100;
    const hero50_2h = maxCappedHero(50, true);
    const raid50 = startFamilyBossFight(hero50_2h, {
      bossId: "borkengolem",
      bossRemainingHp: maxHp4pLv50,
      bossMaxHp: maxHp4pLv50,
      teamCount: 3,
      uniques: ["zeitgreifer", "sturmherz"],
    });
    raid50.skillLevels = lv13;
    const rRng = mulberry32(7);
    for (let t = 0; t < 2000 && raid50.phase !== "won" && raid50.phase !== "lost"; t += 1) {
      advanceSkills(raid50, ["kampfrausch", "berserkerzorn", "schattenzwilling", "zeitklinge"], [false, false, false, false], true, rRng, null);
    }
    expect(raid50.phase).not.toBe("won");
  });

  it("preserves dual-wield DPS parity, deterministic rarity upgrades, Hamilton drop weights, and Lv1 start", () => {
    const lv30 = heroStats(sv(30, 40, 25, 25, 25));
    const wCenter = 2.6 + 0.58 * 30;
    const schwert = WEAPON_ARCHETYPES.waffe[0];
    const hammer = WEAPON_ARCHETYPES.zweihand[1];
    const dualDmg = schwert.damageMult * 0.93;
    const dualSpd = schwert.speedMult * 1.1;
    const dualBoosted = boostHero(lv30, {
      dmg: 0,
      life: 0,
      block: 0,
      weaponSpeed: dualSpd,
      weaponDamage: dualDmg,
      weaponMin: wCenter * dualDmg * 0.9,
      weaponMax: wCenter * dualDmg * 1.1,
    });
    const hammerBoosted = boostHero(lv30, {
      dmg: 0,
      life: 0,
      block: 0,
      weaponSpeed: hammer.speedMult,
      weaponDamage: hammer.damageMult,
      weaponMin: wCenter * hammer.damageMult * 0.72,
      weaponMax: wCenter * hammer.damageMult * 1.28,
    });
    const ratioDiff = Math.abs(heroDps(dualBoosted) - heroDps(hammerBoosted)) / heroDps(hammerBoosted);
    expect(ratioDiff).toBeLessThanOrEqual(0.12);

    const armor = {
      itemId: "01J00000000000000000000055",
      name: "Lederwams",
      slot: "ruestung" as const,
      quality: 1 as const,
      ilvl: 20,
      bonus: { life: 10, critChance: 5 },
    };
    const beforeSer = planRarityUpgrade(armor, 40, 123);
    const fakeEvent = ev("01J00000000000000000000009", "p1", "2026-12-01", "2026-12-01T10:00:00Z", {
      type: "MissionCompleted",
      missionId: "w40",
      stage: 40,
      stars: 1,
      won: true,
      durationS: 30,
      rulesVersion: 2,
      goldDelta: 100,
      keyUsed: true,
      loot: [armor],
    });
    const parsed = parseEventJson(canonicalEventJson(fakeEvent), Date.parse("2026-12-01T10:05:00Z"));
    const rtArmor = parsed?.payload.type === "MissionCompleted" ? parsed.payload.loot[0] : armor;
    expect(planRarityUpgrade(rtArmor, 40, 123)?.bonus).toEqual(beforeSer?.bonus);

    for (const mf of [0, 50, 100, 103, 120, 150, 180]) {
      const weights = dropWeights(true, mf);
      expect(weights.reduce((a, b) => a + b, 0)).toBe(10_000);
    }

    const naked1 = heroStats(sv(1, 5, 5, 5, 5));
    let wins = 0;
    for (let s = 1; s <= 100; s += 1) {
      if (simulateLoadout(naked1, 1, s, false, ["charge", "breath", null, null]).won) wins += 1;
    }
    expect(wins).toBeGreaterThanOrEqual(95);
  });

  it("enforces keys, 1% boss floor, winter date guard, drifted event rejection, raw-XP goals, and Wave 3-4 UI helpers", () => {
    const day = "2026-12-07";
    const jog60 = [ev("01J00000000000000000000301", "p1", day, `${day}T10:00:00Z`, { type: "ExerciseLogged", exercise: "JOG", amount: 60 })];
    const jog1x5 = [ev("01J00000000000000000000310", "p1", day, `${day}T10:00:00Z`, { type: "ExerciseLogged", exercise: "JOG", amount: 5 })];
    const jog3x3 = [
      ev("01J00000000000000000000311", "p1", day, `${day}T10:00:00Z`, { type: "ExerciseLogged", exercise: "JOG", amount: 3 }),
      ev("01J00000000000000000000312", "p1", day, `${day}T10:05:00Z`, { type: "ExerciseLogged", exercise: "JOG", amount: 3 }),
      ev("01J00000000000000000000313", "p1", day, `${day}T10:10:00Z`, { type: "ExerciseLogged", exercise: "JOG", amount: 3 }),
    ];
    expect(keysOf(jog60, "p1")).toBe(1);
    expect(keysOf(jog1x5, "p1")).toBe(0);
    expect(keysOf(jog3x3, "p1")).toBe(1);

    const fbBase = [ev("01J00000000000000000000401", "p1", "2026-12-01", "2026-12-01T08:00:00Z", { type: "MemberAdded", memberId: "p1", name: "P1", role: "admin" })];
    const maxHp = familyBossMaxHp(fbBase, ["p1"], day);
    const fbStat = familyBossStatus({
      events: [
        ...fbBase,
        ev("01J00000000000000000000402", "p1", day, `${day}T08:00:00Z`, {
          type: "BossAttacked",
          bossId: "borkengolem",
          weekKey: "2026-W50",
          damage: maxHp - 1,
          durationS: 60,
          goldDelta: 0,
        }),
      ],
      personId: "p1",
      day,
      memberIds: ["p1"],
      nameById: { p1: "P1" },
    });
    expect(fbStat.remainingHp).toBe(1);
    expect(fbStat.hpPercent).toBeGreaterThanOrEqual(1);
    expect(fbStat.dealtPercent).toBeLessThanOrEqual(99);
    expect(fbStat.defeated).toBe(false);

    const winterEvents = [
      ev("01J00000000000000000000501", "p1", "2026-12-01", "2026-12-01T08:00:00Z", { type: "MemberAdded", memberId: "p1", name: "P1", role: "admin" }),
      ev("01J00000000000000000000502", "p1", "2026-12-10", "2026-12-10T08:00:00Z", { type: "ExerciseLogged", exercise: "PUSHUP", amount: 20 }),
    ];
    expect(winterTreeProgress(winterEvents, "p1", "2026-12-02").stars).toBe(0);

    const win2000 = ev("01J00000000000000000000603", "p1", "2026-12-01", "2026-12-01T08:02:00Z", {
      type: "MissionCompleted",
      missionId: "w1",
      stage: 1,
      stars: 1,
      won: true,
      durationS: 30,
      rulesVersion: 2,
      goldDelta: 2000,
      keyUsed: true,
      loot: [],
    });
    const drifted = ev("01J00000000000000000000604", "p1", "2026-12-01", "2099-01-01T08:00:00Z", { type: "PointsReset", goldSpent: 700 });
    const parsedDrift = parseEventJson(canonicalEventJson(drifted));
    expect(parsedDrift).not.toBeNull();
    expect(envelopeAccepted(parsedDrift!)).toBe(false);
    expect(goldOf([win2000, parsedDrift!], "p1")).toBe(2000);
    expect(projectPerson("p1", [], "2026-12-01").level).toBe(1);

    const goalEvents: GameEvent[] = [
      ev("01J00000000000000000007000", "p1", "2026-09-28", "2026-09-28T08:00:00Z", { type: "MemberAdded", memberId: "p1", name: "P1", role: "admin" }),
    ];
    let gIdx = 1;
    const startDate = new Date("2026-09-28T00:00:00Z");
    for (let w = 0; w < 10; w += 1) {
      for (const dOff of [0, 2, 4]) {
        const d = new Date(startDate.getTime() + (w * 7 + dOff) * 86400_000).toISOString().slice(0, 10);
        goalEvents.push(
          ev(`01J00000000000000000007${String(gIdx++).padStart(3, "0")}`, "p1", d, `${d}T10:00:00Z`, {
            type: "ExerciseLogged",
            exercise: "PUSHUP",
            amount: 100,
          }),
        );
      }
    }
    for (const [idxDay, d] of ["2026-12-07", "2026-12-08", "2026-12-09"].entries()) {
      goalEvents.push(
        ev(`01J0000000000000000000080${idxDay}`, "p1", d, `${d}T10:00:00Z`, {
          type: "ExerciseLogged",
          exercise: "PUSHUP",
          amount: 89,
        }),
      );
    }
    const xpGoal = projectWeeklyGoals(goalEvents, "p1", "2026-12-09").personal.find((g) => g.id === "personal-xp");
    expect(xpGoal?.done).toBe(false);

    // Wave 3-4 UI helpers: voll ausgebaute Gebiete 1-5 sichtbar
    expect(UI_AREA_CAP).toBe(5);
    expect(UI_STAGE_CAP).toBe(100);
    expect(areaById(1)?.name).toBe("Räuberwald");
    expect(areaById(3)?.name).toBe("Windgebirge");
    expect(areaById(4)?.name).toBe("Modder-Moor");
    const buffs = combatActiveBuffs({
      frostShield: 0,
      puddleTicks: 0,
      stunTicks: 0,
      timeFreezeTicks: 0,
      kit: {
        cd: [0, 0, 0, 0],
        standfest: 0,
        mutsprung: 0,
        spark: false,
        spurt: false,
        spurtFight: 1,
        miss: false,
        missCharges: 2,
        giftTicks: 6,
      },
    });
    expect(buffs.map((b) => b.label)).toContain("Gift 4,5s");
    expect(buffs.map((b) => b.label)).toContain("Spurt");
    expect(buffs.map((b) => b.label)).toContain("Felsblick ×2");

    expect(estimateMissionDifficulty({ hero: heroStats(sv(1, 5, 5, 5, 5)), stage: 1, boss: false, slots: ["charge", "breath", null, null] })).toBe("easy");
    expect(estimateMissionDifficulty({ hero: heroStats(sv(1, 5, 5, 5, 5)), stage: 120, boss: true, slots: ["charge", "breath", null, null] })).toBe("hard");
    expect(
      diagnoseMissionDefeat({ heroLevel: 2, stage: 25, waveIndex: 4, totalWaves: 9, foeHp: 45, foeMax: 100, durationS: 10 }).tip,
    ).toContain(String(monsterLevel(25)));
    expect(goldWin(stageForMonster(10))).toBeGreaterThan(0);
  });

  it("enforces Wave A–C re-audit fixes (strict JSON, path-independent upgrades, umhang, pity, DR, winter period, diagnosis)", () => {
    const invalidId = canonicalEventJson(ev("not-a-ulid", "p1", "2026-12-01", "2026-12-01T10:00:00Z", { type: "ExerciseLogged", exercise: "PUSHUP", amount: 10 }));
    expect(parseStrictEventJson(invalidId)).toBeNull();
    const invalidCal = JSON.stringify({
      id: "01J00000000000000000000901",
      type: "IdleCollected",
      personId: "p1",
      deviceId: "01J00000000000000000000001",
      createdAt: "2026-12-01T10:00:00Z",
      localDate: "2026-12-01",
      schemaVersion: 1,
      payload: { rulesVersion: 1, fromTs: "2026-02-30T10:00:00Z", toTs: "2026-03-01T10:00:00Z", goldDelta: 1, materials: 0 },
    });
    expect(parseStrictEventJson(invalidCal)).toBeNull();

    expect(winterPeriodKeyFor("2026-12-24")).toBe("2026-12-01");
    expect(winterPeriodKeyFor("2027-12-24")).toBe("2027-12-01");

    const cloak = { itemId: "01J00000000000000000000911", slot: "umhang" as const, ilvl: 10, quality: 1 as const, bonus: { dmg: 10, critChance: 5 } };
    expect(rarityMainKey(cloak)).toBe("dmg");
    expect(planRarityUpgrade(cloak, 20, 42)?.bonus.dmg).toBe(11);

    const oldWeapon = { itemId: "01J00000000000000000000912", slot: "waffe" as const, ilvl: 10, quality: 2 as const, bonus: { dmg: 5 } };
    expect(planLevelStepUpgrade(oldWeapon, 50, 10)?.goldSpent).toBe(planLevelStepUpgrade(oldWeapon, 50, 200)?.goldSpent);
    expect(planLevelUpgrade(oldWeapon, 50, 10)?.goldSpent).toBe(planLevelUpgrade(oldWeapon, 50, 200)?.goldSpent);

    let missSeed = 1;
    while (bossTrophy({ events: [], personId: "Held1", stage: 20, won: true, keyed: true, seed: missSeed }) !== null) {
      missSeed += 1;
    }
    const singleClear = ev("01J00000000000000000000920", "Held1", "2026-12-01", "2026-12-01T10:00:00Z", {
      type: "MissionCompleted",
      missionId: "w20",
      stage: 20,
      stars: 1,
      won: true,
      durationS: 30,
      rulesVersion: 2,
      goldDelta: 10,
      keyUsed: true,
      loot: [],
    });
    expect(bossTrophy({ events: Array.from({ length: 50 }, () => singleClear), personId: "Held1", stage: 20, won: true, keyed: true, seed: missSeed })).toBeNull();
    const dry49 = Array.from({ length: 49 }, (_, i) =>
      ev(`01J000000000000000000093${String(i).padStart(2, "0")}`, "Held1", "2026-12-01", `2026-12-01T10:${String(i).padStart(2, "0")}:00Z`, {
        type: "MissionCompleted",
        missionId: "w20",
        stage: 20,
        stars: 1,
        won: true,
        durationS: 30,
        rulesVersion: 2,
        goldDelta: 10,
        keyUsed: true,
        loot: [],
      }),
    );
    expect(bossTrophy({ events: dry49, personId: "Held1", stage: 20, won: true, keyed: true, seed: missSeed })).toBeNull();

    const dry199AndBoss = [
      ...Array.from({ length: 199 }, (_, i) =>
        ev(`01J00000000000000000094${String(i).padStart(3, "0")}`, "Held1", "2026-12-01", "2026-12-01T10:00:00Z", {
          type: "MissionCompleted",
          missionId: "w19",
          stage: 19,
          stars: 1,
          won: true,
          durationS: 30,
          rulesVersion: 2,
          goldDelta: 10,
          keyUsed: true,
          loot: [],
        }),
      ),
      ev("01J00000000000000000009599", "Held1", "2026-12-01", "2026-12-01T11:00:00Z", {
        type: "MissionCompleted",
        missionId: "w20",
        stage: 20,
        stars: 1,
        won: true,
        durationS: 30,
        rulesVersion: 2,
        goldDelta: 10,
        keyUsed: true,
        loot: [{ itemId: "01J00000000000000000009598", slot: "umhang", ilvl: 10, quality: 5, uniqueId: "laubwacht", bonus: { life: 8, dmg: 4 } }],
      }),
    ];
    expect(bossTrophy({ events: dry199AndBoss, personId: "Held1", stage: 19, won: true, keyed: true, seed: missSeed })).toBeNull();

    const tankHero = maxCappedHero(50, false);
    const tankFight = startFight(tankHero, 50, true);
    tankFight.phase = "fight";
    tankFight.dodge = 0;
    tankFight.block = 0;
    tankFight.heroAt = 99_999;
    tankFight.foeHp = 50_000;
    tankFight.foeDmg = 1000;
    tankFight.foeAt = 0;
    tankFight.kit = { cd: [0, 0, 0, 0], standfest: 50, mutsprung: 0, spurt: false, miss: false, spark: false, aegis: 50, frostpanzer: 50, weltenDef: 50 };
    const hpBefore = tankFight.hp;
    advanceSkills(tankFight, ["aegislicht", "frostpanzer", "standfest", "weltenbaum"], [false, false, false, false], false, () => 0.5, null);
    expect(hpBefore - tankFight.hp).toBeGreaterThanOrEqual(Math.floor(1000 * 0.88 * 0.14));

    const leechFight = startFight(heroStats(sv(30, 50, 20, 20, 20)), 1, false);
    leechFight.phase = "fight";
    leechFight.hp = 10;
    leechFight.maxHp = 100;
    leechFight.damage = 10_000;
    leechFight.damageMin = 10_000;
    leechFight.damageMax = 10_000;
    leechFight.heroAt = 0;
    leechFight.foeAt = 99_999;
    leechFight.foeHp = 50_000;
    leechFight.kit = { cd: [0, 0, 0, 0], standfest: 0, mutsprung: 0, spurt: false, miss: false, spark: false, blutdurst: 40 };
    advanceSkills(leechFight, ["blutdurst", null, null, null], [false, false, false, false], false, () => 0.5, null);
    expect(leechFight.hp).toBeLessThanOrEqual(35);

    const regenState = startFight(heroStats(sv(10, 10, 10, 10, 10)), 1, false);
    regenState.phase = "fight";
    regenState.hp = 100;
    regenState.maxHp = 1000;
    regenState.foeAt = 99_999;
    regenState.heroAt = 99_999;
    advanceSkills(regenState, ["lebensquell", null, null, null], [true, false, false, false], false, () => 0.5, null);
    for (let t = 0; t < 160; t += 1) {
      advanceSkills(regenState, ["lebensquell", null, null, null], [false, false, false, false], false, () => 0.5, null);
    }
    expect(regenState.hp).toBe(400);

    const nudgeEvents = [skillUnlockEvent({ personId: "p1", deviceId: "01J00000000000000000000001", skillId: "glueckspfad", goldSpent: 0, nowMs: 1000 })];
    expect(skillNudge(nudgeEvents, "p1", new Set(SKILLS.map((s) => s.id)), 50)).toBe(false);

    expect(BOSS_SKILL_META.dornenwelle.desc).not.toContain("zurück");
    expect(BOSS_SKILL_META.flutwelle.desc).not.toContain("Doppelschlag");
    expect(BOSS_SKILL_META.donnersturz.desc).toContain("Doppelschlag");
    expect(BOSS_SKILL_META.sturmboe.desc).not.toContain("Dreifach");
    const diag = diagnoseMissionDefeat({ heroLevel: 10, stage: 10, waveIndex: 1, totalWaves: 9, foeHp: 50, foeMax: 100, durationS: 10 });
    expect(diag.summary).toContain("Welle 1/9");
    expect(diag.tip).toContain("Ausdauer");
    expect(diag.tip).not.toContain("AUS");
  });
});
