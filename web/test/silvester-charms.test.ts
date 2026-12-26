import { existsSync, readFileSync } from "node:fs";
import { findKotlinProtocolPath } from "./kotlin-protocol-path";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { charmSilhouetteSvg, charmSvg } from "../src/bilderbuch/charms";
import {
  CHARM_IDS,
  canonicalEventJson,
  classifyStrictEventJson,
  parseStrictEventJson,
  projectPerson,
  type CharmId,
  type GameEvent,
} from "../src/engine";
import {
  CHARMS,
  activeCharmCombat,
  combineCompanionAndCharmAura,
  pickNewYearCharm,
  settleCharms,
} from "../src/game/charms";
import { activeCompanionCombat, mergeCompanionAura } from "../src/game/companions";
import {
  SILVESTER_2026,
  SILVESTER_FIREWORKS_GOAL_ID,
  SILVESTER_ORACLE_GOAL_ID,
  SILVESTER_ROCKET_MISSION_ID,
  WINTER_2026,
  activeEvents,
  isEventActive,
} from "../src/game/events";
import { fightStep, mulberry32, startFight } from "../src/game/fight";
import { advanceSkills, wallLoadout } from "../src/game/fight-skills";
import { boostHero, goldCap, heroStats } from "../src/game/hero";
import { goldOf } from "../src/game/project-game";
import { SEELENFINDER_UNIQUE_ID, ringChargesFromEvents } from "../src/game/ring-charges";
import { totalGoldBonus, totalMagicFindBonus } from "../src/game/skills";
import { inventory } from "../src/game/worn";
import {
  SILVESTER_DAILY_ROCKET_LIMIT,
  SILVESTER_ROCKET_RUN_SPARKS,
  SILVESTER_SPORT_SPARKS,
  acceptedSilvesterRuns,
  buildRocketSequence,
  evaluateRocketTiming,
  isNewYearDay,
  isSilvesterActive,
  silvesterPeriodKeyFor,
  silvesterProgress,
  silvesterRocketGold,
  silvesterSourceFor,
} from "../src/game/silvester-event";
import { projectYearReview } from "../src/game/year-review";
import { EVENT_TYPES } from "../src/sync/protocol";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import type { JsonObject } from "../src/sync/json";
import { classifyDriveLine } from "../src/sync/reset-state";
import { compareArrow, computeWornDeltas } from "../src/ui/gear-screen-model";
import {
  bossAttackedEvent,
  charmAwardedEvent,
  charmEquippedEvent,
  correctEvent,
  exerciseEvent,
  goalClaimedEvent,
  itemEvent,
  memberAddedEvent,
  missionEvent,
  voidEvent,
} from "../src/ui/journal";

const DEV_A = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const DEV_B = "01ARZ3NDEKTSV4RRFFQ69G5FAW";
const ROOT = resolve(import.meta.dirname, "../..");

function berlinMs(day: string, hourUtc = 12): number {
  return Date.parse(`${day}T${String(hourUtc).padStart(2, "0")}:00:00Z`);
}

describe("Silvester-/Neujahrsevent (31.12.–01.01.) & Glücksbringer-Schatulle", () => {
  it("aktiviert Funkennacht strikt am 31.12.–01.01. (jährlich ab 2026) ohne Winter-Überlappung", () => {
    expect(isSilvesterActive("2026-12-30")).toBe(false);
    expect(isSilvesterActive("2026-12-31")).toBe(true);
    expect(isSilvesterActive("2027-01-01")).toBe(true);
    expect(isSilvesterActive("2027-01-02")).toBe(false);
    expect(isSilvesterActive("2027-12-31")).toBe(true);
    expect(isSilvesterActive("2028-01-01")).toBe(true);
    expect(isSilvesterActive("2025-12-31")).toBe(false);

    expect(isEventActive(SILVESTER_2026, "2026-12-31")).toBe(true);
    expect(isEventActive(WINTER_2026, "2026-12-31")).toBe(false);
    expect(activeEvents("2026-12-31").map((e) => e.id)).toEqual([SILVESTER_2026.id]);
    expect(activeEvents("2027-01-01").map((e) => e.id)).toEqual([SILVESTER_2026.id]);

    expect(isNewYearDay("2026-12-31")).toBe(false);
    expect(isNewYearDay("2027-01-01")).toBe(true);
    expect(silvesterPeriodKeyFor("2026-12-31")).toBe("2026-12-31");
    expect(silvesterPeriodKeyFor("2027-01-01")).toBe("2026-12-31");
    expect(silvesterSourceFor("2027-01-01")).toBe("silvester-2026");
  });

  it("schaltet Bleigießen am 01.01. frei durch Sport am 31.12. ODER 01.01., und erzwingt Multi-Device-Dedupe", () => {
    const members: GameEvent[] = [
      memberAddedEvent({ personId: "Held1", deviceId: DEV_A, memberId: "Held1", name: "Held1", role: "admin", nowMs: berlinMs("2026-12-01") }),
      memberAddedEvent({ personId: "Held1", deviceId: DEV_A, memberId: "Held4", name: "Held4", role: "member", nowMs: berlinMs("2026-12-01") + 1 }),
    ];

    // Am 31.12. bleibt Bleigießen verschlossen
    const dec31Only = [
      ...members,
      exerciseEvent({ personId: "Held4", deviceId: DEV_A, exercise: "SQUAT", amount: 15, localDate: "2026-12-31", nowMs: berlinMs("2026-12-31") }),
    ];
    const pDec31 = silvesterProgress(dec31Only, "Held4", "2026-12-31");
    expect(pDec31.oracleWindowOpen).toBe(false);
    expect(pDec31.hasQualifiedSport).toBe(true);
    expect(pDec31.canPourOracle).toBe(false);

    // Am 01.01. mit Sport vom 31.12. bereits freigeschaltet!
    const pJan1FromDec31 = silvesterProgress(dec31Only, "Held4", "2027-01-01");
    expect(pJan1FromDec31.oracleWindowOpen).toBe(true);
    expect(pJan1FromDec31.hasQualifiedSport).toBe(true);
    expect(pJan1FromDec31.canPourOracle).toBe(true);

    // Am 01.01. ohne Sport am 31.12. oder 01.01. gesperrt, nach 1 Satz am 01.01. frei
    const pNoSport = silvesterProgress(members, "Held4", "2027-01-01");
    expect(pNoSport.oracleWindowOpen).toBe(true);
    expect(pNoSport.hasQualifiedSport).toBe(false);
    expect(pNoSport.canPourOracle).toBe(false);

    const jan1Sport = [
      ...members,
      exerciseEvent({ personId: "Held4", deviceId: DEV_A, exercise: "PUSHUP", amount: 5, localDate: "2027-01-01", nowMs: berlinMs("2027-01-01") }),
    ];
    expect(silvesterProgress(jan1Sport, "Held4", "2027-01-01").canPourOracle).toBe(true);

    // Multi-Device-Schutz: pro (personId, source) zählt nur das chronologisch erste CharmAwarded
    const tEarly = berlinMs("2027-01-01", 10);
    const tLate = berlinMs("2027-01-01", 11);
    const dualAward: GameEvent[] = [
      ...jan1Sport,
      charmAwardedEvent({ personId: "Held4", deviceId: DEV_B, charmId: "stern", source: "silvester-2026", year: 2027, nowMs: tLate }),
      charmAwardedEvent({ personId: "Held4", deviceId: DEV_A, charmId: "kleeblatt", source: "silvester-2026", year: 2027, nowMs: tEarly }),
    ];
    const settled = settleCharms(dualAward, "Held4");
    expect(settled.owned).toHaveLength(1);
    expect(settled.owned[0]?.charmId).toBe("kleeblatt");
    expect(silvesterProgress(dualAward, "Held4", "2027-01-01").canPourOracle).toBe(false);

    // Unbesessenes Charm bevorzugen beim Ziehen im nächsten Jahr
    for (let seed = 0; seed < 12; seed += 1) {
      expect(pickNewYearCharm(settled.ownedIds, seed)).not.toBe("kleeblatt");
    }
    const allOwned = new Set<CharmId>(CHARM_IDS);
    expect(CHARM_IDS).toContain(pickNewYearCharm(allOwned, 5));
  });

  it("begrenzt Raketen-Timing strikt auf 3 Läufe/Tag (Multi-Device) & wahrt Gold-Cap + Funkenbeiträge", () => {
    const seq = buildRocketSequence(7);
    expect(seq).toHaveLength(6);
    expect(seq[5]?.isGoldFinale).toBe(true);
    expect(evaluateRocketTiming(75)).toBe("perfect");
    expect(evaluateRocketTiming(55)).toBe("good");
    expect(evaluateRocketTiming(90)).toBe("good");
    expect(evaluateRocketTiming(25)).toBe("puff");

    const maxStage100Gold = goldCap(100);
    expect(
      silvesterRocketGold({ stage: 100, baseWinGold: 50_000, perfectCount: 6, goodCount: 0, puffCount: 0, goldBonusHit: true }),
    ).toBeLessThanOrEqual(maxStage100Gold);

    const events: GameEvent[] = [
      memberAddedEvent({ personId: "Held1", deviceId: DEV_A, memberId: "Held1", name: "Held1", role: "admin", nowMs: berlinMs("2026-12-01") }),
      exerciseEvent({ personId: "Held1", deviceId: DEV_A, exercise: "PUSHUP", amount: 25, localDate: "2026-12-31", nowMs: berlinMs("2026-12-31", 8) }),
    ];
    for (let i = 0; i < SILVESTER_DAILY_ROCKET_LIMIT + 2; i += 1) {
      events.push(
        missionEvent({
          personId: "Held1",
          deviceId: i % 2 === 0 ? DEV_A : DEV_B,
          nowMs: berlinMs("2026-12-31", 10 + i),
          stage: 1,
          won: true,
          durationS: 16,
          goldDelta: 20,
          keyUsed: false,
          missionId: SILVESTER_ROCKET_MISSION_ID,
          loot: [],
        }),
      );
    }
    expect(acceptedSilvesterRuns(events, "Held1")).toHaveLength(SILVESTER_DAILY_ROCKET_LIMIT);
    expect(goldOf(events, "Held1")).toBe(60); // 4. & 5. Lauf zählen nicht!

    const prog = silvesterProgress(events, "Held1", "2026-12-31");
    expect(prog.runsToday).toBe(3);
    expect(prog.runsLeft).toBe(0);
    expect(prog.sparks).toBe(1 * SILVESTER_SPORT_SPARKS + 3 * SILVESTER_ROCKET_RUN_SPARKS);
    expect(prog.contributors[0]?.personId).toBe("Held1");

    // Ziel-Erreichen + Claim
    const readyEvents: GameEvent[] = [
      ...events,
      exerciseEvent({ personId: "Held1", deviceId: DEV_A, exercise: "SQUAT", amount: 25, localDate: "2026-12-31", nowMs: berlinMs("2026-12-31", 16) }),
      exerciseEvent({ personId: "Held1", deviceId: DEV_A, exercise: "SITUP", amount: 25, localDate: "2026-12-31", nowMs: berlinMs("2026-12-31", 17) }),
      exerciseEvent({ personId: "Held1", deviceId: DEV_A, exercise: "PLANK", amount: 60, localDate: "2026-12-31", nowMs: berlinMs("2026-12-31", 18) }),
      exerciseEvent({ personId: "Held1", deviceId: DEV_A, exercise: "JOG", amount: 10, localDate: "2026-12-31", nowMs: berlinMs("2026-12-31", 19) }),
    ];
    const ready = silvesterProgress(readyEvents, "Held1", "2026-12-31");
    expect(ready.stage).toBe(3);
    expect(ready.canClaimFireworks).toBe(true);

    const claimed = [
      ...readyEvents,
      goalClaimedEvent({
        personId: "Held1",
        deviceId: DEV_A,
        goalId: SILVESTER_FIREWORKS_GOAL_ID,
        periodKey: silvesterPeriodKeyFor("2026-12-31"),
        goldDelta: ready.fireworksGoldReward,
        keyDelta: 1,
        nowMs: berlinMs("2026-12-31", 20),
      }),
    ];
    expect(silvesterProgress(claimed, "Held1", "2027-01-01").canClaimFireworks).toBe(false);
    expect(SILVESTER_ORACLE_GOAL_ID.startsWith("event-")).toBe(true);
  });

  it("berechnet den Jahresrückblick am 31.12. und 01.01. konsistent für das abgeschlossene Kalenderjahr", () => {
    const events: GameEvent[] = [
      memberAddedEvent({ personId: "Held1", deviceId: DEV_A, memberId: "Held1", name: "Held1", role: "admin", nowMs: berlinMs("2026-01-02") }),
      memberAddedEvent({ personId: "Held1", deviceId: DEV_A, memberId: "Held2", name: "Held2", role: "member", nowMs: berlinMs("2026-01-02") + 1 }),
      exerciseEvent({ personId: "Held1", deviceId: DEV_A, exercise: "PUSHUP", amount: 30, localDate: "2026-05-10", nowMs: berlinMs("2026-05-10") }),
      exerciseEvent({ personId: "Held1", deviceId: DEV_A, exercise: "PUSHUP", amount: 25, localDate: "2026-06-15", nowMs: berlinMs("2026-06-15") }),
      exerciseEvent({ personId: "Held1", deviceId: DEV_A, exercise: "JOG", amount: 20, localDate: "2026-07-01", nowMs: berlinMs("2026-07-01") }),
      exerciseEvent({ personId: "Held2", deviceId: DEV_A, exercise: "SQUAT", amount: 40, localDate: "2026-06-15", nowMs: berlinMs("2026-06-15") + 10 }),
      // Neujahr 2027 darf beim Rückblick 2026 NICHT mitzählen
      exerciseEvent({ personId: "Held1", deviceId: DEV_A, exercise: "SITUP", amount: 50, localDate: "2027-01-01", nowMs: berlinMs("2027-01-01") }),
      missionEvent({ personId: "Held1", deviceId: DEV_A, nowMs: berlinMs("2026-08-01"), stage: 20, won: true, durationS: 20, goldDelta: 50, keyUsed: true, loot: [] }),
      bossAttackedEvent({ personId: "Held2", deviceId: DEV_A, bossId: "borkengolem", weekKey: "2026-W30", damage: 500, durationS: 30, goldDelta: 40, nowMs: berlinMs("2026-07-22") }),
    ];

    const dec31 = projectYearReview(events, "Held1", 2026, "2026-12-31");
    const jan1 = projectYearReview(events, "Held1", 2026, "2027-01-01");
    expect(dec31.personal.totalsByExercise).toEqual(jan1.personal.totalsByExercise);
    expect(jan1.personal.totalsByExercise.PUSHUP).toBe(55);
    expect(jan1.personal.totalsByExercise.JOG).toBe(20);
    expect(jan1.personal.totalsByExercise.SITUP).toBe(0);
    expect(jan1.personal.favoriteExercise).toBe("PUSHUP");
    expect(jan1.personal.activeDays).toBe(3);
    expect(jan1.personal.missionsWon).toBe(1);
    expect(jan1.personal.bossesDefeated).toBe(1);
    expect(jan1.family.totalSets).toBe(4);
    expect(jan1.family.activeDays).toBe(3); // 05-10, 06-15 (beide an selben Tag!), 07-01 -> 3 Tage
    expect(jan1.family.familyBossRounds).toBe(1);
  });

  it("verdrahtet alle 6 Glücksbringer sauber in Kampf, Lauftempo ohne Begleiter, Gold, MF und Gear-Vergleich", () => {
    expect(CHARMS).toHaveLength(6);
    for (const charm of CHARMS) {
      expect(charmSvg(charm.id)).toContain("<svg");
      expect(charmSilhouetteSvg(charm.id)).toContain("<svg");
    }

    const heroEvents: GameEvent[] = [
      exerciseEvent({ personId: "Held1", deviceId: DEV_A, exercise: "PUSHUP", amount: 50, localDate: "2027-01-01", nowMs: berlinMs("2027-01-01", 8) }),
      charmAwardedEvent({ personId: "Held1", deviceId: DEV_A, charmId: "rakete", source: "silvester-2026", year: 2027, nowMs: berlinMs("2027-01-01", 9) }),
      charmEquippedEvent({ personId: "Held1", deviceId: DEV_A, charmId: "rakete", nowMs: berlinMs("2027-01-01", 10) }),
    ];

    const charm = activeCharmCombat(heroEvents, "Held1");
    expect(charm?.charm.id).toBe("rakete");
    expect(charm?.runSpeedPct).toBe(10);
    expect(charm?.critSparks).toBe(true);

    // Auch ohne Begleiter wirkt Lauftempo in startFight & wallLoadout
    const view = projectPerson("Held1", heroEvents, "2027-01-01");
    const baseHero = heroStats(view);
    const comp = activeCompanionCombat(heroEvents, "Held1", "2027-01-01", view.level);
    expect(comp).toBeNull();
    const merged = combineCompanionAndCharmAura(comp?.aura, charm?.aura);
    const boostedWithCharm = boostHero(baseHero, mergeCompanionAura({ dmg: 0, life: 0 }, merged, false));
    expect(boostedWithCharm.rate).toBeGreaterThan(baseHero.rate);

    const fightWithCharm = startFight(boostedWithCharm, 1, true, { extraRunSpeedPct: charm?.runSpeedPct ?? 0 });
    expect(fightWithCharm.companionRunMult).toBeCloseTo(1.1, 6);

    // Ohne angelegtes Charm darf startFight kein companionRunMult setzen (fight-golden Invariante)
    const unequipped = [...heroEvents, charmEquippedEvent({ personId: "Held1", deviceId: DEV_A, charmId: null, nowMs: berlinMs("2027-01-01", 11) })];
    expect(activeCharmCombat(unequipped, "Held1")).toBeNull();
    const baseFightA = startFight(baseHero, 5, true);
    const baseFightB = startFight(baseHero, 5, true, { extraRunSpeedPct: 0 });
    expect(baseFightA.companionRunMult).toBeUndefined();
    expect(baseFightB.companionRunMult).toBeUndefined();

    // Determinismus-Check
    const rngA = mulberry32(99);
    const rngB = mulberry32(99);
    for (let t = 0; t < 40; t += 1) {
      advanceSkills(baseFightA, [null, null, null, null], [false, false, false, false], false, rngA, null);
      advanceSkills(baseFightB, [null, null, null, null], [false, false, false, false], false, rngB, null);
    }
    expect(baseFightA.hp).toBe(baseFightB.hp);
    expect(baseFightA.foeHp).toBe(baseFightB.foeHp);

    // Goldfund & MF & Gear-Evaluation
    expect(totalGoldBonus(10 + (charmByTest("kleeblatt").aura.gold ?? 0), [null, null, null, null], {}, baseHero)).toBe(16);
    expect(totalMagicFindBonus(10 + (charmByTest("hufeisen").aura.magicFind ?? 0), [null, null, null, null], {}, baseHero)).toBe(20);
    expect(wallLoadout(boostedWithCharm, [null, null, null, null], {}, { extraRunSpeedPct: 10 })).toBeGreaterThanOrEqual(0);

    // Gear compareArrow & computeWornDeltas akzeptieren combinedAura sauber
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
    const nextSword = { itemId: "01ARZ3NDEKTSV4RRFFQ69G5FAA", slot: "waffe" as const, ilvl: 5, quality: 2 as const, bonus: { dmg: 6 } };
    expect(compareArrow(nextSword, emptyWorn, view.level, "waffe", baseHero, merged)).toBe("up");
    const deltas = computeWornDeltas({
      baseHero,
      beforeWorn: emptyWorn,
      afterWorn: { ...emptyWorn, waffe: nextSword },
      level: view.level,
      skillSlots: [null, null, null, null],
      companionAura: merged,
    });
    expect(deltas.some((d) => d.stat === "damage")).toBe(true);
  });

  it("hält CharmAwarded/CharmEquipped & CHARM_IDS über Web, Relay-Worker, Kotlin, FakeRelay & reset-state synchron", async () => {
    const evAward = charmAwardedEvent({ personId: "Held1", deviceId: DEV_A, charmId: "kleeblatt", source: "silvester-2026", year: 2027, nowMs: berlinMs("2027-01-01") });
    const evEquip = charmEquippedEvent({ personId: "Held1", deviceId: DEV_A, charmId: "kleeblatt", nowMs: berlinMs("2027-01-01") + 1 });

    expect(EVENT_TYPES.has("CharmAwarded")).toBe(true);
    expect(EVENT_TYPES.has("CharmEquipped")).toBe(true);
    expect(parseStrictEventJson(canonicalEventJson(evAward))?.payload.type).toBe("CharmAwarded");
    expect(parseStrictEventJson(canonicalEventJson(evEquip))?.payload.type).toBe("CharmEquipped");

    const wireAward = JSON.parse(canonicalEventJson(evAward)) as Record<string, unknown>;
    const futureLine = JSON.stringify({ ...wireAward, payload: { charmId: "drache2029", source: "silvester-2028", year: 2029 } });
    expect(classifyStrictEventJson(futureLine).kind).toBe("reject");
    expect(classifyDriveLine(futureLine).kind).toBe("future");

    const corruptLine = JSON.stringify({ ...wireAward, payload: { charmId: "kleeblatt", source: "silvester-2026", year: 1999 } });
    expect(classifyDriveLine(corruptLine).kind).toBe("invalid");

    const workerValidate = readFileSync(resolve(ROOT, "relay-worker/src/validate.ts"), "utf8");
    const extractSet = (src: string, re: RegExp) =>
      [...(re.exec(src)?.[1] ?? "").matchAll(/"([a-z0-9]+)"/g)].map((m) => m[1]).sort();
    const expected = [...CHARM_IDS].sort();
    expect(extractSet(workerValidate, /KNOWN_CHARM_IDS\s*=\s*new Set\(\[([^\]]+)\]\)/)).toEqual(expected);
    const ktPath = findKotlinProtocolPath(ROOT);
    if (ktPath && existsSync(ktPath)) {
      const kotlinProtocol = readFileSync(ktPath, "utf8");
      expect(extractSet(kotlinProtocol, /KNOWN_CHARM_IDS\s*=\s*setOf\(([^)]+)\)/)).toEqual(expected);
    }

    const fam = "fam-silvester-test";
    const relay = new FakeRelay("secret", sha256Hex(fam));
    relay.handle("POST", "/v1/join", fam, JSON.stringify({ deviceId: DEV_A, personId: "Held1" }));
    const okBatch = [evAward, evEquip].map((e) => JSON.parse(canonicalEventJson(e)) as JsonObject);
    const postRes = await relay.asApi(fam).postEvents(okBatch);
    expect(postRes.status).toBe(200);
    const evUnequip = charmEquippedEvent({ personId: "Held1", deviceId: DEV_A, charmId: null, nowMs: berlinMs("2027-01-01") + 2 });
    const nullRes = await relay.asApi(fam).postEvents([JSON.parse(canonicalEventJson(evUnequip)) as JsonObject]);
    expect(nullRes.status).toBe(200);
    const badRes = await relay.asApi(fam).postEvents([
      { ...okBatch[0], payload: { charmId: "unknown_slug", source: "silvester-2026", year: 2027 } },
    ]);
    expect(badRes.status).toBe(400);
  });

  it("deckt Audit-Regressionen ab: Jan-1-Void, Raketen-Loot-/Ring-Sperre, Off-Season/Defeat, Forward-V1, Drift & Legacy-Speed", () => {
    // [H-02] Storno & Korrektur vom 01.01. auf einen 31.12.-Satz wirken im Jahresrückblick
    const dec31Ex = exerciseEvent({
      personId: "Held1",
      deviceId: DEV_A,
      exercise: "PUSHUP",
      amount: 20,
      localDate: "2026-12-31",
      nowMs: berlinMs("2026-12-31", 10),
    });
    const dec31VoidTarget = exerciseEvent({
      personId: "Held1",
      deviceId: DEV_A,
      exercise: "SQUAT",
      amount: 15,
      localDate: "2026-12-31",
      nowMs: berlinMs("2026-12-31", 11),
    });
    const baseMembers = [
      memberAddedEvent({ personId: "Held1", deviceId: DEV_A, memberId: "Held1", name: "Held1", role: "admin", nowMs: berlinMs("2026-01-02") }),
    ];
    const correctedJan1 = correctEvent({
      personId: "Held1",
      deviceId: DEV_A,
      targetId: dec31Ex.id,
      exercise: "PUSHUP",
      amount: 35,
      nowMs: berlinMs("2027-01-01", 9),
    });
    const voidedJan1 = voidEvent({
      personId: "Held1",
      deviceId: DEV_A,
      targetId: dec31VoidTarget.id,
      nowMs: berlinMs("2027-01-01", 10),
    });
    const reviewAfterJan1Changes = projectYearReview(
      [...baseMembers, dec31Ex, dec31VoidTarget, correctedJan1, voidedJan1],
      "Held1",
      2026,
      "2027-01-01",
    );
    expect(reviewAfterJan1Changes.personal.totalsByExercise.PUSHUP).toBe(35);
    expect(reviewAfterJan1Changes.personal.totalsByExercise.SQUAT).toBe(0);
    expect(reviewAfterJan1Changes.personal.totalSets).toBe(1);

    // [M-01] SILVESTER_ROCKET_MISSION_ID umgeht Loot-/Seelenfinder-Sperren nicht & eventKeepsake abgelehnt
    const ringItemId = "01ARZ3NDEKTSV4RRFFQ69G5FB1";
    const injectedLootId = "01ARZ3NDEKTSV4RRFFQ69G5FB2";
    const ringMission = missionEvent({
      personId: "Held1",
      deviceId: DEV_A,
      nowMs: berlinMs("2026-12-30", 12),
      stage: 5,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: "event-winter-jagd",
      loot: [{ itemId: ringItemId, slot: "ring", ilvl: 5, quality: 5, uniqueId: SEELENFINDER_UNIQUE_ID, bonus: { magicFind: 50 } }],
    });
    const ringEq = itemEvent({
      personId: "Held1",
      deviceId: DEV_A,
      nowMs: berlinMs("2026-12-30", 13),
      itemId: ringItemId,
      slot: "ring1",
    });
    const forgedRocketWithLoot = missionEvent({
      personId: "Held1",
      deviceId: DEV_A,
      nowMs: berlinMs("2026-12-31", 12),
      stage: 5,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: SILVESTER_ROCKET_MISSION_ID,
      loot: [{ itemId: injectedLootId, slot: "ring", ilvl: 5, quality: 5, uniqueId: "nordstern", bonus: { life: 20 } }],
    });
    expect(inventory([ringMission, ringEq, forgedRocketWithLoot], "Held1").some((i) => i.itemId === injectedLootId)).toBe(false);
    expect(ringChargesFromEvents([ringMission, ringEq, forgedRocketWithLoot], "Held1")).toBe(0);
    expect(classifyStrictEventJson(canonicalEventJson(forgedRocketWithLoot)).kind).toBe("reject");

    // [M-02] Off-Season- und won:false-Läufe zählen weder Gold noch Funken noch Tageslimit
    const offSeasonRun = missionEvent({
      personId: "Held1",
      deviceId: DEV_A,
      nowMs: berlinMs("2026-06-15", 12),
      stage: 2,
      won: true,
      durationS: 16,
      goldDelta: 40,
      keyUsed: false,
      missionId: SILVESTER_ROCKET_MISSION_ID,
      loot: [],
    });
    const lostRocketRun = missionEvent({
      personId: "Held1",
      deviceId: DEV_A,
      nowMs: berlinMs("2026-12-31", 14),
      stage: 2,
      won: false,
      durationS: 16,
      goldDelta: 40,
      keyUsed: false,
      missionId: SILVESTER_ROCKET_MISSION_ID,
      loot: [],
    });
    expect(acceptedSilvesterRuns([offSeasonRun, lostRocketRun], "Held1")).toHaveLength(0);
    expect(goldOf([offSeasonRun, lostRocketRun], "Held1")).toBe(0);
    expect(silvesterProgress([...baseMembers, offSeasonRun, lostRocketRun], "Held1", "2026-12-31").rocketRuns).toBe(0);

    // [M-03] Korruptes V1-Charm-Event ist invalid, unbekannte Future-ID bleibt future
    const wireAward = JSON.parse(
      canonicalEventJson(
        charmAwardedEvent({ personId: "Held1", deviceId: DEV_A, charmId: "kleeblatt", source: "silvester-2026", year: 2027, nowMs: berlinMs("2027-01-01") }),
      ),
    ) as Record<string, unknown>;
    const badSourceLine = JSON.stringify({ ...wireAward, payload: { charmId: "kleeblatt", source: "bad_UPPER", year: 2027 } });
    expect(classifyDriveLine(badSourceLine).kind).toBe("invalid");

    const wireEquip = JSON.parse(
      canonicalEventJson(charmEquippedEvent({ personId: "Held1", deviceId: DEV_A, charmId: null, nowMs: berlinMs("2027-01-01") + 1 })),
    ) as Record<string, unknown>;
    const badNullEquipLine = JSON.stringify({ ...wireEquip, localDate: "2026-02-31" });
    expect(classifyDriveLine(badNullEquipLine).kind).toBe("invalid");

    // [N-01] Cross-Device-Uhrzeitdrift: CharmEquipped vor CharmAwarded greift nach 2-Pass
    const equipEarly = charmEquippedEvent({ personId: "Held1", deviceId: DEV_B, charmId: "krone", nowMs: berlinMs("2027-01-01", 8) });
    const awardLate = charmAwardedEvent({
      personId: "Held1",
      deviceId: DEV_A,
      charmId: "krone",
      source: "silvester-2026",
      year: 2027,
      nowMs: berlinMs("2027-01-01", 9),
    });
    const driftSettled = settleCharms([equipEarly, awardLate], "Held1");
    expect(driftSettled.activeId).toBe("krone");

    // [M-10] Legacy fightStep respektiert companionRunMult
    const hBase = heroStats({
      level: 5,
      attributes: { STR: { total: 5 }, DEX: { total: 5 }, DEF: { total: 5 }, END: { total: 5 } },
    });
    const f0 = startFight(hBase, 1, true, { extraRunSpeedPct: 0 });
    const f10 = startFight(hBase, 1, true, { extraRunSpeedPct: 10 });
    const step0 = fightStep(f0, 0.5, { skill1: false, skill2: false, auto: false }, mulberry32(1));
    const step10 = fightStep(f10, 0.5, { skill1: false, skill2: false, auto: false }, mulberry32(1));
    expect(step10.state.travel).toBeGreaterThan(step0.state.travel);
  });
});

function charmByTest(id: CharmId) {
  const found = CHARMS.find((c) => c.id === id);
  if (!found) {
    throw new Error(`Missing charm ${id}`);
  }
  return found;
}
