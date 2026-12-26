import { describe, expect, it } from "vitest";
import { newUlid } from "../src/engine";
import { isWinterMonth } from "../src/game/events";
import {
  DONNERKEIL_BOSS_STUN_CHANCE,
  DONNERKEIL_STUN_CHANCE,
  DONNERKEIL_STUN_TICKS,
  DT,
  NORDSTERN_OFFSEASON_SHIELD_FRAC,
  NORDSTERN_SHIELD_FRAC,
  SEELENFINDER_MAX,
  STURMHERZ_HP_FRAC,
  WELLEN_PUDDLE_TICKS,
  ZEITGREIFER_CD_TICKS,
  ZEITGREIFER_FREEZE_TICKS,
  absorbFrostShield,
  armClash,
  castZeitgreifer,
  fightStep,
  finishFoe,
  mulberry32,
  nordsternShieldAmount,
  spawnNext,
  startFamilyBossFight,
  startFight,
  type FightState,
  type FloatText,
} from "../src/game/fight";
import { fightStepLoadout } from "../src/game/fight-skills";
import { rollDrop, rollRingBonusItem } from "../src/game/drops";
import { RING_DROP_MISSION_ID, effectiveRingCharges, ringChargesFromEvents } from "../src/game/ring-charges";
import { goldScale, type HeroStats } from "../src/game/hero";
import { MAX_IDLE_GOLD_BONUS, idleGoldAmount, idleGoldCap, idleOffer, isRaeuberwaldStage } from "../src/game/idle";
import { activeUniqueIds } from "../src/game/worn";
import { itemEvent, missionEvent } from "../src/ui/journal";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const NOW = Date.parse("2026-12-07T10:00:00Z");

const HERO: HeroStats = {
  level: 20,
  str: 12,
  dex: 8,
  def: 8,
  end: 12,
  damage: 45,
  life: 600,
  dodge: 0,
  block: 0,
  armor: 0,
  rate: 1.5,
  critChance: 0.1,
  critMult: 1.7,
};

function advanceToWave(state: FightState, wave: number): FightState {
  const copy: FightState = { ...state };
  while (copy.index < wave) {
    spawnNext(copy);
  }
  return copy;
}

describe("Legendäre Unique-Eigenschaften", () => {
  it("erkennt aktive angelegte Unique-IDs stufenunabhängig", () => {
    const laubId = newUlid(NOW + 1);
    const nordId = newUlid(NOW + 2);
    const ev1 = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW,
      stage: 20,
      won: true,
      durationS: 30,
      goldDelta: 20,
      keyUsed: true,
      loot: [{ itemId: laubId, slot: "umhang", ilvl: 10, quality: 5, uniqueId: "laubwacht", bonus: { life: 8, dmg: 4 } }],
    });
    const ev2 = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 1, itemId: laubId, slot: "umhang" });
    expect(activeUniqueIds({ events: [ev1, ev2], personId: "Held1", level: 20 })).toEqual(["laubwacht"]);

    const ev3 = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 2,
      stage: 1,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: "event-winter-gabe",
      loot: [{ itemId: nordId, slot: "umhang", ilvl: 20, quality: 5, uniqueId: "nordstern", bonus: { life: 9, dmg: 6, magicFind: 6 } }],
    });
    const ev4 = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 3, itemId: nordId, slot: "umhang" });
    expect(activeUniqueIds({ events: [ev1, ev2, ev3, ev4], personId: "Held1", level: 20 })).toEqual(["nordstern"]);
  });

  it("Laubwacht verdoppelt Idle-Gold im Räuberwald (+100 %), aber nicht in späteren Gebieten", () => {
    expect(isRaeuberwaldStage(1)).toBe(true);
    expect(isRaeuberwaldStage(20)).toBe(true);
    expect(isRaeuberwaldStage(21)).toBe(false);

    const baseR1 = idleGoldAmount(1, 10, 0);
    const doubledR1 = idleGoldAmount(1, 10, 0, ["laubwacht"]);
    expect(doubledR1).toBe(baseR1 * 2);

    const baseR20 = idleGoldAmount(20, 24, 50);
    const doubledR20 = idleGoldAmount(20, 24, 50, ["laubwacht"]);
    expect(doubledR20).toBe(Math.floor(24 * goldScale(20) * 3 * 1.5 * 2 + 1e-9));
    expect(doubledR20).toBeGreaterThanOrEqual(baseR20 * 2 - 1);
    expect(idleGoldAmount(20, 168, MAX_IDLE_GOLD_BONUS, ["laubwacht"])).toBeLessThan(idleGoldCap(168));

    // In Gebiet 2 (Etappe 21+) bleibt Laubwacht neutral
    expect(idleGoldAmount(21, 10, 20, ["laubwacht"])).toBe(idleGoldAmount(21, 10, 20));
    expect(idleGoldAmount(40, 10, 0, ["laubwacht"])).toBe(idleGoldAmount(40, 10, 0));

    // Integration über idleOffer
    const win20 = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW,
      stage: 20,
      won: true,
      durationS: 30,
      goldDelta: 20,
      keyUsed: true,
      loot: [],
    });
    const offerBase = idleOffer([win20], "Held1", 20, NOW + 10 * 3_600_000, 0);
    const offerLaub = idleOffer([win20], "Held1", 20, NOW + 10 * 3_600_000, 0, ["laubwacht"]);
    expect(offerBase.stage).toBe(20);
    expect(offerLaub.gold).toBe(offerBase.gold * 2);
  });

  it("Wellenpanzer erzeugt bei 10 % der Gegnertreffer eine 5s-Pfütze mit -50 % Gegner-Trefferchance", () => {
    const tankHero: HeroStats = { ...HERO, damage: 0.1, life: 50_000 };
    let state = startFight(tankHero, 5, false, { uniques: ["wellenschild"] });
    armClash(state);
    state.heroAt = 999_999;

    const rng = mulberry32(123456);
    let puddleProcs = 0;
    let slips = 0;
    let prevSeq = state.puddleSeq ?? 0;

    for (let i = 0; i < 4000; i += 1) {
      const step = fightStep(state, DT, { skill1: false, skill2: false, auto: false }, rng);
      state = step.state;
      if ((state.puddleSeq ?? 0) > prevSeq) {
        puddleProcs += 1;
        expect(state.puddleTicks).toBeGreaterThanOrEqual(WELLEN_PUDDLE_TICKS - 1);
        prevSeq = state.puddleSeq ?? 0;
      }
      for (const f of step.floats) {
        if (f.kind === "slip") {
          slips += 1;
        }
      }
    }
    expect(puddleProcs).toBeGreaterThanOrEqual(4);
    expect(slips).toBeGreaterThanOrEqual(8);

    // Exakte Dauer 5 s (100 Ticks) + Reset bei Wellenwechsel
    const timed = startFight(tankHero, 5, false, { uniques: ["wellenschild"] });
    armClash(timed);
    timed.heroAt = 999_999;
    timed.foeAt = 999_999;
    timed.puddleTicks = WELLEN_PUDDLE_TICKS;
    const after99 = fightStep(timed, 99 * DT, { skill1: false, skill2: false, auto: false }, mulberry32(1)).state;
    expect(after99.puddleTicks).toBe(1);
    const after100 = fightStep(after99, DT, { skill1: false, skill2: false, auto: false }, mulberry32(1)).state;
    expect(after100.puddleTicks).toBe(0);

    // Loadout-Pfad löst Pfütze ebenfalls aus
    let loadoutState = startFight(tankHero, 5, false, { uniques: ["wellenschild"] });
    armClash(loadoutState);
    loadoutState.heroAt = 999_999;
    const rngL = mulberry32(999);
    let loadoutPuddle = false;
    let loadoutSlip = false;
    for (let i = 0; i < 3000; i += 1) {
      const step = fightStepLoadout(loadoutState, DT, { auto: false, slots: ["charge", "breath", null, null] }, rngL);
      loadoutState = step.state;
      if ((loadoutState.puddleSeq ?? 0) > 0) {
        loadoutPuddle = true;
      }
      if (step.floats.some((f) => f.kind === "slip")) {
        loadoutSlip = true;
      }
      if (loadoutPuddle && loadoutSlip) {
        break;
      }
    }
    expect(loadoutPuddle).toBe(true);
    expect(loadoutSlip).toBe(true);
  });

  it("Sturmherz ruft mit 5 % Chance einen Himmelsblitz für 10 % max. Gegner-LP", () => {
    const pokeHero: HeroStats = { ...HERO, damage: 1, rate: 2, critChance: 0, life: 50_000 };
    let state = startFight(pokeHero, 10, false, { uniques: ["sturmherz"] });
    armClash(state);
    state.foeAt = 999_999;
    state.foeHp = 100_000;
    state.foeMax = 100_000;
    const expectedLightningDmg = Math.max(1, Math.round(state.foeMax * STURMHERZ_HP_FRAC));
    expect(expectedLightningDmg).toBe(10_000);

    const rng = mulberry32(2026);
    const lightningFloats: FloatText[] = [];
    let attacks = 0;
    while (attacks < 600 && state.phase === "fight") {
      const before = state.heroAt;
      const step = fightStep(state, DT, { skill1: false, skill2: false, auto: false }, rng);
      state = step.state;
      if (state.heroAt > before) {
        attacks += 1;
      }
      for (const f of step.floats) {
        if (f.kind === "lightning") {
          lightningFloats.push(f);
        }
      }
      if (state.foeHp < 20_000) {
        state.foeHp = 100_000;
      }
    }
    expect(lightningFloats.length).toBeGreaterThanOrEqual(15);
    expect(lightningFloats.length).toBeLessThanOrEqual(50);
    for (const f of lightningFloats) {
      expect(f.amount).toBe(10_000);
    }

    // Loadout-Pfad
    let loadoutState = startFight(pokeHero, 10, false, { uniques: ["sturmherz"] });
    armClash(loadoutState);
    loadoutState.foeAt = 999_999;
    loadoutState.foeHp = 100_000;
    loadoutState.foeMax = 100_000;
    const rngL = mulberry32(777);
    let sawLightning = false;
    for (let i = 0; i < 2000; i += 1) {
      const step = fightStepLoadout(loadoutState, DT, { auto: false, slots: ["charge", "breath", null, null] }, rngL);
      loadoutState = step.state;
      if (step.floats.some((f) => f.kind === "lightning" && f.amount === 10_000)) {
        sawLightning = true;
        break;
      }
    }
    expect(sawLightning).toBe(true);
  });

  it("Nordstern-Umhang startet sofort ab Welle 1, trägt ohne Zwischenwellen-Refill bis zum Boss und lädt dort wieder voll auf", () => {
    expect(isWinterMonth("2026-12-07")).toBe(true);
    expect(isWinterMonth("2027-01-15")).toBe(true);
    expect(isWinterMonth("2027-02-28")).toBe(true);
    expect(isWinterMonth("2026-03-01")).toBe(false);
    expect(isWinterMonth("2026-07-15")).toBe(false);
    expect(isWinterMonth("2026-11-30")).toBe(false);

    const expectedShield = Math.round(HERO.life * NORDSTERN_SHIELD_FRAC);
    const expectedOffseasonShield = Math.round(HERO.life * NORDSTERN_OFFSEASON_SHIELD_FRAC);
    expect(expectedShield).toBe(108);
    expect(expectedOffseasonShield).toBe(60);

    // 1) Normale Etappe 1 (Winter): Welle 1 startet sofort mit 108 Schild
    const stage1 = startFight(HERO, 1, true, { uniques: ["nordstern"], winterSeason: true });
    expect(stage1.frostShield).toBe(expectedShield);
    expect(stage1.frostShieldMax).toBe(expectedShield);

    // 2) Absorption auf Welle 1: 60 Schaden -> 0 HP-Verlust, 48 Schild übrig; Zwischenwellen 2–8 behalten Restschild (kein Refill!)
    const floats: FloatText[] = [];
    const hpRem1 = absorbFrostShield(stage1, 60, floats);
    expect(hpRem1).toBe(0);
    expect(stage1.frostShield).toBe(48);
    expect(stage1.frostBreakSeq).toBe(0);
    const wave2 = advanceToWave(stage1, 2);
    expect(wave2.frostShield).toBe(48);
    expect(wave2.frostShieldMax).toBe(expectedShield);
    const wave7 = advanceToWave(wave2, 7);
    expect(wave7.frostShield).toBe(48);

    // 3) Schild bricht auf Welle 7: 65 Schaden -> 17 HP-Schaden, bleibt auf Welle 8 bei 0
    const hpRem2 = absorbFrostShield(wave7, 65, floats);
    expect(hpRem2).toBe(17);
    expect(wave7.frostShield).toBe(0);
    expect(wave7.frostBreakSeq).toBe(1);
    expect(floats).toEqual([
      { kind: "frostAbsorb", amount: 60 },
      { kind: "frostAbsorb", amount: 48 },
    ]);
    const wave8 = advanceToWave(wave7, 8);
    expect(wave8.frostShield).toBe(0);

    // 4) Welle 9 (Miniboss/Boss) lädt das Schild wieder voll auf
    const wave9Miniboss = advanceToWave(wave8, 9);
    expect(wave9Miniboss.frostShield).toBe(expectedShield);
    expect(wave9Miniboss.frostShieldMax).toBe(expectedShield);

    // 5) Gebietsboss Etappe 20 Welle 9
    const stage20Boss = advanceToWave(startFight(HERO, 20, true, { uniques: ["nordstern"], winterSeason: true }), 9);
    expect(stage20Boss.frostShield).toBe(expectedShield);

    // 6) Winter-Event (5 Wellen): startet mit 108, trägt Restschild über Wellen 2–4, lädt auf Welle 5 (Frostbart) voll auf
    const winterRun = startFight(HERO, 10, true, { waves: 5, eventId: "event-winter-jagd", uniques: ["nordstern"], winterSeason: true });
    expect(winterRun.frostShield).toBe(expectedShield);
    absorbFrostShield(winterRun, 50, null);
    expect(winterRun.frostShield).toBe(58);
    const winterWave4 = advanceToWave(winterRun, 4);
    expect(winterWave4.frostShield).toBe(58);
    const frostbart = advanceToWave(winterWave4, 5);
    expect(frostbart.frostShield).toBe(expectedShield);
    expect(frostbart.frostShieldMax).toBe(expectedShield);

    // 7) Außerhalb der Wintermonate (März–Nov): 10 % Schild ab Welle 1 und im Bosskampf
    const summerWave1 = startFight(HERO, 20, true, { uniques: ["nordstern"], winterSeason: false });
    expect(summerWave1.frostShield).toBe(expectedOffseasonShield);
    expect(summerWave1.frostShieldMax).toBe(expectedOffseasonShield);
    absorbFrostShield(summerWave1, expectedOffseasonShield, null);
    expect(summerWave1.frostShield).toBe(0);
    const summerBoss = advanceToWave(summerWave1, 9);
    expect(summerBoss.frostShield).toBe(expectedOffseasonShield);
    expect(summerBoss.frostShieldMax).toBe(expectedOffseasonShield);

    // 8) Familienboss + Zweiter Atem: unbeschädigtes Start-Schild skaliert im 1. Tick mit erhöhtem maxHp
    const fbNoPassive = startFamilyBossFight(HERO, {
      bossId: "magmakoloss",
      bossRemainingHp: 10_000,
      bossMaxHp: 20_000,
      teamCount: 1,
      uniques: ["nordstern"],
      winterSeason: true,
    });
    const fbWithPassive = startFamilyBossFight(HERO, {
      bossId: "magmakoloss",
      bossRemainingHp: 10_000,
      bossMaxHp: 20_000,
      teamCount: 1,
      uniques: ["nordstern"],
      winterSeason: true,
      passiveSlots: ["zweiteratem"],
    });
    expect(fbNoPassive.frostShield).toBe(expectedShield);
    const stepped = fightStepLoadout(
      fbWithPassive,
      DT,
      { auto: false, slots: [null, null, null, null], pressed: [false, false, false, false] },
      mulberry32(7),
    ).state;
    expect(stepped.maxHp).toBeGreaterThan(HERO.life);
    expect(stepped.frostShield).toBe(nordsternShieldAmount(stepped.maxHp, true));
    expect(stepped.frostShieldMax).toBe(nordsternShieldAmount(stepped.maxHp, true));
    expect(stepped.frostShield).toBeGreaterThan(expectedShield);
  });

  it("Donnerkeil betäubt Gegner mit 10 % (2 % bei Bossen) für 1,5 s und verzögert foeAt", () => {
    expect(DONNERKEIL_STUN_CHANCE).toBe(0.1);
    expect(DONNERKEIL_BOSS_STUN_CHANCE).toBe(0.02);
    expect(DONNERKEIL_STUN_TICKS).toBe(30);

    const pokeHero: HeroStats = { ...HERO, damage: 1, rate: 2, critChance: 0, life: 50_000 };
    let normalState = startFight(pokeHero, 10, false, { uniques: ["donnerkeil"] });
    armClash(normalState);
    normalState.foeHp = 500_000;
    normalState.foeMax = 500_000;
    const rngN = mulberry32(1337);
    let attacks = 0;
    let normalStuns = 0;
    let firstDelayOk = false;
    for (let i = 0; i < 4_000 && attacks < 300 && normalState.phase === "fight"; i += 1) {
      const beforeSeq = normalState.stunSeq ?? 0;
      const beforeHeroAt = normalState.heroAt;
      const prevFoeAt = normalState.foeAt;
      const step = fightStep(normalState, DT, { skill1: false, skill2: false, auto: false }, rngN);
      normalState = step.state;
      if (normalState.heroAt > beforeHeroAt) {
        attacks += 1;
      }
      if ((normalState.stunSeq ?? 0) > beforeSeq) {
        normalStuns += step.floats.filter((f) => f.kind === "stun").length;
        if (!firstDelayOk) {
          expect(normalState.stunTicks).toBeGreaterThanOrEqual(DONNERKEIL_STUN_TICKS - 1);
          expect(normalState.foeAt).toBeGreaterThanOrEqual(Math.max(prevFoeAt, normalState.tick + DONNERKEIL_STUN_TICKS) - 1);
          firstDelayOk = true;
        }
      }
      if (normalState.foeHp < 50_000) normalState.foeHp = 500_000;
    }
    expect(normalStuns).toBeGreaterThanOrEqual(15);
    expect(normalStuns).toBeLessThanOrEqual(55);
    expect(firstDelayOk).toBe(true);

    // Boss-Welle (Index 9): ~2 % Chance -> über 1000 Schläge deutlich niedriger als 10 %
    let bossState = advanceToWave(startFight(pokeHero, 20, true, { uniques: ["donnerkeil"] }), 9);
    armClash(bossState);
    bossState.foeHp = 2_000_000;
    bossState.foeMax = 2_000_000;
    bossState.foeAt = 999_999;
    const rngB = mulberry32(4242);
    let bossStuns = 0;
    for (let i = 0; i < 4_000; i += 1) {
      const step = fightStep(bossState, DT, { skill1: false, skill2: false, auto: false }, rngB);
      bossState = step.state;
      bossStuns += step.floats.filter((f) => f.kind === "stun").length;
    }
    expect(bossStuns).toBeGreaterThanOrEqual(3);
    expect(bossStuns).toBeLessThanOrEqual(22);

    // Loadout-Pfad betäubt ebenfalls
    let loadoutState = startFight(pokeHero, 10, false, { uniques: ["donnerkeil"] });
    armClash(loadoutState);
    loadoutState.foeHp = 500_000;
    loadoutState.foeMax = 500_000;
    loadoutState.foeAt = 999_999;
    let sawLoadoutStun = false;
    const rngL = mulberry32(99);
    for (let i = 0; i < 1_000; i += 1) {
      const step = fightStepLoadout(loadoutState, DT, { auto: false, slots: ["donnerschlag", "wirbel", null, null] }, rngL);
      loadoutState = step.state;
      if (step.floats.some((f) => f.kind === "stun")) {
        sawLoadoutStun = true;
        break;
      }
    }
    expect(sawLoadoutStun).toBe(true);
  });

  it("Seelenfinder lädt 0→100 im aktiven Kampf, droppt bei 100/100 +50% MF schlüssellos und ignoriert Schleichen", () => {
    expect(SEELENFINDER_MAX).toBe(100);
    const state = startFight(HERO, 5, false, { uniques: ["seelenfinder"], ringCharges: 98 });
    armClash(state);

    // Schleichen zählt NICHT als aktiver Kill
    state.foeHp = 0;
    finishFoe(state, true);
    expect(state.ringCharges).toBe(98);
    expect(state.ringDropSeq).toBe(0);

    // Wave 2 -> 99 (noch kein Drop!)
    spawnNext(state);
    state.foeHp = 0;
    finishFoe(state, false);
    expect(state.ringCharges).toBe(99);
    expect(state.ringDropSeq).toBe(0);

    // 100. aktiver Kill löst garantierten Extra-Drop aus & resettet auf 0
    spawnNext(state);
    state.foeHp = 0;
    finishFoe(state, false);
    expect(state.ringCharges).toBe(0);
    expect(state.ringDropSeq).toBe(1);

    // Schleichen in fightStepLoadout zählt ebenfalls nicht
    const sneakFight = startFight(HERO, 5, false, { uniques: ["seelenfinder"], ringCharges: 100 });
    armClash(sneakFight);
    const sneakStep = fightStepLoadout(
      sneakFight,
      DT,
      { auto: false, slots: ["schleichen", null, null, null], pressed: [true, false, false, false] },
      mulberry32(7),
    );
    expect(sneakStep.state.skippedMobs).toBe(1);
    expect(sneakStep.state.ringCharges).toBe(100);
    expect(sneakStep.state.ringDropSeq).toBe(0);

    // +50 % Magiefund erhöht die Seltenheit von rollRingBonusItem messbar gegenüber MF=0
    let qualityWithRing = 0;
    let qualityAtZeroMf = 0;
    for (let s = 1; s <= 400; s += 1) {
      qualityWithRing += rollRingBonusItem({ boss: false, magicFindPercent: 0, ilvl: 15, seed: s, nowMs: NOW }).quality;
      const rngPlain = mulberry32(((s ^ 0x4f1bbcdc) >>> 0));
      rngPlain();
      qualityAtZeroMf += rollDrop(rngPlain, false, 0).quality;
    }
    expect(qualityWithRing).toBeGreaterThan(qualityAtZeroMf);

    // Persistenz-Rekonstruktion aus Events
    const ringId = newUlid(NOW + 50);
    const gotRing = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 51,
      stage: 5,
      won: true,
      durationS: 30,
      goldDelta: 20,
      keyUsed: true,
      loot: [{ itemId: ringId, slot: "ring", ilvl: 12, quality: 5, uniqueId: "seelenfinder", bonus: {} }],
    });
    const woreRing = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 52, itemId: ringId, slot: "ring1" });
    const run1 = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 53,
      stage: 5,
      won: true,
      durationS: 30,
      goldDelta: 20,
      keyUsed: false,
      loot: [],
    });
    expect(ringChargesFromEvents([gotRing, woreRing, run1], "Held1")).toBe(9);
    const resetDrop = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 54,
      stage: 5,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: RING_DROP_MISSION_ID,
      loot: [rollRingBonusItem({ boss: false, magicFindPercent: 0, ilvl: 10, seed: 5, nowMs: NOW + 54 })],
    });
    expect(ringChargesFromEvents([gotRing, woreRing, run1, resetDrop], "Held1")).toBe(0);
    expect(effectiveRingCharges([gotRing, woreRing], "Held1", "77")).toBe(77);
  });

  it("Zeitgreifer friert Gegner 2,5 s ein, halbiert aktive Cooldowns und hat 18 s Abklingzeit", () => {
    expect(ZEITGREIFER_FREEZE_TICKS).toBe(50);
    expect(ZEITGREIFER_CD_TICKS).toBe(360);

    // 1) Classic fightStep mit skill5
    const classic = startFight(HERO, 5, false, { uniques: ["zeitgreifer"] });
    armClash(classic);
    classic.cd1 = 100;
    classic.cd2 = 160;
    classic.heroAt = 999_999;
    classic.foeAt = 10;
    const step1 = fightStep(classic, DT, { skill1: false, skill2: false, auto: false, skill5: true }, mulberry32(1));
    expect(step1.floats.some((f) => f.kind === "timeFreeze")).toBe(true);
    expect(step1.state.timeFreezeTicks).toBe(ZEITGREIFER_FREEZE_TICKS);
    expect(step1.state.gloveCd).toBe(ZEITGREIFER_CD_TICKS);
    // 100->99->49, 160->159->79
    expect(step1.state.cd1).toBe(49);
    expect(step1.state.cd2).toBe(79);
    // tick=1 -> Zeitgreifer setzt foeAt nicht-stapelnd auf Math.max(10, 1 + 50) = 51
    expect(step1.state.foeAt).toBe(1 + ZEITGREIFER_FREEZE_TICKS);

    // Gegner darf während Freeze (50 Ticks) nicht schlagen und skill5 lässt sich auf CD nicht erneut auslösen
    const hpBefore = step1.state.hp;
    const stepFrozen = fightStep(step1.state, 49 * DT, { skill1: false, skill2: false, auto: false, skill5: true }, mulberry32(2));
    expect(stepFrozen.state.hp).toBe(hpBefore);
    expect(stepFrozen.state.timeFreezeTicks).toBe(1);
    expect(stepFrozen.state.gloveCd).toBe(ZEITGREIFER_CD_TICKS - 49);

    // 2) fightStepLoadout mit glovePressed + Halbierung von kit.cd[0..3]
    const loadout = startFight(HERO, 5, false, { uniques: ["zeitgreifer"] });
    armClash(loadout);
    loadout.heroAt = 999_999;
    loadout.foeAt = 999_999;
    loadout.kit = {
      cd: [120, 200, 81, 0],
      standfest: 0,
      mutsprung: 0,
      spurt: false,
      miss: false,
      spark: true,
    };
    const lStep = fightStepLoadout(
      loadout,
      DT,
      { auto: false, slots: ["wirbel", "donnerschlag", "ruhepol", null], glovePressed: true },
      mulberry32(3),
    );
    expect(lStep.floats.some((f) => f.kind === "timeFreeze")).toBe(true);
    expect(lStep.state.kit?.cd).toEqual([59, 99, 40, 0]);
    expect(lStep.state.gloveCd).toBe(ZEITGREIFER_CD_TICKS);
    expect(castZeitgreifer(lStep.state, lStep.state.kit, null)).toBe(false);
  });
});
