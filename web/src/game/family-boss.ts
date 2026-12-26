import { isQualifyingSet, livingEntries, projectMember, projectPerson, type GameEvent, type LookChoice, type PersonId } from "../engine";
import type { LootItem } from "../engine/types";
import { memoFrozen } from "../engine/memo";
import { dayOfWeekValue, plusDays } from "../engine/time";
import type { FamilyBossId, FamilyBossSkillId } from "./boss-skills";
import {
  FAMILY_BOSS_BONUS_JOG_MIN,
  FAMILY_BOSS_BONUS_SETS,
  acceptedBossAttacks,
  familyBossAttemptsToday,
  familyBossBonusProgress,
  type FamilyBossBonusProgress,
} from "./family-boss-rules";
import { weekRange } from "./goals";
import { boostHero, goldWin, heroDps, heroStats } from "./hero";
import { activeCharmCombat, combineCompanionAndCharmAura } from "./charms";
import { activeCompanionCombat, mergeCompanionAura } from "./companions";
import { stageOf } from "./project-game";
import { activeBonus, activeWeaponProfile, wornItems } from "./worn";

export {
  FAMILY_BOSS_BONUS_JOG_MIN,
  FAMILY_BOSS_BONUS_SETS,
  acceptedBossAttacks,
  familyBossAttemptsToday,
  familyBossBonusProgress,
  type FamilyBossBonusProgress,
};

export const FAMILY_BOSS_DURATION_S = 60;
export const FAMILY_BOSS_DURATION_TICKS = FAMILY_BOSS_DURATION_S * 20;
export const FAMILY_BOSS_ENRAGE_INTERVAL_S = 10;
export const FAMILY_BOSS_ENRAGE_STEP = 0.35;
export const FAMILY_BOSS_TARGET_RAIDS = 10;

export function familyBossTargetRaids(rosterSize: number): number {
  if (rosterSize <= 2) return 10.5;
  if (rosterSize === 3) return 10;
  return 9.5;
}
export const FAMILY_BOSS_EXPECTED_SURVIVAL_S = 32;
export const FAMILY_BOSS_BASE_ATTEMPTS = 1;
export const FAMILY_BOSS_GOAL_50 = "event-fboss-50";
export const FAMILY_BOSS_GOAL_WIN = "event-fboss-win";
export const FAMILY_BOSS_LOOT_MISSION_ID = "event-fboss-loot";

export const MEMBER_SEGMENT_COLORS = [
  "#e06a3b",
  "#3a86d8",
  "#2fa35b",
  "#9b51e0",
  "#d99b1e",
  "#d64d84",
] as const;

export type FamilyBossDef = {
  readonly id: FamilyBossId;
  readonly name: string;
  readonly subtitle: string;
  readonly theme: "wald" | "kueste" | "wind" | "moor" | "vulkan";
  readonly accent: string;
  readonly skills: readonly [FamilyBossSkillId, FamilyBossSkillId];
};

export const FAMILY_BOSSES: readonly FamilyBossDef[] = [
  {
    id: "borkengolem",
    name: "Borken-Golem",
    subtitle: "Uralter Wächter des Räuberwalds",
    theme: "wald",
    accent: "#3b8a2f",
    skills: ["wurzelbeben", "moosbollwerk"],
  },
  {
    id: "flutkrake",
    name: "Flut-Krake",
    subtitle: "Tiefsee-Koloss der Nebelküste",
    theme: "kueste",
    accent: "#1971c2",
    skills: ["flutwelle", "tintenwolke"],
  },
  {
    id: "donnergreif",
    name: "Donner-Greif",
    subtitle: "Sturmherrscher der Windkamm-Gipfel",
    theme: "wind",
    accent: "#d97706",
    skills: ["donnersturz", "sturmboe"],
  },
  {
    id: "sumpfhydra",
    name: "Sumpf-Hydra",
    subtitle: "Dreiköpfiges Ungetüm des Moores",
    theme: "moor",
    accent: "#5c940d",
    skills: ["giftschwall", "wutnachwuchs"],
  },
  {
    id: "magmakoloss",
    name: "Magma-Koloss",
    subtitle: "Glühender Wächter des Glutkamms",
    theme: "vulkan",
    accent: "#d95b38",
    skills: ["magmaschlag", "lavaruestung"],
  },
];

const DEFAULT_BOSS: FamilyBossDef = FAMILY_BOSSES[0] ?? {
  id: "borkengolem",
  name: "Borken-Golem",
  subtitle: "Uralter Wächter des Räuberwalds",
  theme: "wald",
  accent: "#3b8a2f",
  skills: ["wurzelbeben", "moosbollwerk"],
};

export function familyBossById(id: string): FamilyBossDef {
  return FAMILY_BOSSES.find((b) => b.id === id) ?? DEFAULT_BOSS;
}

export const ROTATION_5_START_WEEK_INDEX = 2971;

export function familyBossForWeek(weekIndex: number): FamilyBossDef {
  if (weekIndex < ROTATION_5_START_WEEK_INDEX) {
    const legacyIdx = ((weekIndex % 4) + 4) % 4;
    return FAMILY_BOSSES[legacyIdx] ?? DEFAULT_BOSS;
  }
  const len = FAMILY_BOSSES.length;
  const idx = (((3 + (weekIndex - ROTATION_5_START_WEEK_INDEX)) % len) + len) % len;
  return FAMILY_BOSSES[idx] ?? DEFAULT_BOSS;
}

/** Erwarteter Wochenzuwachs eines Helden (Level 1 wächst im Lauf der Woche besonders stark). */
export function weekGrowthFactor(level: number): number {
  const lv = Math.max(1, Number.isFinite(level) ? level : 1);
  return 1.12 + 1.5 / (1 + (lv - 1) * 0.45);
}

const familyBossMaxHpCache = new WeakMap<readonly GameEvent[], Map<string, number>>();
const ACTIVE_BOSS_LOOKBACK_DAYS = 14;

/** Stabile Wochenboss-LP aus den aktiven Mitgliedern vor Wochenbeginn (Montag 00:00), skaliert je Stufe. */
export function familyBossMaxHp(
  events: readonly GameEvent[],
  memberIds: readonly PersonId[],
  weekStart: string,
): number {
  const key = `${weekStart}|${[...memberIds].join(",")}`;
  return memoFrozen(familyBossMaxHpCache, events, key, () => {
    const preWeekEvents = Object.freeze(events.filter((event) => event.localDate < weekStart));
    const lookbackStart = plusDays(weekStart, -ACTIVE_BOSS_LOOKBACK_DAYS);
    const recentIds: PersonId[] = [];
    const brandNewIds: PersonId[] = [];
    for (const memberId of memberIds) {
      const entries = livingEntries(preWeekEvents, memberId);
      const hasRecentSport = entries.some((entry) => entry.localDate >= lookbackStart);
      const hasRecentCombat = preWeekEvents.some(
        (event) =>
          event.personId === memberId &&
          event.localDate >= lookbackStart &&
          (event.payload.type === "MissionCompleted" || event.payload.type === "BossAttacked"),
      );
      if (hasRecentSport || hasRecentCombat) {
        recentIds.push(memberId);
        continue;
      }
      const hasOlderActivity =
        entries.some((entry) => entry.localDate < lookbackStart) ||
        preWeekEvents.some(
          (event) =>
            event.personId === memberId &&
            event.localDate < lookbackStart &&
            (event.payload.type === "MissionCompleted" || event.payload.type === "BossAttacked"),
        );
      if (!hasOlderActivity) {
        brandNewIds.push(memberId);
      }
    }
    const roster = recentIds.length > 0 ? recentIds : brandNewIds.length > 0 ? brandNewIds : memberIds;
    let totalRaidCapacity = 0;
    for (const memberId of roster) {
      const view = projectPerson(memberId, preWeekEvents, weekStart);
      const sport = heroStats(view);
      const bonus = activeBonus({ events: preWeekEvents, personId: memberId, level: sport.level });
      const weaponProfile = activeWeaponProfile({ events: preWeekEvents, personId: memberId, level: sport.level });
      const comp = activeCompanionCombat(preWeekEvents, memberId, weekStart, sport.level);
      const charm = activeCharmCombat(preWeekEvents, memberId);
      const combinedAura = combineCompanionAndCharmAura(comp?.aura, charm?.aura);
      const hasShield = wornItems(preWeekEvents, memberId, sport.level).nebenhand?.slot === "schild";
      const effectiveBonus = mergeCompanionAura(bonus, combinedAura, hasShield);
      const hero = boostHero(sport, {
        ...effectiveBonus,
        weaponSpeed: weaponProfile.speedMult,
        weaponDamage: weaponProfile.damageMult,
        weaponSkillMult: weaponProfile.skillDamageMult,
        weaponFlat: weaponProfile.baseDamage,
        weaponMin: weaponProfile.baseMin,
        weaponMax: weaponProfile.baseMax,
      });
      const dps = heroDps(hero);
      const tierLoadoutFactor = 1.45 + Math.min(1.55, Math.floor(hero.level / 10) * 0.31);
      const estRaid = Math.max(
        460,
        Math.round(dps * FAMILY_BOSS_EXPECTED_SURVIVAL_S * tierLoadoutFactor * weekGrowthFactor(hero.level)),
      );
      totalRaidCapacity += estRaid;
    }
    const raw = totalRaidCapacity * familyBossTargetRaids(roster.length);
    if (raw < 10_000) {
      return Math.max(2500, Math.round(raw / 50) * 50);
    }
    return Math.round(raw / 100) * 100;
  });
}

export type FamilyBossContributor = {
  readonly personId: PersonId;
  readonly name: string;
  readonly look: LookChoice | null;
  readonly level: number;
  readonly damage: number;
  readonly hits: number;
  readonly sharePercent: number;
  readonly hpPercent: number;
  readonly color: string;
};

export type FamilyBossLogItem = {
  readonly eventId: string;
  readonly personId: PersonId;
  readonly name: string;
  readonly damage: number;
  readonly createdAt: string;
  readonly color: string;
};

export type FamilyBossTeammate = {
  readonly personId: PersonId;
  readonly name: string;
  readonly look: LookChoice | null;
  readonly level: number;
  readonly attackedBoss: boolean;
};

export type FamilyBossStatus = {
  readonly weekKey: string;
  readonly weekStart: string;
  readonly weekEnd: string;
  readonly daysLeftInWeek: number;
  readonly boss: FamilyBossDef;
  readonly maxHp: number;
  readonly damageDealt: number;
  readonly remainingHp: number;
  readonly hpPercent: number;
  readonly dealtPercent: number;
  readonly defeated: boolean;
  readonly halfReached: boolean;
  readonly contributors: readonly FamilyBossContributor[];
  readonly totalHits: number;
  readonly recentLog: readonly FamilyBossLogItem[];
  readonly attemptsToday: number;
  readonly attemptLimit: 1 | 2;
  readonly attemptsLeft: number;
  readonly bonus: FamilyBossBonusProgress;
  readonly participated: boolean;
  readonly teammates: readonly FamilyBossTeammate[];
  readonly teamBonusPct: number;
  readonly milestone50Claimed: boolean;
  readonly canClaim50: boolean;
  readonly milestone50Gold: number;
  readonly winClaimed: boolean;
  readonly canClaimWin: boolean;
  readonly winLoot: LootItem | null;
  readonly winGold: number;
  readonly winKeys: 2;
  readonly participationGold: number;
  readonly defeatedWeeksCount: number;
};

const familyBossStatusCache = new WeakMap<readonly GameEvent[], Map<string, FamilyBossStatus>>();

export function familyBossStatus(input: {
  events: readonly GameEvent[];
  personId: PersonId;
  day: string;
  memberIds: readonly PersonId[];
  nameById: Readonly<Record<PersonId, string>>;
}): FamilyBossStatus {
  const namesKey = input.memberIds.map((id) => `${id}:${input.nameById[id] ?? id}`).join(",");
  const cacheKey = `${input.personId}|${input.day}|${namesKey}`;
  return memoFrozen(familyBossStatusCache, input.events, cacheKey, () => {
    const week = weekRange(input.day);
  const boss = familyBossForWeek(week.weekIndex);
  const maxHp = familyBossMaxHp(input.events, input.memberIds, week.start);
  const colorMap = new Map<PersonId, string>();
  input.memberIds.forEach((id, idx) => {
    const color = MEMBER_SEGMENT_COLORS[idx % MEMBER_SEGMENT_COLORS.length] ?? MEMBER_SEGMENT_COLORS[0];
    colorMap.set(id, color);
  });

  const dmgByMember = new Map<PersonId, { damage: number; hits: number }>();
  const attackLog: FamilyBossLogItem[] = [];
  const winClaimedWeeks = new Set<string>();
  const lootEvents: GameEvent[] = [];
  let milestone50Claimed = false;
  let winClaimed = false;
  let totalDamage = 0;

  for (const event of input.events) {
    if (event.schemaVersion !== 1) {
      continue;
    }
    if (event.payload.type === "GoalClaimed" && event.payload.goalId === FAMILY_BOSS_GOAL_WIN) {
      winClaimedWeeks.add(event.payload.periodKey);
    }
    if (event.personId === input.personId && event.payload.type === "GoalClaimed" && event.payload.periodKey === week.periodKey) {
      if (event.payload.goalId === FAMILY_BOSS_GOAL_50) milestone50Claimed = true;
      if (event.payload.goalId === FAMILY_BOSS_GOAL_WIN) winClaimed = true;
    }
    if (
      event.personId === input.personId &&
      event.payload.type === "MissionCompleted" &&
      event.payload.missionId === FAMILY_BOSS_LOOT_MISSION_ID &&
      event.localDate >= week.start &&
      event.localDate <= week.end &&
      event.payload.loot.length > 0
    ) {
      lootEvents.push(event);
    }
  }
  lootEvents.sort((left, right) => {
    const a = Date.parse(left.createdAt);
    const b = Date.parse(right.createdAt);
    const lMs = Number.isFinite(a) ? a : 0;
    const rMs = Number.isFinite(b) ? b : 0;
    if (lMs !== rMs) {
      return lMs - rMs;
    }
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
  const firstLootPayload = lootEvents[0]?.payload;
  const winLoot: LootItem | null =
    firstLootPayload?.type === "MissionCompleted" ? (firstLootPayload.loot[0] ?? null) : null;

  for (const event of acceptedBossAttacks(input.events)) {
    if (event.payload.type !== "BossAttacked" || event.payload.weekKey !== week.periodKey) {
      continue;
    }
    const dmg = Math.max(0, Math.round(event.payload.damage));
    totalDamage += dmg;
    const prev = dmgByMember.get(event.personId) ?? { damage: 0, hits: 0 };
    dmgByMember.set(event.personId, { damage: prev.damage + dmg, hits: prev.hits + 1 });
    attackLog.push({
      eventId: event.id,
      personId: event.personId,
      name: input.nameById[event.personId] ?? event.personId,
      damage: dmg,
      createdAt: event.createdAt,
      color: colorMap.get(event.personId) ?? MEMBER_SEGMENT_COLORS[0],
    });
  }

  attackLog.sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : a.eventId > b.eventId ? -1 : 1));
  const recentLog = attackLog.slice(0, 5);

  const remainingHp = Math.max(0, maxHp - totalDamage);
  const defeated = remainingHp === 0;
  const halfReached = remainingHp <= maxHp * 0.5;
  const hpPercent = remainingHp > 0 ? Math.max(1, Math.min(100, Math.round((remainingHp / maxHp) * 100))) : 0;
  const dealtPercent = remainingHp === 0 ? 100 : Math.max(0, Math.min(99, 100 - hpPercent));

  const contributors: FamilyBossContributor[] = [];
  for (const [id, entry] of dmgByMember.entries()) {
    const memberProj = projectMember(id, input.events, input.day);
    const sharePercent = totalDamage > 0 ? Math.round((entry.damage / totalDamage) * 100) : 0;
    const hpPct = maxHp > 0 ? Math.min(100, (entry.damage / maxHp) * 100) : 0;
    contributors.push({
      personId: id,
      name: input.nameById[id] ?? id,
      look: memberProj.look,
      level: memberProj.view.level,
      damage: entry.damage,
      hits: entry.hits,
      sharePercent,
      hpPercent: hpPct,
      color: colorMap.get(id) ?? MEMBER_SEGMENT_COLORS[0],
    });
  }
  contributors.sort((a, b) => b.damage - a.damage || a.name.localeCompare(b.name));
  const totalHits = contributors.reduce((sum, member) => sum + member.hits, 0);

  // Sichtbare Mitspieler diese Woche (andere Mitglieder mit Boss-Angriff oder qualifiziertem Trainingssatz in dieser Woche)
  const teammates: FamilyBossTeammate[] = [];
  for (const memberId of input.memberIds) {
    if (memberId === input.personId) {
      continue;
    }
    const attackedBoss = dmgByMember.has(memberId);
    const activeSportThisWeek =
      attackedBoss ||
      livingEntries(input.events, memberId, input.day).some(
        (entry) =>
          entry.localDate >= week.start &&
          entry.localDate <= week.end &&
          isQualifyingSet(entry.exercise, entry.amount),
      );
    if (activeSportThisWeek) {
      const memberProj = projectMember(memberId, input.events, input.day);
      teammates.push({
        personId: memberId,
        name: input.nameById[memberId] ?? memberId,
        look: memberProj.look,
        level: memberProj.view.level,
        attackedBoss,
      });
    }
  }

  const participated = dmgByMember.has(input.personId);
  const bonus = familyBossBonusProgress(input.events, input.personId, input.day);
  const attemptsToday = familyBossAttemptsToday(input.events, input.personId, input.day);
  const attemptsLeft = Math.max(0, bonus.totalLimit - attemptsToday);

  const playerStage = Math.max(1, Math.min(500, stageOf(input.events, input.personId)));
  const baseGold = goldWin(playerStage);
  const milestone50Gold = Math.max(25, Math.round(baseGold * 1.2));
  const winGold = Math.max(60, Math.round(baseGold * 2.5));
  const participationGold = Math.max(10, Math.round(baseGold * 0.65));

  const dow = dayOfWeekValue(input.day);
  const daysLeftInWeek = Math.max(0, 7 - dow);
  if (defeated) {
    winClaimedWeeks.add(week.periodKey);
  }

  return {
    weekKey: week.periodKey,
    weekStart: week.start,
    weekEnd: week.end,
    daysLeftInWeek,
    boss,
    maxHp,
    damageDealt: totalDamage,
    remainingHp,
    hpPercent,
    dealtPercent,
    defeated,
    halfReached,
    contributors,
    totalHits,
    recentLog,
    attemptsToday,
    attemptLimit: bonus.totalLimit,
    attemptsLeft,
    bonus,
    participated,
    teammates,
    teamBonusPct: Math.min(25, teammates.length * 5),
    milestone50Claimed,
    canClaim50: halfReached && participated && !milestone50Claimed,
    milestone50Gold,
    winClaimed,
    canClaimWin: defeated && participated && !winClaimed,
    winLoot,
    winGold,
    winKeys: 2,
    participationGold,
    defeatedWeeksCount: winClaimedWeeks.size,
  };
  });
}
