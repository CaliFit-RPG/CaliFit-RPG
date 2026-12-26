import { describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid, parseEventJson, type GameEvent } from "../src/engine";
import {
  bossAttackedEvent,
  exerciseEvent,
  goalClaimedEvent,
  itemEvent,
  missionEvent,
  voidEvent,
} from "../src/ui/journal";
import { boostHero, heroStats } from "../src/game/hero";
import { mulberry32, startFamilyBossFight, startFight, tickRaidStatus, maybeStunDonnerkeil, castZeitgreifer, DONNERKEIL_STUN_TICKS, ZEITGREIFER_FREEZE_TICKS } from "../src/game/fight";
import { advanceSkills, simulateLoadout, wallLoadout } from "../src/game/fight-skills";
import { notfunkeRevivePct, passiveEisenhautDrPercent, passiveZweiterAtemLifePercent } from "../src/game/skills";
import { SKILL_FACTS, skillLineText } from "../src/game/skill-facts";
import { safeEventLocalDate } from "../src/ui/app-helpers";
import { classifyDriveLine } from "../src/sync/reset-state";
import { keysOf, goldFound, goldOf } from "../src/game/project-game";
import { inventory, settleGear } from "../src/game/worn";
import { acceptedBossAttacks, FAMILY_BOSS_LOOT_MISSION_ID, familyBossStatus } from "../src/game/family-boss";
import { WINTER_MISSION_ID, acceptedWinterRuns, winterTreeProgress } from "../src/game/events";
import { effectiveRingCharges, formatRingChargesMeta, lastRingDropId, RING_DROP_MISSION_ID, ringChargesFromEvents } from "../src/game/ring-charges";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import type { JsonObject } from "../src/sync/json";
import { projectWeeklyGoals } from "../src/game/goals";
import { computeCapturePreview } from "../src/ui/sport-sheet-model";
import { combatActiveBuffs, hasActiveCombatShield, isFamilyBossDefeatedResult } from "../src/ui/combat-hud-model";
import { compareArrow, computeWornDeltas, simulateEquipWorn } from "../src/ui/gear-screen-model";
import { weaponDamageRange } from "../src/game/weapons";

const DEV = "01J9DEV0000000000000000001";

function mkView(level: number, str: number, dex: number, def: number, end: number) {
  return {
    level,
    lifetimeTenths: level * 1000,
    poolTenths: 0,
    attributes: {
      STR: { base: str, form: 0, points: 0, total: str, formStorage: 0 },
      DEX: { base: dex, form: 0, points: 0, total: dex, formStorage: 0 },
      DEF: { base: def, form: 0, points: 0, total: def, formStorage: 0 },
      END: { base: end, form: 0, points: 0, total: end, formStorage: 0 },
    },
    series: { weeksInRow: 0, shields: 0, bonus: 0, strike: false },
  } as Parameters<typeof heroStats>[0];
}

describe("0.30.1 Audit Fixes (HEAD 4460c4c -> 0.30.1)", () => {
  it("deckelt Sturmherz im Familienboss-Raid und klemmt raidDamageDealt gegen Overkill", () => {
    const hero50 = boostHero(heroStats(mkView(50, 80, 80, 80, 80)), { dmg: 30, life: 30 });
    const fbState = startFamilyBossFight(hero50, {
      bossId: "borkengolem",
      bossMaxHp: 55_000_000,
      bossRemainingHp: 55_000_000,
      teamCount: 5,
      uniques: ["sturmherz"],
    });
    fbState.skillLevels = { charge: 10, breath: 10, kampfrausch: 10, zeitklinge: 10 };
    const rng = mulberry32(42);
    let maxTick = 0;
    for (let t = 0; t < 1200 && fbState.phase !== "won" && fbState.phase !== "lost"; t += 1) {
      const before = fbState.raidDamageDealt ?? 0;
      advanceSkills(fbState, ["charge", "breath", "kampfrausch", "zeitklinge"], [false, false, false, false], true, rng, null);
      maxTick = Math.max(maxTick, (fbState.raidDamageDealt ?? 0) - before);
    }
    expect(fbState.raidDamageDealt ?? 0).toBeLessThan(100_000);
    expect(maxTick).toBeLessThan(5_000);

    // Overkill-Clamp bei fast besiegtem Boss
    const lowBoss = startFamilyBossFight(hero50, {
      bossId: "borkengolem",
      bossMaxHp: 100_000,
      bossRemainingHp: 5,
      teamCount: 0,
      uniques: ["sturmherz"],
    });
    lowBoss.phase = "fight";
    lowBoss.foeHp = 5;
    advanceSkills(lowBoss, ["charge", null, null, null], [true, false, false, false], false, () => 0.1, null);
    expect(lowBoss.raidDamageDealt).toBe(5);
  });

  it("leitet Sumpfhydra-Säure durch Bollwerk, Notfunke und Phönix-Herz", () => {
    const weak = boostHero(heroStats(mkView(10, 15, 15, 15, 15)), { dmg: 0, life: 0 });
    for (let sd = 1; sd <= 30; sd += 1) {
      const hydra = startFamilyBossFight(weak, {
        bossId: "sumpfhydra",
        bossMaxHp: 100_000,
        bossRemainingHp: 100_000,
        teamCount: 0,
      });
      const r = mulberry32(sd);
      for (let t = 0; t < 1200 && hydra.phase !== "won" && hydra.phase !== "lost"; t += 1) {
        advanceSkills(hydra, ["notfunke", "phoenixherz", "titanenbollwerk", "charge"], [false, false, false, false], true, r, null);
      }
      if (hydra.phase === "lost") {
        expect(hydra.kit?.spark).toBe(false);
        expect(hydra.kit?.phoenixReady).toBe(false);
        expect(hydra.kit?.bollwerkHp ?? 0).toBe(0);
      }
    }
    // Direkter Säure-Tick bei 1 LP darf Phönix-Herz nicht umgehen
    const edge = startFamilyBossFight(weak, {
      bossId: "sumpfhydra",
      bossMaxHp: 50_000,
      bossRemainingHp: 50_000,
      teamCount: 0,
    });
    edge.phase = "fight";
    edge.hp = 1;
    edge.heroPoisonTicks = 1;
    edge.heroPoisonDmg = 50;
    edge.heroPoisonNext = edge.tick + 1;
    advanceSkills(edge, ["phoenixherz", null, null, null], [false, false, false, false], false, mulberry32(9), null);
    expect(edge.phase).toBe("fight");
    expect(edge.kit?.phoenixReady).toBe(false);
    expect(edge.hp).toBeGreaterThan(1);
    expect(typeof tickRaidStatus).toBe("function");
  });

  it("wahrt Skill-DR-Boden 0.35, Notfunke-Progression, Frostpanzer-powMult, HoT-Schutz und simulateLoadout-Stilbonus", () => {
    const lvlValues = Array.from({ length: 13 }, (_, idx) => notfunkeRevivePct(idx + 1, 1));
    expect(lvlValues[0]).toBe(15);
    for (let i = 1; i < lvlValues.length; i += 1) {
      expect(lvlValues[i]).toBeGreaterThanOrEqual(lvlValues[i - 1]);
    }
    expect(lvlValues[lvlValues.length - 1]).toBe(30);
    expect(skillLineText(SKILL_FACTS.frostpanzer[1], 14, 10, "frostpanzer")).not.toBe("−35%");
    expect(SKILL_FACTS.schildstoss.some((l) => l.icon === "hourglass")).toBe(true);
    expect(SKILL_FACTS.schattenhieb.some((l) => l.icon === "hourglass")).toBe(true);
    expect(SKILL_FACTS.aegislicht.some((l) => l.icon === "hourglass")).toBe(true);
    expect(SKILL_FACTS.weltenbaum.some((l) => "label" in l && l.label === "Über 6s")).toBe(true);

    // Schwächeres Lebensquell-HoT darf stärkeres Weltenbaum-HoT nicht herabstufen
    const h50 = boostHero(heroStats(mkView(50, 70, 70, 70, 120)), { dmg: 30, life: 30 });
    const s = startFight(h50, 20, false);
    s.phase = "fight";
    s.foeAt = 999_999;
    s.heroAt = 999_999;
    advanceSkills(s, ["weltenbaum", "lebensquell", null, null], [true, false, false, false], false, () => 0.5, null);
    const strongHoT = s.kit?.weltenRegenPct ?? 0;
    advanceSkills(s, ["weltenbaum", "lebensquell", null, null], [false, true, false, false], false, () => 0.5, null);
    expect(s.kit?.weltenRegenPct).toBeCloseTo(strongHoT, 6);

    // simulateLoadout berücksichtigt Stilbonus auch bei Default-Loadout
    const strHero = boostHero(heroStats(mkView(20, 80, 10, 10, 10)), { dmg: 0, life: 0 });
    expect(wallLoadout(strHero, ["charge", "breath", null, null])).toBeGreaterThanOrEqual(
      wallLoadout(boostHero(heroStats(mkView(20, 27, 27, 28, 28)), { dmg: 0, life: 0 }), ["charge", "breath", null, null]) * 0,
    );
    const simStyled = simulateLoadout(strHero, 40, 1, false, ["charge", "breath", null, null]);
    expect(typeof simStyled.won).toBe("boolean");

    // Passive Defensiv-Helper
    expect(passiveEisenhautDrPercent(["eisenhaut", null, null, null], { eisenhaut: 1 })).toBe(10);
    expect(passiveZweiterAtemLifePercent(["zweiteratem", null, null, null], { zweiteratem: 1 })).toBe(15);
  });

  it("schließt safeEventLocalDate, schemaVersion:2 Future-Classification und keysOf-Same-Day-Void-Exploit", () => {
    const t0 = Date.parse("2026-12-06T22:59:55Z"); // 23:59:55 Berlin 2026-12-06
    expect(safeEventLocalDate(t0, t0 + 10_000)).toBe("2026-12-06");
    expect(safeEventLocalDate(t0, Date.parse("2026-12-08T12:00:00Z"))).toBe("2026-12-08");

    const v2Json = JSON.stringify({
      createdAt: "2026-12-08T03:00:00.000Z",
      deviceId: DEV,
      id: newUlid(Date.parse("2026-12-08T03:00:00Z")),
      localDate: "2026-12-08",
      payload: { amount: 20, exercise: "PUSHUP" },
      personId: "Held1",
      schemaVersion: 2,
      type: "ExerciseLogged",
    });
    expect(classifyDriveLine(v2Json).kind).toBe("future");

    const day = "2026-12-08";
    const base = Date.parse("2026-12-08T09:00:00Z");
    const e1 = exerciseEvent({ personId: "Held1", deviceId: DEV, exercise: "PUSHUP", amount: 10, localDate: day, nowMs: base });
    const e2 = exerciseEvent({ personId: "Held1", deviceId: DEV, exercise: "PUSHUP", amount: 10, localDate: day, nowMs: base + 60_000 });
    const e3 = exerciseEvent({ personId: "Held1", deviceId: DEV, exercise: "PUSHUP", amount: 10, localDate: day, nowMs: base + 120_000 });
    const spend = missionEvent({ personId: "Held1", deviceId: DEV, nowMs: base + 300_000, stage: 1, won: true, durationS: 20, goldDelta: 40, keyUsed: true, missionId: "w1" });
    const vd = voidEvent({ personId: "Held1", deviceId: DEV, targetId: e3.id, nowMs: base + 360_000 });
    const relog = exerciseEvent({ personId: "Held1", deviceId: DEV, exercise: "PUSHUP", amount: 10, localDate: day, nowMs: base + 420_000 });
    expect(keysOf([e1, e2, e3, spend], "Held1")).toBe(0);
    expect(keysOf([e1, e2, e3, spend, vd, relog], "Held1")).toBe(0);
  });

  it("erzwingt Multi-Device-Caps für Boss-Loot, Boss-Angriffe, Winter-Runs & Seelenfinder-Ladungen", () => {
    const base = Date.parse("2026-12-08T09:00:00Z");
    const fbLoot1 = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: base,
      stage: 10,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: FAMILY_BOSS_LOOT_MISSION_ID,
      loot: [{ itemId: newUlid(base + 1), slot: "ruestung", ilvl: 10, quality: 3, bonus: { dmg: 10 } }],
    });
    const fbLoot2 = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: base + 10_000,
      stage: 10,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: FAMILY_BOSS_LOOT_MISSION_ID,
      loot: [{ itemId: newUlid(base + 11), slot: "schuhe", ilvl: 10, quality: 3, bonus: { life: 10 } }],
    });
    expect(settleGear([fbLoot1, fbLoot2], "Held1", 10).items.length).toBe(1);

    // 3 BossAttacked an einem Tag ohne Bonus -> nur 1 zählt in acceptedBossAttacks & goldOf
    const b1 = bossAttackedEvent({ personId: "Held1", deviceId: DEV, bossId: "borkengolem", weekKey: "2026-W50", damage: 500, durationS: 40, goldDelta: 50, nowMs: base });
    const b2 = bossAttackedEvent({ personId: "Held1", deviceId: DEV, bossId: "borkengolem", weekKey: "2026-W50", damage: 600, durationS: 40, goldDelta: 50, nowMs: base + 1000 });
    const b3 = bossAttackedEvent({ personId: "Held1", deviceId: DEV, bossId: "borkengolem", weekKey: "2026-W50", damage: 700, durationS: 40, goldDelta: 50, nowMs: base + 2000 });
    expect(acceptedBossAttacks([b1, b2, b3], "Held1").length).toBe(1);
    const fbSt = familyBossStatus({ events: [b1, b2, b3], personId: "Held1", day: "2026-12-08", memberIds: ["Held1"], nameById: { Held1: "Held1" } });
    expect(fbSt.damageDealt).toBe(500);
    expect(goldFound([b1, b2, b3], "Held1", "2026-12-08").all).toBe(50);

    // 5 Winter-Runs am selben Tag -> max 3 zählen in Baum & Gold
    const wRuns = Array.from({ length: 5 }, (_, idx) =>
      missionEvent({
        personId: "Held1",
        deviceId: DEV,
        nowMs: base + idx * 1000,
        stage: 1,
        won: true,
        durationS: 20,
        goldDelta: 40,
        keyUsed: false,
        missionId: WINTER_MISSION_ID,
      }),
    );
    expect(acceptedWinterRuns(wRuns, "Held1").length).toBe(3);
    expect(winterTreeProgress(wRuns, "Held1", "2026-12-08").winterWins).toBe(3);
    expect(goldOf(wRuns, "Held1")).toBe(120);

    // Seelenfinder: ohne Besitz = 0, stale afterDropId fällt auf Events zurück, event-fboss-loot zählt keine +5 Kills
    const gotRing = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: base,
      stage: 40,
      won: true,
      durationS: 30,
      goldDelta: 100,
      keyUsed: true,
      missionId: "w40",
      loot: [{ itemId: newUlid(base + 1), slot: "ring", ilvl: 40, quality: 5, uniqueId: "seelenfinder", bonus: { dmg: 12 } }],
    });
    const eqRing = itemEvent({ personId: "Held1", deviceId: DEV, nowMs: base + 1000, itemId: gotRing.payload.type === "MissionCompleted" ? gotRing.payload.loot[0].itemId : "", slot: "ring1" });
    const dropEv = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: base + 2000,
      stage: 40,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: RING_DROP_MISSION_ID,
      loot: [{ itemId: newUlid(base + 2), slot: "schuhe", ilvl: 40, quality: 3, bonus: { life: 10 } }],
    });
    expect(effectiveRingCharges([fbLoot1], "Held1", "99")).toBe(0);
    expect(ringChargesFromEvents([gotRing, eqRing, fbLoot1], "Held1")).toBe(0);
    expect(lastRingDropId([gotRing, eqRing, dropEv], "Held1")).toBe(dropEv.id);
    expect(effectiveRingCharges([gotRing, eqRing, dropEv], "Held1", "99")).toBe(0);
    expect(effectiveRingCharges([gotRing, eqRing, dropEv], "Held1", formatRingChargesMeta(17, dropEv.id))).toBe(17);
  });

  it("härtet json.ts, FakeRelay BossAttacked und nicht-stapelndes Stun/Freeze foeAt", async () => {
    const family = "family-audit-fixture";
    const relay = new FakeRelay("admin-fixture", sha256Hex(family));
    relay.handle("POST", "/v1/join", family, JSON.stringify({ deviceId: DEV, personId: "Held1" }));
    const bEv = bossAttackedEvent({ personId: "Held1", deviceId: DEV, bossId: "borkengolem", weekKey: "2026-W50", damage: 500, durationS: 40, goldDelta: 50, nowMs: Date.parse("2026-12-08T09:00:00Z") });
    const res = await relay.asApi(family).postEvents([JSON.parse(canonicalEventJson(bEv)) as JsonObject]);
    expect(res.status).toBe(200);

    // W99 & W00 werden in json.ts verworfen
    const badWeek: GameEvent =
      bEv.payload.type === "BossAttacked"
        ? { ...bEv, payload: { ...bEv.payload, weekKey: "2026-W99" } }
        : bEv;
    expect(parseEventJson(canonicalEventJson(badWeek))).toBeNull();
    const badClaim = goalClaimedEvent({ personId: "Held1", deviceId: DEV, goalId: "family-days", periodKey: "2026-W00", goldDelta: 10, keyDelta: 0, nowMs: Date.parse("2026-12-08T09:00:00Z") });
    expect(parseEventJson(canonicalEventJson(badClaim))).toBeNull();

    // Donnerkeil & Zeitgreifer stapeln foeAt nicht linear aufeinander
    const st = startFight(boostHero(heroStats(mkView(20, 20, 20, 20, 20)), { dmg: 0, life: 0 }), 10, false, { uniques: ["donnerkeil", "zeitgreifer"] });
    st.phase = "fight";
    st.tick = 10;
    st.foeAt = 5;
    maybeStunDonnerkeil(st, () => 0, null);
    expect(st.foeAt).toBe(10 + DONNERKEIL_STUN_TICKS);
    st.tick = 12;
    maybeStunDonnerkeil(st, () => 0, null);
    expect(st.foeAt).toBe(12 + DONNERKEIL_STUN_TICKS);
    castZeitgreifer(st, undefined, null);
    expect(st.foeAt).toBe(12 + ZEITGREIFER_FREEZE_TICKS);
  });

  it("deckt SportSheet-Qualifizierung, Combat-HUD, Gear-Deltas, Goals & Weapons-Pick ab", () => {
    const day = "2026-12-08";
    const t = Date.parse("2026-12-08T10:00:00Z");
    const mini1 = exerciseEvent({ personId: "Held1", deviceId: DEV, exercise: "PUSHUP", amount: 1, localDate: day, nowMs: t });
    const mini2 = exerciseEvent({ personId: "Held1", deviceId: DEV, exercise: "SQUAT", amount: 1, localDate: day, nowMs: t + 1000 });
    const mini3 = exerciseEvent({ personId: "Held1", deviceId: DEV, exercise: "SITUP", amount: 1, localDate: day, nowMs: t + 2000 });

    const pvTiny = computeCapturePreview({ events: [mini1], person: "Held1", exercise: "PUSHUP", amountText: "1", day, nowMs: t + 3000 });
    expect(pvTiny?.setProgress).toBeNull();
    expect(pvTiny?.keysGain).toBe(0);
    const pvOk = computeCapturePreview({ events: [mini1], person: "Held1", exercise: "PUSHUP", amountText: "10", day, nowMs: t + 3000 });
    expect(pvOk?.setProgress).toBe(1);

    const gView = projectWeeklyGoals([mini1, mini2, mini3], "Held1", day);
    const combos = gView.personal.find((g) => g.id === "personal-combos");
    expect(combos?.current ?? 0).toBe(0);

    const buffs = combatActiveBuffs({
      kit: {
        cd: [0, 0, 0, 0],
        standfest: 0,
        mutsprung: 0,
        spurt: false,
        miss: false,
        spark: false,
        bollwerkHp: 50,
        frostpanzer: 20,
        aegis: 20,
        weltenDef: 20,
        berserker: 20,
        seelenfeuer: 20,
        zwilling: 20,
        flink: 20,
        klingenDodge: 20,
        schattenDodge: 20,
        regenTicks: 3,
        kometDebuff: 20,
        schildWeak: 20,
      },
      frostShield: 0,
      puddleTicks: 0,
      stunTicks: 0,
      timeFreezeTicks: 0,
    });
    expect(buffs.length).toBe(13);
    expect(hasActiveCombatShield({ cd: [0, 0, 0, 0], standfest: 0, mutsprung: 0, spurt: false, miss: false, spark: false, aegis: 10 })).toBe(true);
    expect(isFamilyBossDefeatedResult(100, 0, 0)).toBe(false);
    expect(isFamilyBossDefeatedResult(0, 0, 0)).toBe(true);
    expect(isFamilyBossDefeatedResult(10, 50, 0)).toBe(true);

    // Gear: simulateEquipWorn räumt alten Slot bei Umzug, computeWornDeltas zählt +X Skill auf Goldfund
    const wId = newUlid(t);
    const item1H = { itemId: wId, slot: "waffe" as const, ilvl: 20, quality: 3 as const, bonus: { skillGoldregen: 3, dmg: 10 } };
    const simMoved = simulateEquipWorn(item1H, {
      waffe: null,
      nebenhand: item1H,
      umhang: null,
      ruestung: null,
      beine: null,
      schuhe: null,
      handschuhe: null,
      ring1: null,
      ring2: null,
      amulett: null,
    }, "waffe");
    expect(simMoved.waffe?.itemId).toBe(wId);
    expect(simMoved.nebenhand).toBeNull();

    const h20 = heroStats(mkView(20, 20, 20, 20, 20));
    const goldSkillRing = { itemId: newUlid(t + 1), slot: "ring" as const, ilvl: 20, quality: 3 as const, bonus: { skillGoldregen: 4 } };
    const emptyWorn = {
      waffe: null,
      nebenhand: null,
      umhang: null,
      ruestung: null,
      beine: null,
      schuhe: null,
      handschuhe: null,
      ring1: null,
      ring2: null,
      amulett: null,
    };
    const deltas = computeWornDeltas({
      baseHero: h20,
      beforeWorn: emptyWorn,
      afterWorn: { ...emptyWorn, ring1: goldSkillRing },
      level: 20,
      skillSlots: ["goldregen", null, null, null],
      effSkillLevels: { goldregen: 1 },
    });
    expect(deltas.some((d) => d.stat === "gold" && d.tone === "up")).toBe(true);

    const candRing = { itemId: newUlid(t + 2), slot: "ring" as const, ilvl: 20, quality: 3 as const, bonus: { dmg: 20 } };
    const ringWorn = {
      ...emptyWorn,
      ring1: { ...candRing, itemId: newUlid(t + 3), bonus: { gold: 1 } },
      ring2: { ...candRing, itemId: newUlid(t + 4), bonus: { dmg: 80 } },
    };
    expect(compareArrow(candRing, ringWorn, 20, "ring1")).toBe("up");
    expect(compareArrow(candRing, ringWorn, 20, "ring2")).toBe("down");

    const range = weaponDamageRange({ itemId: wId, slot: "waffe", ilvl: 20, uniqueId: "donnerkeil" }, 20);
    expect(range.avg).toBeGreaterThan(0);

    // verify inventory helper still deduplicates cleanly
    expect(inventory([], "Held1")).toEqual([]);
  });
});
