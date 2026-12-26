import { existsSync, readFileSync } from "node:fs";
import { findKotlinSyncFile } from "./kotlin-protocol-path";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { KNOWN_PASSIVE_SKILL_IDS, KNOWN_SKILL_IDS, canonicalEventJson, parseEventJson } from "../src/engine";
import {
  ACTIVE_SKILLS,
  PASSIVE_SKILLS,
  PASSIVE_SLOT2_LEVEL,
  SKILLS,
  canUnlockSkill,
  loadoutOf,
  luckyChest,
  notfunkeRevivePct,
  ownedSkillIds,
  passiveCombatBonus,
  passiveLoadoutOf,
  placePassiveSkill,
  skillPowerMult,
  totalGoldBonus,
  totalMagicFindBonus,
  unlockedPassiveSlots,
} from "../src/game/skills";
import { familyBossMaxHp, familyBossTargetRaids } from "../src/game/family-boss";
import { COMPANION_SKILLS, MAX_COMPANION_SKILL_LEVEL, activeCompanionCombat, companionLevelMult, companionLevelPowerPct } from "../src/game/companions";
import { heroStats } from "../src/game/hero";
import { startFamilyBossFight, startFight } from "../src/game/fight";
import { advanceSkills } from "../src/game/fight-skills";
import { skillUpgradePreview } from "../src/game/skill-facts";
import { combatActiveBuffs } from "../src/ui/combat-hud-model";
import { classifyDriveLine } from "../src/sync/reset-state";
import {
  companionChosenEvent,
  companionSkillSelectedEvent,
  companionSkillUpgradedEvent,
  exerciseEvent,
  memberAddedEvent,
  missionEvent,
  passiveLoadoutEvent,
  skillLoadoutEvent,
  skillUnlockEvent,
  voidEvent,
} from "../src/ui/journal";

const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const PERSON = "Held1";
const DAY = "2026-12-13";
const QUIET = [false, false, false, false] as const;
const DETERMINISTIC = () => 0.4;

function heroLv(level: number, stats = { str: 24, dex: 24, def: 24, end: 24 }) {
  return heroStats({
    level,
    attributes: {
      STR: { total: stats.str },
      DEX: { total: stats.dex },
      DEF: { total: stats.def },
      END: { total: stats.end },
    },
  });
}

function extractSetStrings(src: string, pattern: RegExp): Set<string> {
  const m = pattern.exec(src);
  if (!m) return new Set();
  return new Set([...m[1].matchAll(/"([a-zA-Z0-9_-]+)"/g)].map((g) => g[1]));
}

describe("v0.33.0 / v1.4.1 Balance, Passiv-Baum, Caps, Parität & Begleiter-Skalierung", () => {
  it("kalibriert die Familienboss-Zielangriffe (10,5 / 10 / 9,5) und hält alle Mitglieder schaffbar", () => {
    expect(familyBossTargetRaids(1)).toBe(10.5);
    expect(familyBossTargetRaids(2)).toBe(10.5);
    expect(familyBossTargetRaids(3)).toBe(10);
    expect(familyBossTargetRaids(4)).toBe(9.5);
    expect(familyBossTargetRaids(6)).toBe(9.5);

    const events = [
      memberAddedEvent({ personId: "Held1", deviceId: DEV, nowMs: Date.parse("2026-12-01T10:00:00Z"), memberId: "Held1", name: "Held1", role: "admin" }),
      memberAddedEvent({ personId: "Held1", deviceId: DEV, nowMs: Date.parse("2026-12-01T10:01:00Z"), memberId: "Held2", name: "Held2", role: "member" }),
      memberAddedEvent({ personId: "Held1", deviceId: DEV, nowMs: Date.parse("2026-12-01T10:02:00Z"), memberId: "Held3", name: "Held3", role: "member" }),
      memberAddedEvent({ personId: "Held1", deviceId: DEV, nowMs: Date.parse("2026-12-01T10:03:00Z"), memberId: "Held4", name: "Held4", role: "member" }),
      ...["Held1", "Held2", "Held3", "Held4"].map((p, idx) =>
        exerciseEvent({ personId: p, deviceId: DEV, nowMs: Date.parse("2026-12-10T10:00:00Z") + idx, exercise: "PUSHUP", amount: 500, localDate: "2026-12-10" }),
      ),
    ];
    const hp2 = familyBossMaxHp(events, ["Held1", "Held2"], "2026-12-14");
    const hp4 = familyBossMaxHp(events, ["Held1", "Held2", "Held3", "Held4"], "2026-12-14");
    expect(hp4 / 4).toBeLessThan(hp2 / 2);

    // Passive greifen auch im Familienboss-Kampf (z. B. Zweiter Atem hebt Max-HP)
    const hero = heroLv(30);
    const raidBase = startFamilyBossFight(hero, { bossId: "borkengolem", bossRemainingHp: 5000, bossMaxHp: 5000, teamCount: 2 });
    const raidPassive = startFamilyBossFight(hero, {
      bossId: "borkengolem",
      bossRemainingHp: 5000,
      bossMaxHp: 5000,
      teamCount: 2,
      passiveSlots: ["zweiteratem", null],
    });
    advanceSkills(raidBase, ["charge", null, null, null], QUIET, true, DETERMINISTIC, null);
    advanceSkills(raidPassive, ["charge", null, null, null], QUIET, true, DETERMINISTIC, null);
    expect(raidPassive.maxHp).toBeGreaterThan(raidBase.maxHp);
  });

  it("[P1-01] hält Vorbeischleichen-Hinterhalt bis zum 1. Schlag/Skill-Treffer (inkl. Multi-Hit) und gewährt danach 3 s Ausweichen", () => {
    const hero = heroLv(12);
    const state = startFight(hero, 30, false, {});
    const slots = ["schleichen", "wirbel", null, null] as const;

    advanceSkills(state, slots, [true, false, false, false], true, DETERMINISTIC, null);
    while (state.phase === "fade") {
      advanceSkills(state, slots, QUIET, true, DETERMINISTIC, null);
    }
    state.gap = 800; // Lange Laufstrecke (> 3,5 Sekunden)
    expect(state.phase).toBe("run");
    expect(state.kit?.sneakBuff).toBe(1);
    expect(combatActiveBuffs({ kit: state.kit, frostShield: 0, puddleTicks: 0, stunTicks: 0, timeFreezeTicks: 0 }).map((b) => b.label)).toContain("Hinterhalt (1×)");

    for (let i = 0; i < 70; i += 1) {
      advanceSkills(state, slots, QUIET, true, DETERMINISTIC, null);
    }
    expect(state.phase).toBe("run");
    expect(state.kit?.sneakBuff).toBe(1);

    // 1. Multi-Hit (Wirbel) verbraucht Hinterhalt beim 1. Treffer und startet 3s Ausweich-Timer (60 Ticks)
    state.phase = "fight";
    state.gap = 0;
    state.heroAt = 99_999;
    state.foeAt = 99_999;
    const foeBefore = state.foeHp;
    advanceSkills(state, slots, [false, true, false, false], true, DETERMINISTIC, null);
    expect(state.foeHp).toBeLessThan(foeBefore);
    expect(state.kit?.sneakBuff).toBe(0);
    expect(state.kit?.sneakDodgeTicks).toBeGreaterThanOrEqual(60);
    expect(combatActiveBuffs({ kit: state.kit, frostShield: 0, puddleTicks: 0, stunTicks: 0, timeFreezeTicks: 0 }).map((b) => b.key)).toContain("schleichenDodge");

    // In den nächsten 3s greift +20% Ausweichen tatsächlich gegen Gegnerschläge
    const dodgeHero = { ...heroLv(12, { str: 24, dex: 0, def: 0, end: 24 }), dodge: 0.55 }; // zusammen mit +20% -> auf 0.70 Cap (ohne sneakDodge wäre es 0.55)
    let dodgesWithBuff = 0;
    for (let seed = 1; seed <= 200; seed += 1) {
      const s = startFight(dodgeHero, 30, false, {});
      s.phase = "fight";
      s.gap = 0;
      s.heroAt = 99_999;
      s.foeAt = 0;
      s.kit = {
        cd: [0, 0, 0, 0],
        standfest: 0,
        mutsprung: 0,
        spurt: false,
        miss: false,
        spark: true,
        sneakDodgeTicks: 40,
      };
      const floats: { kind: string }[] = [];
      advanceSkills(s, ["charge", null, null, null], QUIET, true, () => 0.62, floats as never);
      if (floats.some((f) => f.kind === "dodge")) dodgesWithBuff += 1;
    }
    expect(dodgesWithBuff).toBe(200);
  });

  it("[P1-02 & P1-03] hält das 50-%-Block-Cap mit Schildwacht & gemeinsames 80-%-Dornen-Cap mit nur 1 Dornen-Float", () => {
    const tank = {
      ...heroLv(60, { str: 40, dex: 0, def: 40, end: 40 }),
      block: 0.5,
      armor: 0,
      dodge: 0,
      thorns: 0.7,
    };

    // Block-Rate bei rng=0.53 (über 50% Cap!) darf trotz Schildwacht NICHT blocken
    const blockState = startFight(tank, 60, false, { passiveSlots: ["schildwacht", "dornenhaut"] });
    blockState.phase = "fight";
    blockState.gap = 0;
    blockState.heroAt = 99_999;
    blockState.foeAt = 0;
    const floats: { kind: string; amount: number }[] = [];
    advanceSkills(blockState, [null, null, null, null], QUIET, true, () => 0.53, floats as never);
    expect(floats.some((f) => f.kind === "block")).toBe(false);
    // Exakt 1 Dornen-Float pro Treffer (kein doppelter Float) und bei 80% gekappt
    const thornsFloats = floats.filter((f) => f.kind === "thorns");
    expect(thornsFloats).toHaveLength(1);
    expect(thornsFloats[0].amount).toBeLessThanOrEqual(Math.ceil(tank.damage * 2.5 * 0.8) + 2);
  });

  it("trennt 40 aktive und 20 symmetrische passive Skills, kappt Platz 2 unter St. 18 (inkl. Void-Reversibility) & prüft goldSpent > 0", () => {
    expect(ACTIVE_SKILLS).toHaveLength(40);
    expect(PASSIVE_SKILLS).toHaveLength(20);
    expect(SKILLS).toHaveLength(60);
    expect(unlockedPassiveSlots(PASSIVE_SLOT2_LEVEL - 1)).toBe(1);
    expect(unlockedPassiveSlots(PASSIVE_SLOT2_LEVEL)).toBe(2);

    // [P1-08]: Manipuliertes SkillUnlocked mit goldSpent: 0 wird ignoriert
    const fakeUnlock = [
      missionEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_000, stage: 20, won: true, durationS: 10, goldDelta: 50_000, keyUsed: false }),
      skillUnlockEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_001, skillId: "titanenkraft", goldSpent: 0 }),
    ];
    expect(ownedSkillIds(fakeUnlock, PERSON).has("titanenkraft")).toBe(false);

    // [P2-10]: Legacy-Migration + EntryVoided Reversibility St. 18 -> 17 -> 18
    const legacyEvents = [
      missionEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_000, stage: 20, won: true, durationS: 10, goldDelta: 50_000, keyUsed: false }),
      skillUnlockEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_001, skillId: "eisenhaut", goldSpent: 600 }),
      skillUnlockEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_002, skillId: "glueckspfad", goldSpent: 1_400 }),
      skillUnlockEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_003, skillId: "wachschild", goldSpent: 600 }),
      skillLoadoutEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_004, slots: ["charge", "eisenhaut", "glueckspfad", "wachschild"] }),
    ];
    expect(loadoutOf(legacyEvents, PERSON)).toEqual(["charge", null, null, "wachschild"]);
    expect(passiveLoadoutOf(legacyEvents, PERSON, 10)).toEqual(["eisenhaut", null]);
    expect(passiveLoadoutOf(legacyEvents, PERSON, 20)).toEqual(["eisenhaut", "glueckspfad"]);

    const pEv = passiveLoadoutEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_005, slots: ["glueckspfad", "eisenhaut"] });
    expect(parseEventJson(canonicalEventJson(pEv))?.payload).toEqual(pEv.payload);
    const withChosen = [...legacyEvents, pEv];
    expect(passiveLoadoutOf(withChosen, PERSON, 18)).toEqual(["glueckspfad", "eisenhaut"]);
    expect(passiveLoadoutOf(withChosen, PERSON, 17)).toEqual(["glueckspfad", null]);
    const bigWorkout = exerciseEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_100, exercise: "PUSHUP", amount: 50, localDate: DAY });
    const voidedWorkout = voidEvent({ personId: PERSON, deviceId: DEV, targetId: bigWorkout.id, nowMs: 1_200 });
    expect(passiveLoadoutOf([...withChosen, bigWorkout, voidedWorkout], PERSON, 18)).toEqual(["glueckspfad", "eisenhaut"]);
    expect(placePassiveSkill(passiveLoadoutOf(withChosen, PERSON, 18), "glueckspfad", 0)).toEqual([null, "eisenhaut"]);

    expect(canUnlockSkill("wuchtfluss", 8, new Set(["kraftader"]))).toBe(true);
    expect(canUnlockSkill("wachschild", 8, new Set(["spurt"]))).toBe(true);

    const bonus = passiveCombatBonus(["titanenkraft", "quellherz"], { titanenkraft: 1, quellherz: 1 });
    expect(bonus.dmgPct).toBe(10);
    expect(bonus.critDmgPct).toBe(15);
    expect(bonus.regenPctPer2s).toBeGreaterThanOrEqual(1);

    // [P2-01]: Spurt Angriffsgeschw. (4s) bleibt in Vorschau konstant +35%
    const spurtPreview = skillUpgradePreview("spurt", 1);
    const rateRow = spurtPreview.find((r) => r.label === "Angriffsgeschw. (4s)");
    expect(rateRow?.changed).toBe(false);
    expect(rateRow?.current).toBe("+35%");
  });

  it("lässt alle 6 neuen aktiven Skills (Wachschild, Kraftschub, Heilnebel, Brechhieb, Spiegelwall, Sonnensturm) sauber auslösen", () => {
    const hero = heroLv(50);
    const slots = ["wachschild", "kraftschub", "heilnebel", "brechhieb"] as const;
    const state = startFight(hero, 60, false, {});
    state.hp = Math.round(state.maxHp * 0.5);
    state.phase = "fight";
    state.gap = 0;
    state.foeAt = 99_999;
    advanceSkills(state, slots, [true, true, false, false], true, DETERMINISTIC, null);
    advanceSkills(state, slots, [false, false, true, false], true, DETERMINISTIC, null);
    advanceSkills(state, slots, [false, false, false, true], true, DETERMINISTIC, null);
    expect((state.kit?.lichtSchildHp ?? 0)).toBeGreaterThan(0);
    expect((state.kit?.kraftschub ?? 0)).toBeGreaterThan(0);
    expect((state.kit?.nebelTicks ?? 0)).toBeGreaterThan(0);
    expect((state.kit?.brechDebuff ?? 0)).toBeGreaterThan(0);

    // Spiegelwall wird durch schwächeres Wachschild/Lichtfunke nicht beschnitten
    const slots2 = ["spiegelwall", "wachschild", "sonnensturm", null] as const;
    const s2 = startFight(hero, 60, false, {});
    s2.phase = "fight";
    s2.gap = 0;
    s2.foeAt = 99_999;
    const hpBefore = s2.foeHp;
    advanceSkills(s2, slots2, [true, false, false, false], true, DETERMINISTIC, null);
    const spiegelShield = s2.kit?.lichtSchildHp ?? 0;
    expect(spiegelShield).toBeGreaterThan(0);
    advanceSkills(s2, slots2, [false, true, false, false], true, DETERMINISTIC, null);
    expect(s2.kit?.lichtSchildHp ?? 0).toBeGreaterThanOrEqual(spiegelShield);
    advanceSkills(s2, slots2, [false, false, true, false], true, DETERMINISTIC, null);
    expect(s2.foeHp).toBeLessThan(hpBefore);
  });

  it("skaliert positive Begleiter-Werte/Zauber (0% -> +15% -> +20%) über alle 5 Begleiter bei invarianten Trade-offs", () => {
    expect(companionLevelPowerPct(1)).toBe(0);
    expect(companionLevelPowerPct(50)).toBe(15);
    expect(companionLevelPowerPct(99)).toBe(20);
    expect(companionLevelMult(99)).toBeCloseTo(1.2, 4);

    // [P2-10]: Alle negativen Trade-offs bei St. 99 über sämtliche Begleiter hinweg unverändert
    const startMs = Date.parse("2024-01-01T10:00:00Z");
    const exercises = ["PUSHUP", "SQUAT", "PLANK", "SITUP", "JOG"] as const;
    const maxWorkoutEvents = exercises.flatMap((exercise, exIdx) =>
      Array.from({ length: 700 }, (_, i) => {
        const ms = startMs + i * 86_400_000 + exIdx * 60_000;
        return exerciseEvent({ personId: PERSON, deviceId: DEV, nowMs: ms, exercise, amount: 220, localDate: new Date(ms).toISOString().slice(0, 10) });
      }),
    );

    for (const sk of COMPANION_SKILLS) {
      if (!sk.tradeoff) continue;
      const lv1Evs = [
        missionEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_000, stage: 20, won: true, durationS: 10, goldDelta: 10_000, keyUsed: false }),
        companionChosenEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_001, companionId: sk.companionId }),
        companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_002, companionId: sk.companionId, skillId: sk.id, toLevel: 1, goldSpent: 100 }),
        companionSkillSelectedEvent({ personId: PERSON, deviceId: DEV, nowMs: 1_003, companionId: sk.companionId, row: sk.row, skillId: sk.id }),
      ];
      const lv99Evs = [...maxWorkoutEvents, ...lv1Evs];
      const c1 = activeCompanionCombat(lv1Evs, PERSON, DAY, 99);
      const c99 = activeCompanionCombat(lv99Evs, PERSON, DAY, 99);
      expect(c99?.level).toBeGreaterThanOrEqual(50);
      for (const [k, v] of Object.entries(sk.aura?.(1) ?? {})) {
        if (typeof v === "number" && v < 0) {
          expect(c99?.aura[k as keyof typeof c99.aura]).toBe(c1?.aura[k as keyof typeof c1.aura]);
        }
      }
    }
  });

  it("[P1-04 & P1-08] wahrt exakte Set-Gleichheit (Web ↔ Worker ↔ Kotlin) & härtet reset-state Forward-Compat", () => {
    const workerVal = readFileSync(resolve(import.meta.dirname, "../../relay-worker/src/validate.ts"), "utf8");
    const repoRoot = resolve(import.meta.dirname, "../..");
    const ktProtoPath = findKotlinSyncFile(repoRoot, "Protocol.kt");
    const ktRelayPath = findKotlinSyncFile(repoRoot, "FakeRelay.kt");
    const workerAll = extractSetStrings(workerVal, /const KNOWN_SKILL_IDS = new Set\(\[([\s\S]*?)\]\);/);
    const workerPassive = extractSetStrings(workerVal, /const KNOWN_PASSIVE_SKILL_IDS = new Set\(\[([\s\S]*?)\]\);/);
    expect(KNOWN_SKILL_IDS).toEqual(workerAll);
    expect(KNOWN_PASSIVE_SKILL_IDS).toEqual(workerPassive);
    if (ktProtoPath && ktRelayPath && existsSync(ktProtoPath) && existsSync(ktRelayPath)) {
      const kotlinProto = readFileSync(ktProtoPath, "utf8");
      const kotlinRelay = readFileSync(ktRelayPath, "utf8");
      const kotlinAll = extractSetStrings(kotlinProto, /val KNOWN_SKILL_IDS =\s*setOf\(([\s\S]*?)\)/);
      const kotlinPassive = extractSetStrings(kotlinProto, /val KNOWN_PASSIVE_SKILL_IDS =\s*setOf\(([\s\S]*?)\)/);
      expect(KNOWN_SKILL_IDS).toEqual(kotlinAll);
      expect(KNOWN_PASSIVE_SKILL_IDS).toEqual(kotlinPassive);
      expect(kotlinRelay).toContain('"PassiveLoadoutChosen"');
    }

    // Gültiger Future-Passive -> "future"
    const futureLine = JSON.stringify({
      id: "01ARZ3NDEKTSV4RRFFQ69G5FAA",
      personId: PERSON,
      deviceId: DEV,
      createdAt: "2026-12-13T10:00:00.000Z",
      localDate: DAY,
      schemaVersion: 1,
      type: "PassiveLoadoutChosen",
      payload: { slots: ["future_passive", null] },
    });
    expect(classifyDriveLine(futureLine).kind).toBe("future");

    // [P1-04] Manipulierte V1-Events (aktiver Skill im Passiv-Slot, Duplikate) -> strikt "invalid"
    const fakeActiveInPassive = JSON.stringify({
      id: "01ARZ3NDEKTSV4RRFFQ69G5FAB",
      personId: PERSON,
      deviceId: DEV,
      createdAt: "2026-12-13T10:00:00.000Z",
      localDate: DAY,
      schemaVersion: 1,
      type: "PassiveLoadoutChosen",
      payload: { slots: ["charge", null] },
    });
    const fakeActivePlusUnknown = JSON.stringify({
      id: "01ARZ3NDEKTSV4RRFFQ69G5FAC",
      personId: PERSON,
      deviceId: DEV,
      createdAt: "2026-12-13T10:00:00.000Z",
      localDate: DAY,
      schemaVersion: 1,
      type: "PassiveLoadoutChosen",
      payload: { slots: ["charge", "future_passive"] },
    });
    const dupFuturePassive = JSON.stringify({
      id: "01ARZ3NDEKTSV4RRFFQ69G5FAD",
      personId: PERSON,
      deviceId: DEV,
      createdAt: "2026-12-13T10:00:00.000Z",
      localDate: DAY,
      schemaVersion: 1,
      type: "PassiveLoadoutChosen",
      payload: { slots: ["future_passive", "future_passive"] },
    });
    expect(classifyDriveLine(fakeActiveInPassive).kind).toBe("invalid");
    expect(classifyDriveLine(fakeActivePlusUnknown).kind).toBe("invalid");
    expect(classifyDriveLine(dupFuturePassive).kind).toBe("invalid");

    // [P2-05] CompanionSkillSelected Forward-Compat nutzt "row" (nicht "tier") & ungültiges Kalenderdatum -> "invalid"
    const futureCompSelect = JSON.stringify({
      id: "01ARZ3NDEKTSV4RRFFQ69G5FAE",
      personId: PERSON,
      deviceId: DEV,
      createdAt: "2026-12-13T10:00:00.000Z",
      localDate: DAY,
      schemaVersion: 1,
      type: "CompanionSkillSelected",
      payload: { companionId: "glutloewe", row: 5, skillId: "future_comp_skill" },
    });
    const badDateLine = JSON.stringify({
      id: "01ARZ3NDEKTSV4RRFFQ69G5FAF",
      personId: PERSON,
      deviceId: DEV,
      createdAt: "2026-02-30T10:00:00.000Z",
      localDate: "2026-02-30",
      schemaVersion: 1,
      type: "PassiveLoadoutChosen",
      payload: { slots: ["future_passive", null] },
    });
    expect(classifyDriveLine(futureCompSelect).kind).toBe("future");
    expect(classifyDriveLine(badDateLine).kind).toBe("invalid");
    expect(classifyDriveLine(canonicalEventJson(passiveLoadoutEvent({ personId: PERSON, deviceId: DEV, nowMs: 5_000, slots: ["kraftader", null] }))).kind).toBe("known");
  });

  it("zeigt bei allen 60 Helden-Skills (St. 1–13) und 35 Begleiter-Skills (St. 1–5) auf jeder Stufe echte & sichtbare Steigerung (inkl. Schildwacht St. 2 -> 3)", () => {
    const schildwacht23 = skillUpgradePreview("schildwacht", 2, 3);
    expect(schildwacht23.every((row) => row.changed)).toBe(true);
    expect(schildwacht23[0]).toMatchObject({ current: "+6,6%", next: "+7%", changed: true });
    expect(schildwacht23[1]).toMatchObject({ current: "+5,5%", next: "+6%", changed: true });

    for (const skill of SKILLS) {
      for (let lv = 1; lv < 13; lv += 1) {
        const preview = skillUpgradePreview(skill.id, lv, lv + 1);
        expect(preview.some((row) => row.changed), `${skill.id} ${lv}->${lv + 1}`).toBe(true);
      }
    }

    const numericEffects = (id: (typeof PASSIVE_SKILLS)[number]["id"], lv: number, attrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number }) => {
      const b = passiveCombatBonus([id, null], { [id]: lv }, attrs, true);
      const style = attrs !== undefined ? 1.1 : 1;
      return [
        b.dmgPct,
        b.hitPct,
        b.critChancePct,
        b.critDmgPct,
        b.dodgePct,
        b.armorPct,
        b.blockPct,
        b.thornsPct,
        b.cdrPct,
        b.lifePct,
        b.skillDmgPct,
        b.healBonusPct,
        b.executeDmgPct,
        b.drPct,
        b.regenPctPer2s,
        id === "notfunke" ? notfunkeRevivePct(lv, style) : 0,
        id === "phoenixherz" ? Math.round(35 * skillPowerMult(lv) * style * 10) / 10 : 0,
        totalMagicFindBonus(0, [id, null], { [id]: lv }, attrs),
        luckyChest(1000, [id, null], { [id]: lv }, attrs),
        totalGoldBonus(0, [id, null], { [id]: lv }, attrs),
      ];
    };

    for (const passive of PASSIVE_SKILLS) {
      const topAttrs = {
        str: passive.styleHint === "STR" ? 40 : 10,
        dex: passive.styleHint === "DEX" ? 40 : 10,
        def: passive.styleHint === "DEF" ? 40 : 10,
        end: passive.styleHint === "END" ? 40 : 10,
      };
      for (const attrs of [undefined, topAttrs]) {
        for (let lv = 1; lv < 13; lv += 1) {
          const cur = numericEffects(passive.id, lv, attrs);
          const next = numericEffects(passive.id, lv + 1, attrs);
          expect(
            cur.some((v, idx) => (next[idx] ?? 0) > v),
            `Engine-Wirkung ${passive.id} (attrs=${Boolean(attrs)}) ${lv}->${lv + 1}`,
          ).toBe(true);
        }
      }
    }

    for (const cs of COMPANION_SKILLS) {
      for (let lv = 1; lv < MAX_COMPANION_SKILL_LEVEL; lv += 1) {
        expect(cs.effectSummary(lv, 1), `${cs.id} ${lv}->${lv + 1}`).not.toBe(cs.effectSummary(lv + 1, 1));
      }
    }
  });
});
