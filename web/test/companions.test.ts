import { existsSync, readFileSync } from "node:fs";
import { findKotlinProtocolPath } from "./kotlin-protocol-path";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { companionSkillIconSvg, companionSvg, isFlyingCompanion } from "../src/bilderbuch/companions";
import { canonicalEventJson, parseEventJson, parseStrictEventJson, projectPerson, type GameEvent } from "../src/engine";
import {
  COMPANIONS,
  COMPANION_ROW_UNLOCK_LEVELS,
  COMPANION_SKILLS,
  COMPANION_STAGE_LABELS,
  MAX_COMPANION_LEVEL,
  activeCompanionCombat,
  companionProgress,
  companionSkillCost,
  companionSkillsFor,
  companionSpend,
  companionStageOf,
  cumulativeSportTotals,
  hasActiveCompanionAura,
  hasPersonActivity,
  mergeCompanionAura,
  settleCompanions,
} from "../src/game/companions";
import { castZeitgreifer, mulberry32, startFight } from "../src/game/fight";
import { advanceSkills, fightStepLoadout, wallLoadout } from "../src/game/fight-skills";
import { boostHero, heroStats } from "../src/game/hero";
import { goldOf } from "../src/game/project-game";
import { buyChestLoot, idleLootFor, missionLoot } from "../src/game/worn";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import type { JsonObject } from "../src/sync/json";
import { EVENT_TYPES as WEB_EVENT_TYPES } from "../src/sync/protocol";
import { recomputeIdleBooking } from "../src/ui/app-helpers";
import { combatActiveBuffs, hasActiveCombatShield } from "../src/ui/combat-hud-model";
import {
  companionChosenEvent,
  companionSkillSelectedEvent,
  companionSkillUpgradedEvent,
  correctEvent,
  exerciseEvent,
  idleEvent,
  lookEvent,
  missionEvent,
  voidEvent,
} from "../src/ui/journal";

const PERSON = "Held1" as const;
const DEVICE = "01J000000000000000000000AA";
const DAY = "2026-12-09";
const BASE_MS = Date.parse("2026-12-09T10:00:00Z");

describe("Begleitersystem v1.1.1", () => {
  it("definiert 5 Begleiter und 35 Skill-Knoten mit sauberer Kostenkurve", () => {
    expect(COMPANIONS).toHaveLength(5);
    expect(COMPANION_SKILLS).toHaveLength(35);
    for (const comp of COMPANIONS) {
      const tree = companionSkillsFor(comp.id);
      expect(tree).toHaveLength(7);
      expect(tree.filter((s) => s.row === 1)).toHaveLength(2);
      expect(tree.filter((s) => s.row === 2)).toHaveLength(2);
      expect(tree.filter((s) => s.row === 3)).toHaveLength(2);
      expect(tree.filter((s) => s.row === 4)).toHaveLength(1);
    }
    for (const row of [1, 2, 3, 4] as const) {
      let prev = 0;
      for (let toLv = 1; toLv <= 5; toLv += 1) {
        const c = companionSkillCost(row, toLv);
        expect(c).not.toBeNull();
        expect(c!).toBeGreaterThanOrEqual(100);
        expect(c!).toBeLessThanOrEqual(50_000);
        expect(c!).toBeGreaterThan(prev);
        prev = c!;
      }
    }
  });

  it("hält Begleiter-Level über alle 5 Sportarten hinweg stets <= Helden-Level und respektiert Korrekturen/Stornos", () => {
    for (const comp of COMPANIONS) {
      // Simuliere einen Nutzer über mehrere Wochen in genau einer Sportart
      const events: GameEvent[] = [];
      const ms = BASE_MS - 30 * 86_400_000;
      const perDay =
        comp.exercise === "PUSHUP" ? 90 : comp.exercise === "SQUAT" || comp.exercise === "SITUP" ? 115 : comp.exercise === "PLANK" ? 200 : 30;
      let lastLevel = 1;
      for (let d = 0; d < 95; d += 1) {
        const projDay = new Date(ms + d * 86_400_000).toISOString().slice(0, 10);
        events.push(exerciseEvent({ personId: PERSON, deviceId: DEVICE, exercise: comp.exercise, amount: perDay, nowMs: ms + d * 86_400_000, localDate: projDay }));
        const heroLv = projectPerson(PERSON, events, projDay).level;
        const totals = cumulativeSportTotals(events, PERSON, projDay);
        const prog = companionProgress(comp.id, totals, heroLv);
        expect(prog.level).toBeLessThanOrEqual(heroLv);
        expect(prog.rawLevel).toBeLessThanOrEqual(heroLv + 1);
        lastLevel = prog.level;
      }
      expect(lastLevel).toBeGreaterThanOrEqual(4);
    }

    // Storno & Korrektur wirken exakt auf kumulierte Meilensteine
    const e1 = exerciseEvent({ personId: PERSON, deviceId: DEVICE, exercise: "PUSHUP", amount: 120, nowMs: BASE_MS, localDate: DAY });
    const e2 = exerciseEvent({ personId: PERSON, deviceId: DEVICE, exercise: "PUSHUP", amount: 80, nowMs: BASE_MS + 1000, localDate: DAY });
    expect(cumulativeSportTotals([e1, e2], PERSON, DAY).PUSHUP).toBe(200);
    const eVoid = voidEvent({ personId: PERSON, deviceId: DEVICE, targetId: e2.id, nowMs: BASE_MS + 2000 });
    expect(cumulativeSportTotals([e1, e2, eVoid], PERSON, DAY).PUSHUP).toBe(120);
    const eCorr = correctEvent({ personId: PERSON, deviceId: DEVICE, targetId: e1.id, amount: 50, nowMs: BASE_MS + 3000 });
    expect(cumulativeSportTotals([e1, e2, eVoid, eCorr], PERSON, DAY).PUSHUP).toBe(50);
  });

  it("projiziert Auswahl, Skill-Kauf/Upgrade, Reihen-Freischaltung und Gold-Abzug deterministisch", () => {
    const goldEv = missionEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS, stage: 10, won: true, durationS: 10, goldDelta: 3000, keyUsed: false });
    const exEv = exerciseEvent({ personId: PERSON, deviceId: DEVICE, exercise: "PUSHUP", amount: 150, nowMs: BASE_MS + 1000, localDate: DAY });
    const chooseEv = companionChosenEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 2000, companionId: "glutloewe" });
    const buyR1A = companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 3000, companionId: "glutloewe", skillId: "gl_staerke", toLevel: 1, goldSpent: 180 });
    const buyR1B = companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 4000, companionId: "glutloewe", skillId: "gl_berserker", toLevel: 1, goldSpent: 180 });
    // Gekaufter Reihe-2-Skill (Preis 420 G) bleibt im Inventar erhalten, bleibt aber bei Stufe 2 im Kampf inaktiv
    const lockedR2 = companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 5000, companionId: "glutloewe", skillId: "gl_bruellen", toLevel: 1, goldSpent: 420 });
    const selBerserk = companionSkillSelectedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 6000, companionId: "glutloewe", row: 1, skillId: "gl_berserker" });

    const events = [goldEv, exEv, chooseEv, buyR1A, buyR1B, lockedR2, selBerserk];
    const settled = settleCompanions(events, PERSON, DAY, 8);
    expect(settled.activeId).toBe("glutloewe");
    expect(settled.skillLevels.gl_staerke).toBe(1);
    expect(settled.skillLevels.gl_berserker).toBe(1);
    expect(settled.skillLevels.gl_bruellen).toBe(1);
    expect(settled.spent).toBe(companionSpend(events, PERSON));
    expect(settled.selectedByCompanion.glutloewe[1]).toBe("gl_berserker");
    expect(goldOf(events, PERSON)).toBe(3000 - 180 - 180 - 420);

    const combat = activeCompanionCombat(events, PERSON, DAY, 8);
    expect(combat?.aura.dmg).toBeCloseTo(5.1, 1);
    expect(combat?.aura.life).toBe(-5);
    expect(combat?.spell).toBeNull();

    // Block-Aura wirkt nur mit angelegtem Schild; Lebensmalus bleibt sicher gekappt (>= -50 %)
    const withoutShield = mergeCompanionAura({ dmg: 0, life: 0, block: 0 }, { block: 6, life: -80 }, false);
    const withShield = mergeCompanionAura({ dmg: 0, life: 0, block: 0 }, { block: 6, life: -80 }, true);
    expect(withoutShield.block).toBe(0);
    expect(withoutShield.life).toBe(-50);
    expect(withShield.block).toBe(6);
  });

  it("führt alle 10 periodischen Begleiter-Zauber deterministisch im Kampf aus und ändert Kämpfe ohne Begleiter um 0 Ticks", () => {
    const hero = boostHero(heroStats({ level: 25, attributes: { STR: { total: 40 }, DEX: { total: 40 }, DEF: { total: 40 }, END: { total: 40 } } }), {
      dmg: 20,
      life: 30,
    });
    const slots = ["charge", "breath", "standfest", "wirbel"] as const;

    // Ohne Begleiter identischer Ausgang
    const sNo1 = startFight(hero, 15, true);
    const sNo2 = startFight(hero, 15, true);
    const r1 = mulberry32(42);
    const r2 = mulberry32(42);
    while (sNo1.phase !== "won" && sNo1.phase !== "lost") {
      advanceSkills(sNo1, slots, [false, false, false, false], true, r1, null);
    }
    while (sNo2.phase !== "won" && sNo2.phase !== "lost") {
      advanceSkills(sNo2, slots, [false, false, false, false], true, r2, null);
    }
    expect(sNo1.tick).toBe(sNo2.tick);
    expect(sNo1.hp).toBe(sNo2.hp);

    // Alle 10 Zauber lösen im Kampf ohne Fehler & mit FloatText aus
    const row2Spells = COMPANION_SKILLS.filter((s) => s.row === 2 && s.spell);
    expect(row2Spells).toHaveLength(10);
    for (const def of row2Spells) {
      const spec = def.spell!(3, 1);
      const st = startFight(hero, 15, true, {
        companion: {
          id: def.companionId,
          stage: 2,
          runSpeedPct: spec.kind === "tailwind" ? 20 : 0,
          spell: spec,
        },
      });
      st.phase = "fight";
      st.hp = Math.round(st.maxHp * 0.5);
      st.foeHp = 5000;
      st.foeMax = 5000;
      st.kit = { cd: [120, 120, 120, 120], standfest: 0, mutsprung: 0, spurt: false, miss: false, spark: false, minReadyTick: [40, 40, 40, 40] };
      const step = fightStepLoadout(st, 3.2, { auto: false, slots: ["charge", null, null, null] }, mulberry32(7));
      expect(step.state.companionCastSeq ?? 0).toBeGreaterThanOrEqual(1);
      expect(step.floats.some((f) => f.kind === "companionSpell")).toBe(true);
      if (spec.kind === "cdTrim") {
        // 120 Ticks - trim <= 120 und mindestens auf minReadyTick (40 bei tick 64 -> >= 0) begrenzt
        expect(step.state.kit!.cd[0]).toBeLessThan(60);
      }
      if (spec.kind === "shield") {
        expect(step.state.companionShieldHp ?? 0).toBeGreaterThan(0);
      }
      if (spec.kind === "healPct" || spec.kind === "ashHeal") {
        expect(step.state.hp).toBeGreaterThan(Math.round(hero.life * 0.5));
      }
    }
  });

  it("hält Protokoll-, JSONL-, Worker- und Kotlin-Parität sowie alle 5 Begleiter-SVGs sauber ein", () => {
    const repo = resolve(import.meta.dirname, "../..");
    const workerConst = readFileSync(resolve(repo, "relay-worker/src/constants.ts"), "utf8");
    const workerValidate = readFileSync(resolve(repo, "relay-worker/src/validate.ts"), "utf8");
    const webJson = readFileSync(resolve(repo, "web/src/engine/json.ts"), "utf8");
    const ktPath = findKotlinProtocolPath(repo);
    const kotlinProto = ktPath && existsSync(ktPath) ? readFileSync(ktPath, "utf8") : null;
    for (const evType of ["CompanionChosen", "CompanionSkillUpgraded", "CompanionSkillSelected"] as const) {
      expect(WEB_EVENT_TYPES.has(evType)).toBe(true);
      expect(workerConst).toContain(`"${evType}"`);
      if (kotlinProto !== null) {
        expect(kotlinProto).toContain(`"${evType}"`);
      }
    }

    const extractQuoted = (src: string, anchor: string, closeToken: string): string[] => {
      const start = src.indexOf(anchor);
      expect(start).toBeGreaterThanOrEqual(0);
      const end = src.indexOf(closeToken, start);
      expect(end).toBeGreaterThan(start);
      return [...src.slice(start, end).matchAll(/"([a-z]+_[a-z]+)"/g)].map((m) => m[1] ?? "").sort();
    };
    const expectedSkillIds = COMPANION_SKILLS.map((s) => s.id).sort();
    expect(extractQuoted(webJson, "KNOWN_COMPANION_SKILL_IDS = new Set([", "]);")).toEqual(expectedSkillIds);
    expect(extractQuoted(workerValidate, "KNOWN_COMPANION_SKILL_IDS = new Set([", "]);")).toEqual(expectedSkillIds);
    if (kotlinProto !== null) {
      expect(extractQuoted(kotlinProto, "val COMPANION_SKILL_IDS =", ")")).toEqual(expectedSkillIds);
    }

    const roundTrips = [
      companionChosenEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS, companionId: "phoenixkueken" }),
      companionChosenEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 100, companionId: null }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 200, companionId: "phoenixkueken", skillId: "pk_gold", toLevel: 1, goldSpent: 180 }),
      companionSkillSelectedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 300, companionId: "phoenixkueken", row: 1, skillId: "pk_gold" }),
    ];
    for (const ev of roundTrips) {
      const line = canonicalEventJson(ev);
      expect(parseEventJson(line)).toEqual(ev);
      expect(parseStrictEventJson(line)).toEqual(ev);
    }

    const svgSet = new Set<string>();
    for (const comp of COMPANIONS) {
      for (const stage of [1, 2, 3] as const) {
        const svg = companionSvg(comp.id, stage);
        expect(svg).toContain("<svg");
        expect(svgSet.has(svg)).toBe(false);
        svgSet.add(svg);
      }
    }
    const skillIconSet = new Set<string>();
    for (const s of COMPANION_SKILLS) {
      const icon = companionSkillIconSvg(s.icon);
      expect(icon).toContain("<svg");
      skillIconSet.add(icon);
    }
    expect(skillIconSet.size).toBeGreaterThanOrEqual(16);
  });

  it("verdrahtet Phönix-Gold/MF real, schützt Gold-Integrität bei Storno & Fake-Events, kappt cdTrim/Bollwerk und prüft Intro/Trade-offs (v1.1.1)", async () => {
    // B-01: Phönix-Küken erhöht real Idle-Gold und Loot-Magic-Find (inkl. Kauftruhe/Mission/Idle)
    const phoenixBase: GameEvent[] = [];
    for (let d = 0; d < 20; d += 1) {
      const ms = BASE_MS - d * 86_400_000;
      const dayStr = new Date(ms).toISOString().slice(0, 10);
      phoenixBase.push(
        exerciseEvent({ personId: PERSON, deviceId: DEVICE, exercise: "JOG", amount: 150, nowMs: ms, localDate: dayStr }),
      );
    }
    phoenixBase.push(
      missionEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 100, stage: 12, won: true, durationS: 12, goldDelta: 1000, keyUsed: false }),
      idleEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS - 3_600_000, fromMs: BASE_MS - 18_000_000, toMs: BASE_MS - 3_600_000, goldDelta: 100 }),
    );
    const withPhoenix: GameEvent[] = [
      ...phoenixBase,
      companionChosenEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 200, companionId: "phoenixkueken" }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 300, companionId: "phoenixkueken", skillId: "pk_gold", toLevel: 1, goldSpent: 180 }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 400, companionId: "phoenixkueken", skillId: "pk_gold", toLevel: 2, goldSpent: 330 }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 500, companionId: "phoenixkueken", skillId: "pk_gold", toLevel: 3, goldSpent: 540 }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 600, companionId: "phoenixkueken", skillId: "pk_gold", toLevel: 4, goldSpent: 810 }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 700, companionId: "phoenixkueken", skillId: "pk_gold", toLevel: 5, goldSpent: 1290 }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 800, companionId: "phoenixkueken", skillId: "pk_schatz", toLevel: 1, goldSpent: 3250 }),
    ];
    const idleBase = recomputeIdleBooking(phoenixBase, PERSON, BASE_MS + 5 * 3_600_000);
    const idlePhoenix = recomputeIdleBooking(withPhoenix, PERSON, BASE_MS + 5 * 3_600_000);
    expect(idleBase).not.toBeNull();
    expect(idlePhoenix).not.toBeNull();
    expect(idlePhoenix!.goldDelta).toBeGreaterThan(idleBase!.goldDelta);

    let mfDiffFound = false;
    for (let s = 1; s <= 120; s += 1) {
      const bLoot = missionLoot({ events: phoenixBase, personId: PERSON, day: DAY, stage: 12, won: true, keyed: true, seed: s, nowMs: BASE_MS + 1000 });
      const pLoot = missionLoot({ events: withPhoenix, personId: PERSON, day: DAY, stage: 12, won: true, keyed: true, seed: s, nowMs: BASE_MS + 1000 });
      const bSum = bLoot.reduce((acc, it) => acc + it.quality, 0);
      const pSum = pLoot.reduce((acc, it) => acc + it.quality, 0);
      if (pSum > bSum) {
        mfDiffFound = true;
        break;
      }
    }
    expect(mfDiffFound).toBe(true);
    expect(buyChestLoot({ events: withPhoenix, personId: PERSON, day: DAY, stage: 12, seed: 7, nowMs: BASE_MS + 1000 }).length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(idleLootFor({ events: withPhoenix, personId: PERSON, day: DAY, fromMs: BASE_MS - 3_600_000, toMs: BASE_MS + 36_000_000, stage: 12 }))).toBe(true);

    // B-02: EntryVoided hält Skills erhalten & spend konsistent; zu billiges goldSpent wird abgewiesen; deaktivierter Skill re-aktiviert beim Upgrade nicht
    const voidEvents: GameEvent[] = [
      missionEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS, stage: 8, won: true, durationS: 10, goldDelta: 5000, keyUsed: false }),
      exerciseEvent({ personId: PERSON, deviceId: DEVICE, exercise: "PUSHUP", amount: 200, nowMs: BASE_MS + 100, localDate: DAY }),
      exerciseEvent({ personId: PERSON, deviceId: DEVICE, exercise: "PUSHUP", amount: 200, nowMs: BASE_MS + 200, localDate: DAY }),
    ];
    const exToVoid = voidEvents[2];
    const afterBuy: readonly GameEvent[] = Object.freeze([
      ...voidEvents,
      companionChosenEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 300, companionId: "glutloewe" }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 400, companionId: "glutloewe", skillId: "gl_staerke", toLevel: 1, goldSpent: 180 }),
      companionSkillSelectedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 450, companionId: "glutloewe", row: 1, skillId: null }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 460, companionId: "glutloewe", skillId: "gl_staerke", toLevel: 2, goldSpent: 330 }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 500, companionId: "glutloewe", skillId: "gl_bruellen", toLevel: 1, goldSpent: 420 }),
      // Unterbezahlter Hack-Versuch (180 statt 2200) -> muss abgewiesen werden
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 600, companionId: "glutloewe", skillId: "gl_koenig", toLevel: 1, goldSpent: 180 }),
      voidEvent({ personId: PERSON, deviceId: DEVICE, targetId: exToVoid.id, nowMs: BASE_MS + 700 }),
    ]);
    const afterVoidSettled = settleCompanions(afterBuy, PERSON, DAY, 15);
    expect(afterVoidSettled.skillLevels.gl_bruellen).toBe(1);
    expect(afterVoidSettled.skillLevels.gl_koenig).toBeUndefined();
    expect(afterVoidSettled.selectedByCompanion.glutloewe[1]).toBeNull();
    expect(afterVoidSettled.spent).toBe(180 + 330 + 420);
    expect(afterVoidSettled.spent).toBe(companionSpend(afterBuy, PERSON));
    expect(activeCompanionCombat(afterBuy, PERSON, DAY, 15)?.spell).toBeNull();

    // Wire-Minimum 180
    const lowGoldRaw = JSON.parse(
      JSON.stringify(
        companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 800, companionId: "glutloewe", skillId: "gl_staerke", toLevel: 1, goldSpent: 180 }),
      ),
    ) as { payload: { goldSpent: number } };
    lowGoldRaw.payload.goldSpent = 100;
    expect(parseStrictEventJson(JSON.stringify(lowGoldRaw))).toBeNull();

    // B-03: cdTrim und castZeitgreifer erhöhen niemals CDs
    const owlHero = boostHero(heroStats({ level: 30, attributes: { STR: { total: 40 }, DEX: { total: 40 }, DEF: { total: 40 }, END: { total: 40 } } }), {
      dmg: 20,
      life: 20,
    });
    const owlSpell = companionSkillsFor("sterneneule").find((s) => s.id === "se_zeit")!.spell!(3, 1);
    const owlSt = startFight(owlHero, 12, true, {
      companion: { id: "sterneneule", stage: 2, runSpeedPct: 0, spell: owlSpell },
    });
    owlSt.phase = "fight";
    owlSt.foeHp = 5000;
    owlSt.foeMax = 5000;
    owlSt.kit = {
      cd: [0, 20, 120, 0],
      standfest: 0,
      mutsprung: 0,
      spurt: false,
      miss: false,
      spark: false,
      minReadyTick: [owlSt.tick + 99, owlSt.tick + 79, owlSt.tick + 10, owlSt.tick + 99],
    };
    const trimStep = fightStepLoadout(owlSt, 0.05, { auto: false, slots: ["spurt", "charge", "standfest", null] }, mulberry32(9));
    expect(trimStep.state.kit!.cd[0]).toBe(0);
    expect(trimStep.state.kit!.cd[1]).toBeLessThanOrEqual(20);
    expect(trimStep.state.kit!.cd[3]).toBe(0);
    castZeitgreifer(trimStep.state, trimStep.state.kit, null, ["spurt", "charge", "standfest", null]);
    expect(trimStep.state.kit!.cd[0]).toBe(0);

    // B-04: Warm-Cache Hit
    expect(settleCompanions(afterBuy, PERSON, DAY, 15)).toBe(afterVoidSettled);

    // H-01: hasPersonActivity
    const brandNew = [
      lookEvent({
        personId: PERSON,
        deviceId: DEVICE,
        choice: { sex: "m", hair: 0, hairColor: 0, eyeColor: 0, top: 0, pants: 0, shoes: 0 },
        nowMs: BASE_MS,
      }),
    ];
    expect(hasPersonActivity(brandNew, PERSON)).toBe(false);
    expect(hasPersonActivity([...brandNew, exToVoid], PERSON)).toBe(true);

    // H-02: Negative Trade-offs (armor/dodge) wirken real bei 0 % Gear-Affix
    const rawH = heroStats({ level: 15, attributes: { STR: { total: 20 }, DEX: { total: 20 }, DEF: { total: 20 }, END: { total: 20 } } });
    const zeroGear = { dmg: 0, life: 0, armor: 0, dodge: 0, block: 0, cdr: 0, thorns: 0, hit: 0, critChance: 0, critDmg: 0 };
    const noPenHero = boostHero(rawH, mergeCompanionAura(zeroGear, null, false));
    const negPenHero = boostHero(rawH, mergeCompanionAura(zeroGear, { armor: -5, dodge: -5 }, false));
    expect(negPenHero.armor).toBeLessThan(noPenHero.armor);
    expect(negPenHero.dodge).toBeLessThan(noPenHero.dodge);

    // M-01: ks_schild enrage-gedämpft, bollwerkHp vor companionShieldHp, companionAbsorb float, wallLoadout mit companion
    const turtleSpell = companionSkillsFor("schildkroete").find((s) => s.id === "ks_schild")!.spell!(5, 1);
    const tState = startFight(owlHero, 12, true, {
      companion: { id: "schildkroete", stage: 3, runSpeedPct: 0, spell: turtleSpell },
    });
    tState.phase = "fight";
    tState.foeHp = 5000;
    tState.foeMax = 5000;
    tState.foeAt = tState.tick;
    tState.companionShieldHp = 40;
    tState.kit = {
      cd: [100, 100, 100, 100],
      standfest: 0,
      mutsprung: 0,
      spurt: false,
      miss: false,
      spark: false,
      bollwerkHp: 50,
      bollwerkMax: 50,
      minReadyTick: [0, 0, 0, 0],
    };
    expect(hasActiveCombatShield(undefined, tState.companionShieldHp)).toBe(true);
    expect(combatActiveBuffs({ kit: undefined, frostShield: 0, puddleTicks: 0, stunTicks: 0, timeFreezeTicks: 0, companionRateBuff: 40 }).some((b) => b.label.includes("Angriffsgeschw."))).toBe(true);
    const hitStep = fightStepLoadout(tState, 0.05, { auto: false, slots: ["charge", null, null, null] }, mulberry32(3));
    expect(hitStep.floats.some((f) => f.kind === "companionAbsorb") || (hitStep.state.kit?.bollwerkHp ?? 0) < 50).toBe(true);
    const wBase = wallLoadout(owlHero, ["charge", null, null, null]);
    const wComp = wallLoadout(owlHero, ["charge", null, null, null], undefined, {
      companion: { id: "glutloewe", stage: 3, runSpeedPct: 0, spell: companionSkillsFor("glutloewe").find((s) => s.id === "gl_bruellen")!.spell!(5, 1.2) },
    });
    expect(wComp).toBeGreaterThanOrEqual(wBase);

    // M-02: FakeRelay akzeptiert die 3 Begleiter-Events und blockt goldSpent < 180
    const fam = "fam-companion-test";
    const relay = new FakeRelay("admin-test", sha256Hex(fam));
    relay.handle("POST", "/v1/join", fam, JSON.stringify({ deviceId: DEVICE, personId: PERSON }));
    const validBatch = [
      companionChosenEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 1000, companionId: "glutloewe" }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 1100, companionId: "glutloewe", skillId: "gl_staerke", toLevel: 1, goldSpent: 180 }),
      companionSkillSelectedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 1200, companionId: "glutloewe", row: 1, skillId: "gl_staerke" }),
    ].map((e) => JSON.parse(canonicalEventJson(e)) as JsonObject);
    const okRes = await relay.asApi(fam).postEvents(validBatch);
    expect(okRes.status).toBe(200);
    const badRes = await relay.asApi(fam).postEvents([lowGoldRaw]);
    expect(badRes.status).toBe(400);
  });

  it("unterscheidet fliegende Begleiter korrekt und markiert den Bodenschatten (.comp-shadow)", () => {
    expect(isFlyingCompanion("sterneneule")).toBe(true);
    expect(isFlyingCompanion("phoenixkueken")).toBe(true);
    expect(isFlyingCompanion("glutloewe")).toBe(false);
    expect(isFlyingCompanion("silberluchs")).toBe(false);
    expect(isFlyingCompanion("schildkroete")).toBe(false);

    for (const comp of COMPANIONS) {
      const variants = ([1, 2, 3, 4] as const).map((stage) => {
        const svg = companionSvg(comp.id, stage);
        expect(svg).toContain('class="comp-shadow"');
        expect(svg).not.toContain('class="comp-crown"');
        return svg;
      });
      expect(new Set(variants).size).toBe(4);
    }
  });

  it("skaliert Begleiter bis Stufe 99 streng monoton mit Schwellen 1/8/18/32 und erkennt aktive Auren", () => {
    expect(MAX_COMPANION_LEVEL).toBe(99);
    expect(COMPANION_ROW_UNLOCK_LEVELS).toEqual({ 1: 1, 2: 8, 3: 18, 4: 32 });
    expect(COMPANION_STAGE_LABELS).toEqual({ 1: "Jungtier", 2: "Gefährte", 3: "Wächter", 4: "Meister" });
    expect(companionStageOf(1)).toBe(1);
    expect(companionStageOf(7)).toBe(1);
    expect(companionStageOf(8)).toBe(2);
    expect(companionStageOf(17)).toBe(2);
    expect(companionStageOf(18)).toBe(3);
    expect(companionStageOf(31)).toBe(3);
    expect(companionStageOf(32)).toBe(4);
    expect(companionStageOf(99)).toBe(4);

    for (const comp of COMPANIONS) {
      expect(comp.milestones).toHaveLength(99);
      expect(comp.milestones[0]).toBe(0);
      for (let i = 1; i < comp.milestones.length; i += 1) {
        expect(comp.milestones[i]).toBeGreaterThan(comp.milestones[i - 1]);
      }
      expect(comp.milestones[98]).toBeGreaterThan(50_000);
    }

    expect(hasActiveCompanionAura(null)).toBe(false);
    expect(hasActiveCompanionAura({})).toBe(false);
    expect(hasActiveCompanionAura({ dmg: 0, gold: 0 })).toBe(false);
    expect(hasActiveCompanionAura({ dmg: 2 })).toBe(true);
    expect(hasActiveCompanionAura({ gold: 5 })).toBe(true);
  });

  it("wahrt geschärfte Begleiter-Identitäten (v1.1.6) ohne artfremde Buffs", () => {
    // Glutlöwe: reiner Kraft-/Feuerfokus -> keine positiven Krit-, Tempo- oder Schutzwerte
    for (const s of companionSkillsFor("glutloewe")) {
      const a = s.aura?.(5) ?? {};
      expect(a.critChance ?? 0, s.id).toBeLessThanOrEqual(0);
      expect(a.critDmg ?? 0, s.id).toBeLessThanOrEqual(0);
      expect(a.hit ?? 0, s.id).toBeLessThanOrEqual(0);
      expect(a.armor ?? 0, s.id).toBeLessThanOrEqual(0);
      expect(a.dodge ?? 0, s.id).toBeLessThanOrEqual(0);
    }

    // Sternen-Eule: Abklingzeit, Heilung & Magie -> kein Ausweichen und kein positiver Schaden
    for (const s of companionSkillsFor("sterneneule")) {
      const a = s.aura?.(5) ?? {};
      expect(a.dodge ?? 0, s.id).toBeLessThanOrEqual(0);
      expect(a.dmg ?? 0, s.id).toBeLessThanOrEqual(0);
    }

    // Phönix-Küken: Lauftempo, Ausdauer, Gold & Beute -> kein positiver Schaden, kein Angriffsgeschw.-Buff
    for (const s of companionSkillsFor("phoenixkueken")) {
      const a = s.aura?.(5) ?? {};
      expect(a.dmg ?? 0, s.id).toBeLessThanOrEqual(0);
      expect(a.hit ?? 0, s.id).toBeLessThanOrEqual(0);
    }

    // Löwenwucht & Nachtruhe verstärken Begleiter-Zauber messbar über spellPowerPct
    const seEvents: GameEvent[] = [];
    for (let d = 0; d < 120; d += 1) {
      const ms = BASE_MS - d * 86_400_000;
      const dStr = new Date(ms).toISOString().slice(0, 10);
      seEvents.push(
        exerciseEvent({ personId: PERSON, deviceId: DEVICE, exercise: "PLANK", amount: 500, nowMs: ms, localDate: dStr }),
      );
    }
    seEvents.push(
      missionEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS, stage: 20, won: true, durationS: 10, goldDelta: 15_000, keyUsed: false }),
      companionChosenEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 100, companionId: "sterneneule" }),
      companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 200, companionId: "sterneneule", skillId: "se_licht", toLevel: 1, goldSpent: 420 }),
    );
    const baseOwl = activeCompanionCombat(seEvents, PERSON, DAY, 50);
    const boostedOwl = activeCompanionCombat(
      [
        ...seEvents,
        companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 300, companionId: "sterneneule", skillId: "se_ruhe", toLevel: 1, goldSpent: 1200 }),
        companionSkillUpgradedEvent({ personId: PERSON, deviceId: DEVICE, nowMs: BASE_MS + 400, companionId: "sterneneule", skillId: "se_kosmos", toLevel: 1, goldSpent: 2200 }),
      ],
      PERSON,
      DAY,
      50,
    );
    expect(boostedOwl?.level ?? 0).toBeGreaterThanOrEqual(32);
    expect(baseOwl?.spell?.value).toBeGreaterThan(5);
    expect(boostedOwl?.spell?.value ?? 0).toBeGreaterThan(baseOwl?.spell?.value ?? 0);
  });
});
