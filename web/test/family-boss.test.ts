import { describe, expect, it } from "vitest";
import { foeMarkup } from "../src/bilderbuch/foe-draw";
import { canonicalEventJson, parseEventJson, type GameEvent } from "../src/engine";
import { rollFamilyBossLoot } from "../src/game/drops";
import {
  FAMILY_BOSSES,
  FAMILY_BOSS_DURATION_TICKS,
  FAMILY_BOSS_ENRAGE_STEP,
  FAMILY_BOSS_GOAL_50,
  FAMILY_BOSS_GOAL_WIN,
  FAMILY_BOSS_LOOT_MISSION_ID,
  familyBossBonusProgress,
  familyBossForWeek,
  familyBossTargetRaids,
  familyBossMaxHp,
  familyBossStatus,
  weekGrowthFactor,
} from "../src/game/family-boss";
import { fightStep, mulberry32, raidEnrageMult, startFamilyBossFight } from "../src/game/fight";
import { fightStepLoadout } from "../src/game/fight-skills";
import { boostHero, heroStats } from "../src/game/hero";
import { wonStage } from "../src/game/idle";
import { goldFound, goldOf, stageOf } from "../src/game/project-game";
import { bossAttackedEvent, charmAwardedEvent, charmEquippedEvent, companionChosenEvent, companionSkillUpgradedEvent, exerciseEvent, goalClaimedEvent, missionEvent } from "../src/ui/journal";

const DAY_MON = "2026-12-07"; // Montag W50
const DAY_TUE = "2026-12-08";
const MEMBERS = ["Held1", "Held2", "Held3"] as const;
const NAMES: Record<string, string> = { Held1: "Held1", Held2: "Held2", Held3: "Held3" };

function tsOnDay(day: string, hour = 10): number {
  return Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
}

describe("Familien-Wochenboss (Domain & Rotation)", () => {
  it("rotiert alle 5 Wochenbosse ab Stichtag 2026-W51 verankert und liefert vollständige Bilderbuch-SVGs", () => {
    expect(familyBossForWeek(2970).id).toBe("donnergreif");
    expect(familyBossForWeek(2971).id).toBe("sumpfhydra");
    expect(familyBossForWeek(2972).id).toBe("magmakoloss");
    const ids = [2971, 2972, 2973, 2974, 2975].map((w) => familyBossForWeek(w).id);
    expect(new Set(ids).size).toBe(5);
    expect(familyBossForWeek(2976).id).toBe(ids[0]);
    for (const def of FAMILY_BOSSES) {
      const svg = foeMarkup(def.id, 0, "boss");
      expect(svg).toBeTypeOf("string");
      expect((svg ?? "").length).toBeGreaterThan(200);
      expect(def.skills).toHaveLength(2);
    }
  });

  it("gewährt 1 Gratis-Angriff + 1 Bonus-Angriff bei 5 qualifizierten Sätzen einer Übung oder >=10m Joggen", () => {
    const events: GameEvent[] = [];
    // Nicht-qualifizierte Einträge (< 5 Wdh / < 3m Jog) zählen nicht
    for (let i = 0; i < 6; i += 1) {
      events.push(
        exerciseEvent({
          personId: "Held1",
          deviceId: "dev1",
          exercise: "PUSHUP",
          amount: 4,
          localDate: DAY_MON,
          nowMs: tsOnDay(DAY_MON, 8) + i * 1000,
        }),
      );
    }
    events.push(
      exerciseEvent({
        personId: "Held1",
        deviceId: "dev1",
        exercise: "JOG",
        amount: 2,
        localDate: DAY_MON,
        nowMs: tsOnDay(DAY_MON, 9),
      }),
    );
    expect(familyBossBonusProgress(events, "Held1", DAY_MON).earned).toBe(false);
    expect(familyBossBonusProgress(events, "Held1", DAY_MON).totalLimit).toBe(1);

    // 4 qualifizierte Pushups -> noch kein Bonus, erst beim 5. qualifizierten Satz derselben Übung
    for (let i = 0; i < 4; i += 1) {
      events.push(
        exerciseEvent({
          personId: "Held1",
          deviceId: "dev1",
          exercise: "PUSHUP",
          amount: 10,
          localDate: DAY_MON,
          nowMs: tsOnDay(DAY_MON, 10) + i * 1000,
        }),
      );
    }
    expect(familyBossBonusProgress(events, "Held1", DAY_MON).earned).toBe(false);

    events.push(
      exerciseEvent({
        personId: "Held1",
        deviceId: "dev1",
        exercise: "PUSHUP",
        amount: 10,
        localDate: DAY_MON,
        nowMs: tsOnDay(DAY_MON, 11),
      }),
    );
    const afterSet5 = familyBossBonusProgress(events, "Held1", DAY_MON);
    expect(afterSet5.earned).toBe(true);
    expect(afterSet5.totalLimit).toBe(2);

    // Oder >= 10 qualifizierte Jog-Minuten (z.B. 5m + 5m) für Held2
    const jogEvents: GameEvent[] = [
      exerciseEvent({ personId: "Held2", deviceId: "dev2", exercise: "JOG", amount: 5, localDate: DAY_MON, nowMs: tsOnDay(DAY_MON, 10) }),
      exerciseEvent({ personId: "Held2", deviceId: "dev2", exercise: "JOG", amount: 5, localDate: DAY_MON, nowMs: tsOnDay(DAY_MON, 11) }),
    ];
    expect(familyBossBonusProgress(jogEvents, "Held2", DAY_MON).earned).toBe(true);
    expect(familyBossBonusProgress(jogEvents, "Held2", DAY_MON).jogMinutes).toBe(10);
  });

  it("hält maxHp innerhalb derselben Woche stabil und wertet direkten gleichen Schaden je Mitglied", () => {
    const preWeek = exerciseEvent({
      personId: "Held1",
      deviceId: "dev1",
      exercise: "PUSHUP",
      amount: 30,
      localDate: "2026-12-05",
      nowMs: tsOnDay("2026-12-05", 10),
    });
    const baseHp = familyBossMaxHp([preWeek], MEMBERS, DAY_MON);

    // Neue Trainings innerhalb der Woche verändern maxHp NICHT
    const inWeekSport = exerciseEvent({
      personId: "Held1",
      deviceId: "dev1",
      exercise: "PUSHUP",
      amount: 100,
      localDate: DAY_MON,
      nowMs: tsOnDay(DAY_MON, 12),
    });
    expect(familyBossMaxHp([preWeek, inWeekSport], MEMBERS, DAY_MON)).toBe(baseHp);

    const statusInit = familyBossStatus({
      events: [preWeek, inWeekSport],
      personId: "Held1",
      day: DAY_MON,
      memberIds: MEMBERS,
      nameById: NAMES,
    });
    const halfDmg = Math.ceil(statusInit.maxHp * 0.55);
    const restDmg = statusInit.maxHp;

    const events: GameEvent[] = [
      preWeek,
      inWeekSport,
      bossAttackedEvent({
        personId: "Held2",
        deviceId: "dev2",
        bossId: statusInit.boss.id,
        weekKey: statusInit.weekKey,
        damage: halfDmg,
        durationS: 20,
        goldDelta: 25,
        nowMs: tsOnDay(DAY_MON, 14),
      }),
    ];

    // Held1 hat noch nicht angegriffen -> kann 50%-Meilenstein noch nicht abholen
    const held1BeforeHit = familyBossStatus({ events, personId: "Held1", day: DAY_MON, memberIds: MEMBERS, nameById: NAMES });
    expect(held1BeforeHit.halfReached).toBe(true);
    expect(held1BeforeHit.canClaim50).toBe(false);
    expect(held1BeforeHit.attemptsLeft).toBe(1);

    // Nach eigenem Angriff schaltet Held1 sowohl 50%- als auch (nach Sieg) 100%-Belohnung frei
    events.push(
      bossAttackedEvent({
        personId: "Held1",
        deviceId: "dev1",
        bossId: statusInit.boss.id,
        weekKey: statusInit.weekKey,
        damage: 1000,
        durationS: 20,
        goldDelta: 25,
        nowMs: tsOnDay(DAY_MON, 15),
      }),
    );
    const held1AfterHit = familyBossStatus({ events, personId: "Held1", day: DAY_MON, memberIds: MEMBERS, nameById: NAMES });
    expect(held1AfterHit.canClaim50).toBe(true);
    expect(held1AfterHit.attemptsLeft).toBe(0);
    expect(held1AfterHit.teammates.some((t) => t.personId === "Held2" && t.attackedBoss)).toBe(true);

    // Held2 haut den Boss komplett runter
    events.push(
      bossAttackedEvent({
        personId: "Held2",
        deviceId: "dev2",
        bossId: statusInit.boss.id,
        weekKey: statusInit.weekKey,
        damage: restDmg,
        durationS: 20,
        goldDelta: 30,
        nowMs: tsOnDay(DAY_TUE, 10),
      }),
    );
    const defeatedHeld1 = familyBossStatus({ events, personId: "Held1", day: DAY_TUE, memberIds: MEMBERS, nameById: NAMES });
    expect(defeatedHeld1.defeated).toBe(true);
    expect(defeatedHeld1.remainingHp).toBe(0);
    expect(defeatedHeld1.canClaimWin).toBe(true);
    expect(defeatedHeld1.totalHits).toBe(defeatedHeld1.contributors.reduce((sum, m) => sum + m.hits, 0));
    expect(defeatedHeld1.totalHits).toBe(3);
    expect(defeatedHeld1.winLoot).toBeNull();
    expect(defeatedHeld1.attemptsLeft).toBe(1);

    // Nach Abholen des gemeinsamen Familienschatzes bleibt das Item dauerhaft in status.winLoot (ohne Extra-Top-Schaden-Gold)
    const held1Loot = rollFamilyBossLoot({ ilvl: 10, seed: 777, nowMs: tsOnDay(DAY_TUE, 12) });
    events.push(
      goalClaimedEvent({
        personId: "Held1",
        deviceId: "dev1",
        goalId: FAMILY_BOSS_GOAL_WIN,
        periodKey: defeatedHeld1.weekKey,
        goldDelta: defeatedHeld1.winGold,
        keyDelta: defeatedHeld1.winKeys,
        nowMs: tsOnDay(DAY_TUE, 12),
      }),
      missionEvent({
        personId: "Held1",
        deviceId: "dev1",
        nowMs: tsOnDay(DAY_TUE, 12) + 1,
        stage: 1,
        won: true,
        durationS: 1,
        goldDelta: 0,
        keyUsed: false,
        missionId: FAMILY_BOSS_LOOT_MISSION_ID,
        loot: [held1Loot],
      }),
    );
    const afterClaimHeld1 = familyBossStatus({ events, personId: "Held1", day: DAY_TUE, memberIds: MEMBERS, nameById: NAMES });
    const afterClaimHeld2 = familyBossStatus({ events, personId: "Held2", day: DAY_TUE, memberIds: MEMBERS, nameById: NAMES });
    expect(afterClaimHeld1.winClaimed).toBe(true);
    expect(afterClaimHeld1.winLoot).toEqual(held1Loot);
    expect(afterClaimHeld1.winGold).toBe(afterClaimHeld2.winGold);

    // Held3 als Nachzügler noch nicht beteiligt -> kann 1x angreifen und danach Schatz holen
    const lateHeld3 = familyBossStatus({ events, personId: "Held3", day: DAY_TUE, memberIds: MEMBERS, nameById: NAMES });
    expect(lateHeld3.participated).toBe(false);
    expect(lateHeld3.canClaimWin).toBe(false);
    expect(lateHeld3.attemptsLeft).toBe(1);
  });

  it("serialisiert BossAttacked & event-fboss-loot sauber und isoliert Etappen-Fortschritt", () => {
    const atk = bossAttackedEvent({
      personId: "Held1",
      deviceId: "dev1",
      bossId: "flutkrake",
      weekKey: "2026-W50",
      damage: 3333,
      durationS: 20,
      goldDelta: 45,
      nowMs: tsOnDay(DAY_MON, 12),
    });
    const parsedAtk = parseEventJson(canonicalEventJson(atk));
    expect(parsedAtk).not.toBeNull();
    expect(parsedAtk?.payload).toEqual(atk.payload);

    const loot = rollFamilyBossLoot({ ilvl: 14, seed: 4242, nowMs: tsOnDay(DAY_MON, 13) });
    expect([2, 3, 4]).toContain(loot.quality);
    expect(loot.uniqueId).toBeUndefined();

    const winClaim = goalClaimedEvent({
      personId: "Held1",
      deviceId: "dev1",
      goalId: FAMILY_BOSS_GOAL_WIN,
      periodKey: "2026-W50",
      goldDelta: 100,
      keyDelta: 2,
      nowMs: tsOnDay(DAY_MON, 13),
    });
    const winLootMission = missionEvent({
      personId: "Held1",
      deviceId: "dev1",
      nowMs: tsOnDay(DAY_MON, 13) + 1,
      stage: 5,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: FAMILY_BOSS_LOOT_MISSION_ID,
      loot: [loot],
    });
    const parsedMission = parseEventJson(canonicalEventJson(winLootMission));
    expect(parsedMission).not.toBeNull();
    expect(parsedMission?.payload).toEqual(winLootMission.payload);

    const claim50 = goalClaimedEvent({
      personId: "Held1",
      deviceId: "dev1",
      goalId: FAMILY_BOSS_GOAL_50,
      periodKey: "2026-W50",
      goldDelta: 48,
      keyDelta: 0,
      nowMs: tsOnDay(DAY_MON, 13) + 2,
    });

    const allEvents = [atk, winClaim, winLootMission, claim50];
    expect(goldFound([atk], "Held1", DAY_MON).all).toBe(45);
    expect(goldFound(allEvents, "Held1", DAY_MON).all).toBe(45 + 100 + 48);
    expect(goldOf(allEvents, "Held1")).toBe(45 + 100 + 48);
    expect(stageOf(allEvents, "Held1")).toBe(1);
    expect(wonStage(allEvents, "Held1")).toBe(0);
  });
});

describe("Familien-Wochenboss 20s-Raid & Boss-Spezialattacken", () => {
  const strongHero = boostHero(
    heroStats({
      level: 15,
      attributes: {
        STR: { total: 40 },
        DEX: { total: 35 },
        DEF: { total: 35 },
        END: { total: 45 },
      },
    }),
    { dmg: 60, life: 120, dodge: 10, block: 10 },
  );

  it("skaliert Boss-LP realistisch für frischen Level-1-Start bis Endspiel inklusive Wochenzuwachs", () => {
    expect(weekGrowthFactor(1)).toBeGreaterThan(weekGrowthFactor(10));
    expect(weekGrowthFactor(10)).toBeGreaterThan(weekGrowthFactor(40));
    expect(weekGrowthFactor(40)).toBeGreaterThan(1.1);

    expect(familyBossTargetRaids(1)).toBe(10.5);
    expect(familyBossTargetRaids(2)).toBe(10.5);
    expect(familyBossTargetRaids(3)).toBe(10);
    expect(familyBossTargetRaids(4)).toBe(9.5);

    const fourMembers = ["Held1", "Held2", "Held3", "Held4"] as const;
    const lv1Hp = familyBossMaxHp([], fourMembers, DAY_MON);
    expect(lv1Hp).toBeGreaterThanOrEqual(24_000);
    expect(lv1Hp).toBeLessThanOrEqual(32_000);

    // Solo-Aktiver unter 4 Mitgliedern skaliert fair auf 1 aktives Mitglied statt auf ungenutzte Konten
    const soloEvents: GameEvent[] = Array.from({ length: 20 }, (_, i) =>
      exerciseEvent({
        personId: "Held1",
        deviceId: "dev1",
        exercise: "PUSHUP",
        amount: 40,
        localDate: "2026-12-05",
        nowMs: tsOnDay("2026-12-05", 10) + i * 1000,
      }),
    );
    const soloMidHp = familyBossMaxHp(soloEvents, fourMembers, DAY_MON);
    expect(soloMidHp).toBeGreaterThan(familyBossMaxHp([], ["Held1"], DAY_MON));
    expect(soloMidHp).toBeLessThan(lv1Hp);

    // Bei 4 aktiven Mitgliedern steigt die Boss-LP über das Level-1-Startniveau
    const midWeekEvents: GameEvent[] = fourMembers.flatMap((personId, mIdx) =>
      Array.from({ length: 20 }, (_, i) =>
        exerciseEvent({
          personId,
          deviceId: `dev${mIdx + 1}`,
          exercise: "PUSHUP",
          amount: 40,
          localDate: "2026-12-05",
          nowMs: tsOnDay("2026-12-05", 10) + (mIdx * 100 + i) * 1000,
        }),
      ),
    );
    const midHp = familyBossMaxHp(midWeekEvents, fourMembers, DAY_MON);
    expect(midHp).toBeGreaterThan(lv1Hp);

    // Aktiver Begleiter (Aura) und Glücksbringer erhöhen die berechnete Wochenboss-LP
    const withGold: GameEvent[] = [
      ...midWeekEvents,
      missionEvent({ personId: "Held1", deviceId: "dev1", nowMs: tsOnDay("2026-12-05", 11), stage: 1, won: true, durationS: 20, goldDelta: 5000, keyUsed: false }),
    ];
    const withCompanionAndCharm: GameEvent[] = [
      ...withGold,
      companionChosenEvent({ personId: "Held1", deviceId: "dev1", nowMs: tsOnDay("2026-12-05", 12), companionId: "glutloewe" }),
      companionSkillUpgradedEvent({ personId: "Held1", deviceId: "dev1", nowMs: tsOnDay("2026-12-05", 12) + 1000, companionId: "glutloewe", skillId: "gl_staerke", toLevel: 3, goldSpent: 500 }),
      charmAwardedEvent({ personId: "Held1", deviceId: "dev1", nowMs: tsOnDay("2026-12-05", 12) + 2000, charmId: "krone", source: "silvester-2026", year: 2027 }),
      charmEquippedEvent({ personId: "Held1", deviceId: "dev1", nowMs: tsOnDay("2026-12-05", 12) + 3000, charmId: "krone" }),
    ];
    expect(familyBossMaxHp(withCompanionAndCharm, fourMembers, DAY_MON)).toBeGreaterThan(familyBossMaxHp(withGold, fourMembers, DAY_MON));
  });

  it("eskaliert Boss-Wut alle 10s, endet beim K.O. oder 60s-Deckel und belohnt Defensive in beiden Step-Engines", () => {
    for (const def of FAMILY_BOSSES) {
      let state = startFamilyBossFight(strongHero, {
        bossId: def.id,
        bossRemainingHp: 999_999,
        bossMaxHp: 999_999,
        teamCount: 2,
      });
      expect(state.raidTicksLeft).toBe(FAMILY_BOSS_DURATION_TICKS);
      expect(state.raidTeamMult).toBeCloseTo(1.1, 4);
      expect(raidEnrageMult(state)).toBe(1);

      const seenSkills = new Set<string>();
      const seenFloatKinds = new Set<string>();
      const rng = mulberry32(1337);
      for (let t = 0; t < FAMILY_BOSS_DURATION_TICKS + 120; t += 1) {
        if (state.phase === "won" || state.phase === "lost") {
          break;
        }
        const res = fightStep(state, 0.05, { skill1: false, skill2: false, auto: true }, rng);
        state = res.state;
        if (state.bossCastSkill) {
          seenSkills.add(state.bossCastSkill);
        }
        for (const f of res.floats) {
          seenFloatKinds.add(f.kind);
        }
      }

      expect(["won", "lost"]).toContain(state.phase);
      expect(state.raidDamageDealt ?? 0).toBeGreaterThan(0);
      expect(state.raidEnrageStacks ?? 0).toBeGreaterThanOrEqual(1);
      expect(raidEnrageMult(state)).toBeCloseTo((1 + FAMILY_BOSS_ENRAGE_STEP) ** (state.raidEnrageStacks ?? 0), 4);
      expect(seenSkills.has(def.skills[0])).toBe(true);
      expect(seenSkills.has(def.skills[1])).toBe(true);
      expect(seenFloatKinds.has("teamHelp")).toBe(true);
      if (def.id === "sumpfhydra") {
        expect(seenFloatKinds.has("acid")).toBe(true);
      }

      // Zweiter Kampf mit fightStepLoadout
      let loadoutState = startFamilyBossFight(strongHero, {
        bossId: def.id,
        bossRemainingHp: 999_999,
        bossMaxHp: 999_999,
        teamCount: 1,
      });
      const loadoutSkills = new Set<string>();
      const rng2 = mulberry32(7331);
      for (let t = 0; t < FAMILY_BOSS_DURATION_TICKS + 120; t += 1) {
        if (loadoutState.phase === "won" || loadoutState.phase === "lost") {
          break;
        }
        const res = fightStepLoadout(loadoutState, 0.05, { auto: true, slots: ["charge", "breath", null, null] }, rng2);
        loadoutState = res.state;
        if (loadoutState.bossCastSkill) {
          loadoutSkills.add(loadoutState.bossCastSkill);
        }
      }
      expect(["won", "lost"]).toContain(loadoutState.phase);
      expect(loadoutState.raidDamageDealt ?? 0).toBeGreaterThan(0);
      expect(loadoutState.raidEnrageStacks ?? 0).toBeGreaterThanOrEqual(1);
      expect(loadoutSkills.has(def.skills[0])).toBe(true);
      expect(loadoutSkills.has(def.skills[1])).toBe(true);
    }

    // Defensive zählt im Überlebens-Raid: identische DPS, mehr DEF/END überlebt länger & macht mehr Gesamtschaden
    const glassHero = heroStats({ level: 10, attributes: { STR: { total: 30 }, DEX: { total: 10 }, DEF: { total: 5 }, END: { total: 5 } } });
    const tankHero = heroStats({ level: 10, attributes: { STR: { total: 30 }, DEX: { total: 10 }, DEF: { total: 45 }, END: { total: 45 } } });
    const runUntilEnd = (h: typeof glassHero) => {
      let s = startFamilyBossFight(h, { bossId: "donnergreif", bossRemainingHp: 999_999, bossMaxHp: 999_999, teamCount: 0 });
      const r = mulberry32(42);
      for (let t = 0; t < FAMILY_BOSS_DURATION_TICKS + 120 && s.phase !== "won" && s.phase !== "lost"; t += 1) {
        s = fightStep(s, 0.05, { skill1: false, skill2: false, auto: true }, r).state;
      }
      return s;
    };
    const glassRes = runUntilEnd(glassHero);
    const tankRes = runUntilEnd(tankHero);
    expect(glassRes.phase).toBe("lost");
    expect(tankRes.raidTicksElapsed ?? 0).toBeGreaterThan(glassRes.raidTicksElapsed ?? 0);
    expect(tankRes.raidDamageDealt ?? 0).toBeGreaterThan(glassRes.raidDamageDealt ?? 0);
  });
});
