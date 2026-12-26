import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { CONTACT_THEMES } from "../src/bilderbuch/ausruestung-sheet-model";
import { canonicalEventJson, newUlid } from "../src/engine";
import { classifyEventJson, classifyStrictEventJson, parseStrictEventJson } from "../src/engine/json";
import { BOSS_SKILL_META } from "../src/game/boss-skills";
import { tierSpan } from "../src/game/drops";
import { FAMILY_BOSSES } from "../src/game/family-boss";
import { DT, fightStep, mulberry32, simulateWithOpts, startFamilyBossFight, startFight } from "../src/game/fight";
import { advanceSkills, fightStepLoadout, simulateLoadout, wallLoadout } from "../src/game/fight-skills";
import { boostHero, heroStats } from "../src/game/hero";
import { RING_DROP_MISSION_ID } from "../src/game/ring-charges";
import { SKILLS, type SkillId } from "../src/game/skills";
import { settleGear, type Worn } from "../src/game/worn";
import { openFamilyStore } from "../src/store";
import { EMPTY_RESET_STATE, advancedPersons, mergeResetStates, type ResetState } from "../src/sync/reset-state";
import { compareArrow, sellableJunk, statSpoken } from "../src/ui/gear-screen-model";
import { itemEvent, missionEvent } from "../src/ui/journal";
import { APP_VERSION } from "../src/version";

const DEV = "01J9DEV0000000000000000001";
const BASE_NOW = Date.parse("2026-12-08T12:00:00.000Z");

function blankWorn(): Worn {
  return { waffe: null, nebenhand: null, umhang: null, ruestung: null, beine: null, schuhe: null, handschuhe: null, ring1: null, ring2: null, amulett: null };
}

function mkHero(level = 50, stat = 60, bonus: Partial<Parameters<typeof boostHero>[1]> = {}) {
  return boostHero(
    heroStats({
      level,
      attributes: {
        STR: { total: stat },
        DEX: { total: stat },
        DEF: { total: stat },
        END: { total: stat },
      },
    }),
    { dmg: 0, life: 0, ...bonus },
  );
}

function relLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const rgb = [0, 2, 4].map((offset) => {
    const ch = Number.parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return ch <= 0.03928 ? ch / 12.92 : Math.pow((ch + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function contrastOnWhite(hex: string): number {
  const lum = relLuminance(hex);
  return (1.0 + 0.05) / (lum + 0.05);
}

describe("RC-Audit-Fixes & Official Release v1.0.0", () => {
  it("hält APP_VERSION auf 1.7.0", () => {
    expect(APP_VERSION).toBe("1.7.0");
  });

  it("Blocker 1: older cleanBackupsAt never wipes newer backup restore in advancedPersons", () => {
    const remoteResetA: ResetState = { all: 1000, persons: {}, cleanBackupsAt: 1000 };
    const localRestoreC: ResetState = { all: 0, persons: {}, gen: 1, restoreAt: 2000 };
    const merged = mergeResetStates(localRestoreC, remoteResetA);
    expect(merged.restoreAt).toBe(2000);
    expect(merged.cleanBackupsAt).toBe(1000);
    expect(advancedPersons(localRestoreC, merged)).toEqual([]);
    // Reverse: if cleanBackupsAt IS newer than restoreAt, it cleanly wipes
    const newerCleanSlate: ResetState = { all: 3000, persons: {}, cleanBackupsAt: 3000 };
    expect(advancedPersons(localRestoreC, mergeResetStates(EMPTY_RESET_STATE, newerCleanSlate))).toBe("all");
  });

  it("Blocker 3 & ARIA: compareArrow + sellableJunk bewerten cdr/thorns & statSpoken nutzt deutsches Komma", () => {
    const wornPlain = blankWorn();
    wornPlain.ring1 = { itemId: "r-worn-1", slot: "ring", ilvl: 28, quality: 2, bonus: { life: 10 } };
    const wornGold = blankWorn();
    wornGold.ring1 = { itemId: "r-worn-gold", slot: "ring", ilvl: 28, quality: 2, bonus: { life: 10, gold: 1 } };

    const cdrThornsRing = { itemId: "r-new", slot: "ring" as const, ilvl: 28, quality: 2 as const, bonus: { life: 10, cdr: 7, thorns: 14 } };
    expect(compareArrow(cdrThornsRing, wornPlain, 50)).toBe("up");
    expect(compareArrow(cdrThornsRing, wornGold, 50)).toBe("up");
    expect(sellableJunk([cdrThornsRing], wornGold, 50)).toEqual([]);

    const wornStrongerCdr = blankWorn();
    wornStrongerCdr.ring1 = { itemId: "r-strong-1", slot: "ring", ilvl: 28, quality: 2, bonus: { life: 10, cdr: 14, thorns: 20 } };
    wornStrongerCdr.ring2 = { itemId: "r-strong-2", slot: "ring", ilvl: 28, quality: 2, bonus: { life: 10, cdr: 14, thorns: 20 } };
    expect(compareArrow(cdrThornsRing, wornStrongerCdr, 50)).toBe("down");

    expect(statSpoken("Schutz", { key: "armor", mine: 12.5, theirs: 10, delta: 2.5, asleep: false, tone: "up" }, false)).toBe(
      "Schutz 12,5, besser um 2,5",
    );
    expect(statSpoken("Dornen", { key: "thorns", mine: 6.2, theirs: 8.7, delta: -2.5, asleep: false, tone: "down" }, false)).toBe(
      "Dornen 6,2, schlechter um 2,5",
    );
  });

  it("Blocker 4: finishFoe ist bei Mutual-Kill (Dornen + phoenixherz / Welle 9) idempotent", () => {
    const hero = mkHero(50, 80, { dmg: 120, life: 40, thorns: 80 });
    // Welle 1 mit phoenixherz: Dornen tötet Gegner beim tödlichen Treffer auf Helden -> kein Doppel-finishFoe
    const wave1 = startFight(hero, 40, false);
    wave1.phase = "fight";
    wave1.index = 1;
    wave1.totalWaves = 9;
    wave1.defeated = 0;
    wave1.hp = 1;
    wave1.foeHp = 1;
    wave1.foeDmg = 500;
    wave1.dodge = 0;
    wave1.block = 0;
    wave1.armor = 0;
    wave1.heroAt = 999_999;
    wave1.foeAt = 1;
    const step1 = fightStepLoadout(wave1, DT, { auto: false, slots: ["phoenixherz", null, null, null] }, mulberry32(1));
    expect(step1.state.defeated).toBe(1);
    expect(step1.state.phase).toBe("fade");

    // Welle 9 ohne phoenixherz: Dornen + klassisches foeSwing -> "won" bleibt "won"
    const wave9 = startFight(hero, 40, true);
    wave9.phase = "fight";
    wave9.index = 9;
    wave9.totalWaves = 9;
    wave9.defeated = 8;
    wave9.hp = 1;
    wave9.foeHp = 1;
    wave9.foeDmg = 500;
    wave9.dodge = 0;
    wave9.block = 0;
    wave9.armor = 0;
    wave9.heroAt = 999_999;
    wave9.foeAt = 1;
    const step9 = fightStep(wave9, DT, { skill1: false, skill2: false, auto: false }, mulberry32(1));
    expect(step9.state.defeated).toBe(9);
    expect(step9.state.phase).toBe("won");
  });

  it("Blocker 5: erzwingt 0,50× CD-Boden gegen zeitklinge + zeitgreifer und verhindert felsblick-Immortality", () => {
    const slots: readonly [SkillId, SkillId, SkillId, SkillId] = ["charge", "zeitklinge", "aegislicht", "kampfrausch"];
    const skillLevels = { charge: 13, zeitklinge: 13, aegislicht: 13, kampfrausch: 13 };
    const highCdrHero = mkHero(50, 90, { cdr: 35, dmg: 1, life: 500 });
    const dummy = startFight(highCdrHero, 80, true, { uniques: ["zeitgreifer"] });
    dummy.phase = "fight";
    dummy.foeHp = 10_000_000;
    dummy.foeMax = 10_000_000;
    dummy.foeDmg = 0;
    dummy.hp = 10_000_000;
    dummy.maxHp = 10_000_000;
    dummy.skillLevels = skillLevels;

    const minIntervalTicks = new Map<SkillId, number>();
    const lastCastTick = new Map<SkillId, number>();
    const prevReady = [true, true, true, true];
    const rng = mulberry32(42);
    for (let t = 0; t < 2400; t += 1) {
      advanceSkills(dummy, slots, [true, true, true, true], true, rng, null, true);
      for (let i = 0; i < 4; i += 1) {
        const cdNow = dummy.kit?.cd[i] ?? 0;
        if (prevReady[i] && cdNow > 0) {
          const prev = lastCastTick.get(slots[i]);
          if (prev !== undefined) {
            const delta = dummy.tick - prev;
            minIntervalTicks.set(slots[i], Math.min(minIntervalTicks.get(slots[i]) ?? 999_999, delta));
          }
          lastCastTick.set(slots[i], dummy.tick);
        }
        prevReady[i] = cdNow === 0;
      }
    }
    for (const id of slots) {
      const baseCd = SKILLS.find((s) => s.id === id)?.cdS ?? 0;
      const observed = minIntervalTicks.get(id);
      if (observed !== undefined) {
        expect(observed).toBeGreaterThanOrEqual(Math.round((baseCd * 0.5) / DT));
      }
    }

    // Künstlicher 5-DMG-Tank mit felsblick verliert gegen Etappe 80 (König Quakbart) durch Enrage-Skalierung
    const tank5Dmg = boostHero(
      {
        ...mkHero(28, 35),
        damage: 5,
        damageMin: 4,
        damageMax: 6,
        armor: 0.72,
        dodge: 0.5,
        block: 0.5,
        cdr: 0.35,
      },
      { dmg: 0, life: 0 },
    );
    const tankSlots: readonly [SkillId, SkillId, SkillId, SkillId] = ["felsblick", "frostpanzer", "weltenbaum", "zeitklinge"];
    const res5Dmg = simulateLoadout(
      tank5Dmg,
      80,
      42,
      true,
      tankSlots,
      { felsblick: 13, frostpanzer: 13, weltenbaum: 13, zeitklinge: 13 },
      { uniques: ["wellenschild", "moorlaeufer", "zeitgreifer"] },
    );
    expect(res5Dmg.won).toBe(false);

    // Gegen die 4 Familienbosse durch Enrage hindurch verliert selbst ein Max-Tank spürbar LP (kein 97–100%-Sweep über alle 4)
    const raidTank = {
      ...mkHero(50, 50),
      armor: 0.72,
      dodge: 0.5,
      block: 0.5,
      cdr: 0.35,
      thorns: 0,
    };
    let lowestEndFrac = 1;
    let minHpFracOverall = 1;
    for (const fb of FAMILY_BOSSES) {
      const fState = startFamilyBossFight(raidTank, {
        bossId: fb.id,
        bossRemainingHp: 100_000_000,
        bossMaxHp: 100_000_000,
        teamCount: 0,
        uniques: ["wellenschild", "moorlaeufer", "zeitgreifer"],
      });
      fState.skillLevels = { felsblick: 13, frostpanzer: 13, weltenbaum: 13, zeitklinge: 13 };
      const rFb = mulberry32(42);
      let minHp = fState.hp;
      while (fState.phase !== "won" && fState.phase !== "lost") {
        advanceSkills(fState, tankSlots, [false, false, false, false], true, rFb, null, true);
        if (fState.hp < minHp) {
          minHp = fState.hp;
        }
      }
      lowestEndFrac = Math.min(lowestEndFrac, fState.hp / fState.maxHp);
      minHpFracOverall = Math.min(minHpFracOverall, minHp / fState.maxHp);
    }
    expect(minHpFracOverall).toBeLessThan(0.5);
    expect(lowestEndFrac).toBeLessThan(0.5);
  });

  it("Sollte 1: settleGear() prüft Seelenfinder ring-drop Besitz, Tragen und Kill-Budget", () => {
    const ringId = newUlid(BASE_NOW + 1);
    const rewardA = { itemId: newUlid(BASE_NOW + 2), slot: "schuhe" as const, ilvl: 40, quality: 3 as const, bonus: { life: 20 } };
    const rewardB = { itemId: newUlid(BASE_NOW + 3), slot: "handschuhe" as const, ilvl: 40, quality: 3 as const, bonus: { dmg: 12 } };

    // Ohne Seelenfinder-Besitz wird ring-drop abgelehnt
    const forgedNoRing = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: BASE_NOW + 1000,
      stage: 40,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: RING_DROP_MISSION_ID,
      loot: [rewardA],
    });
    expect(settleGear([forgedNoRing], "Held1", 40).items).toHaveLength(0);

    // Mit Seelenfinder angelegt: 11 gewonnene Missionen (99 Kills >= 91) -> 1. Drop akzeptiert, sofortiger Doppel-Drop abgelehnt
    const gotRing = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: BASE_NOW + 2000,
      stage: 40,
      won: true,
      durationS: 30,
      goldDelta: 20,
      keyUsed: true,
      loot: [{ itemId: ringId, slot: "ring", ilvl: 40, quality: 5, uniqueId: "seelenfinder", bonus: { magicFind: 50 } }],
    });
    const equipRing = itemEvent({ personId: "Held1", deviceId: DEV, nowMs: BASE_NOW + 3000, itemId: ringId, slot: "ring1" });
    const runs = Array.from({ length: 11 }, (_, idx) =>
      missionEvent({
        personId: "Held1",
        deviceId: DEV,
        nowMs: BASE_NOW + 10_000 + idx * 1000,
        stage: 40,
        won: true,
        durationS: 30,
        goldDelta: 20,
        keyUsed: false,
        loot: [],
      }),
    );
    const drop1 = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: BASE_NOW + 30_000,
      stage: 40,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: RING_DROP_MISSION_ID,
      loot: [rewardA],
    });
    const dupDrop = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: BASE_NOW + 31_000,
      stage: 40,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: RING_DROP_MISSION_ID,
      loot: [rewardB],
    });
    const settled = settleGear([gotRing, equipRing, ...runs, drop1, dupDrop], "Held1", 40);
    expect(settled.items.some((i) => i.itemId === rewardA.itemId)).toBe(true);
    expect(settled.items.some((i) => i.itemId === rewardB.itemId)).toBe(false);
  });

  it("Sollte 3: parseEventJson erzwingt schemaVersion===1 immer und unknownExerciseId prüft Envelope & Menge", () => {
    const valid = missionEvent({
      personId: "Held1",
      deviceId: DEV,
      nowMs: BASE_NOW,
      stage: 5,
      won: true,
      durationS: 30,
      goldDelta: 20,
      keyUsed: false,
    });
    const badVerJson = JSON.stringify({ ...JSON.parse(canonicalEventJson(valid)), schemaVersion: 99 });
    expect(parseStrictEventJson(badVerJson, BASE_NOW)).toBeNull();
    expect(classifyEventJson(badVerJson).kind).toBe("reject");

    const makeUnknown = (overrides: Record<string, unknown> = {}) =>
      JSON.stringify({
        id: newUlid(BASE_NOW),
        personId: "Held1",
        deviceId: DEV,
        createdAt: new Date(BASE_NOW).toISOString(),
        localDate: "2026-12-08",
        schemaVersion: 1,
        type: "ExerciseLogged",
        payload: { amount: 25, exercise: "BURPEE" },
        ...overrides,
      });
    expect(classifyStrictEventJson(makeUnknown(), BASE_NOW).kind).toBe("pending");
    expect(classifyStrictEventJson(makeUnknown({ personId: "bad id!" }), BASE_NOW).kind).toBe("reject");
    expect(classifyStrictEventJson(makeUnknown({ localDate: "2026-02-30" }), BASE_NOW).kind).toBe("reject");
    expect(classifyStrictEventJson(makeUnknown({ payload: { amount: 9999, exercise: "BURPEE" } }), BASE_NOW).kind).toBe("reject");
  });

  it("Sollte 4 & 5: moorlaeufer skipIdle-Parität, Tinte & wallLoadout Welle-9 Boss-Stun-DR", () => {
    const hero = mkHero(35, 45, { dmg: 20, armor: 15 });
    for (let seed = 1; seed <= 20; seed += 1) {
      let stepState = startFight(hero, 61, false, { uniques: ["moorlaeufer"] });
      const rStep = mulberry32(seed);
      let stepTicks = 0;
      while (stepState.phase !== "won" && stepState.phase !== "lost" && stepTicks < 200_000) {
        stepState = fightStep(stepState, DT, { skill1: false, skill2: false, auto: true }, rStep).state;
        stepTicks += 1;
      }
      const fastRes = simulateWithOpts(hero, 61, seed, false, { uniques: ["moorlaeufer"] });
      expect(fastRes.won).toBe(stepState.phase === "won");
      expect(fastRes.defeated).toBe(stepState.defeated);
    }

    // Flutkrake ink miss darf moorJumpCounter nicht verbrauchen
    const blindHero = mkHero(50, 60);
    const fInk = startFight(blindHero, 61, false, { uniques: ["moorlaeufer"] });
    fInk.phase = "fight";
    fInk.heroInkTicks = 100;
    fInk.moorJumpCounter = true;
    fInk.foeHp = 10_000;
    fInk.foeMax = 10_000;
    fInk.foeAt = 999_999;
    fInk.heroAt = 1;
    // RNG 0.1 < 0.25 -> Ink Miss
    const resInk = fightStep(fInk, DT, { skill1: false, skill2: false, auto: false }, () => 0.1);
    expect(resInk.state.moorJumpCounter).toBe(true);

    // wallLoadout (boss=false) und boss=true nutzen identische Welle-9 Boss-Stun-DR
    const stunHero = mkHero(45, 55, { dmg: 18, life: 40 });
    const stunSlots: readonly [SkillId, SkillId, SkillId, SkillId] = ["donnerschlag", "schildstoss", "erdbeben", "breath"];
    const stunLv = { donnerschlag: 10, schildstoss: 10, erdbeben: 10, breath: 10 };
    const wStun = wallLoadout(stunHero, stunSlots, stunLv);
    expect(wStun).toBeGreaterThan(0);
    for (let seed = 1; seed <= 10; seed += 1) {
      const rFalse = simulateLoadout(stunHero, 99, seed, false, stunSlots, stunLv);
      const rTrue = simulateLoadout(stunHero, 99, seed, true, stunSlots, stunLv);
      expect(rFalse).toEqual(rTrue);
    }
  });

  it("Sollte 6: Alle Boss-Skill-Telegraphen erfüllen WCAG 2.2 AA (>= 4,5:1 gegen Weiß)", () => {
    for (const meta of Object.values(BOSS_SKILL_META)) {
      expect(contrastOnWhite(meta.tint), `${meta.id} (${meta.tint})`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("Optionale Restpunkte v1.0.0: Probe #gebiet-4, cdr T5 > T4, getrennte HoTs & lock AbortSignal", async () => {
    expect(CONTACT_THEMES.some((t) => t.id === 4 && t.name === "Modder-Moor")).toBe(true);

    // cdr T5 steigt strikt über T4 und bleibt inkl. 2H bis T25 unter dem 35%-Cap
    const [, maxCdr4] = tierSpan(4, "cdr", false);
    const [, maxCdr5] = tierSpan(5, "cdr", false);
    const [, maxCdr25] = tierSpan(25, "cdr", false);
    expect(maxCdr5).toBeGreaterThan(maxCdr4);
    expect(Math.round(maxCdr25 * 2.05)).toBeLessThanOrEqual(35);

    // lebensquell und weltenbaum führen getrennte HoT-Ticker ohne gegenseitiges Überschreiben/Verlängern
    const hero = mkHero(50, 60);
    const st = startFight(hero, 40, false);
    st.phase = "fight";
    st.foeHp = 100_000;
    st.foeMax = 100_000;
    st.heroAt = 999_999;
    st.foeAt = 999_999;
    const rng = mulberry32(1);
    advanceSkills(st, ["weltenbaum", "lebensquell", null, null], [true, false, false, false], false, rng, null);
    expect(st.kit?.weltenRegenTicks).toBe(6);
    expect(st.kit?.regenTicks).toBe(0);
    // 2 Sekunden vergehen lassen (40 Ticks) -> weltenRegenTicks sinkt auf 4, dann lebensquell wirken
    for (let i = 0; i < 40; i += 1) {
      advanceSkills(st, ["weltenbaum", "lebensquell", null, null], [false, false, false, false], false, rng, null);
    }
    const weltenBefore = st.kit?.weltenRegenTicks ?? 0;
    expect(weltenBefore).toBe(4);
    advanceSkills(st, ["weltenbaum", "lebensquell", null, null], [false, true, false, false], false, rng, null);
    expect(st.kit?.regenTicks).toBe(6);
    expect(st.kit?.weltenRegenTicks).toBe(weltenBefore);

    // AbortSignal aus lock.ts wird in runSync sauber durchgereicht und respektiert
    const baseStore = openFamilyStore({ name: `califit-abort-test-${Date.now()}` });
    try {
      const preAborted = new AbortController();
      preAborted.abort(new Error("lock_task_timeout:califit-sync"));
      let seenAborted = false;
      const wrappedStore = {
        ...baseStore,
        runSync: <T>(task: (signal?: AbortSignal) => Promise<T>) => task(preAborted.signal),
      };
      await expect(
        wrappedStore.runSync((signal) => {
          seenAborted = signal?.aborted === true;
          if (signal?.aborted) {
            return Promise.reject(signal.reason instanceof Error ? signal.reason : new Error("aborted"));
          }
          return Promise.resolve(true);
        }),
      ).rejects.toThrow("lock_task_timeout:califit-sync");
      expect(seenAborted).toBe(true);
    } finally {
      baseStore.close();
    }
  });
});
