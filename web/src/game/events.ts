import { isQualifyingSet, projectMember, type LookChoice } from "../engine";
import { livingEntries } from "../engine/entries";
import { memoFrozen } from "../engine/memo";
import { rosterOf } from "../engine/roster";
import type { GameEvent, PersonId } from "../engine/types";
import {
  NORDSTERN_UNIQUE_ID,
  WINTER_2026,
  WINTER_DAILY_RUN_LIMIT,
  WINTER_RAIN_KEY_GOAL_ID,
  WINTER_TREE_GOAL_ID,
  WINTER_WIN_STARS,
  acceptedWinterRuns,
  isEventActive,
  winterPeriodKeyFor,
  winterYearFor,
} from "./events-constants";
import { goldWin } from "./hero";
import { wonStage } from "./idle";
import { activeMarketListings, inventory } from "./worn";

export * from "./events-constants";

/** Technisches Entwickler-Fundament & aktueller Saison-Katalog (z. B. Winter-Event). */

export type WinterSurpriseKind = "kakao" | "schneeball" | "schneemann";

export type WinterTreeContributor = {
  readonly personId: PersonId;
  readonly name: string;
  readonly look: LookChoice | null;
  readonly level: number;
  readonly stars: number;
  readonly sportSets: number;
  readonly winterWins: number;
  readonly sharePercent: number;
};

export type WinterTreeProgress = {
  readonly active: boolean;
  readonly stars: number;
  readonly target: number;
  readonly thresholds: readonly [number, number, number, number];
  readonly stage: 0 | 1 | 2 | 3 | 4;
  readonly sportSets: number;
  readonly winterWins: number;
  readonly claimed: boolean;
  readonly giftWindowOpen: boolean;
  readonly daysUntilGift: number;
  readonly runsToday: number;
  readonly runsLeft: number;
  readonly runLimit: number;
  readonly rainKeyClaimedToday: boolean;
  readonly canClaim: boolean;
  readonly ownsNordstern: boolean;
  readonly keyReward: 2;
  readonly goldReward: number;
  readonly contributors: readonly WinterTreeContributor[];
};

export function isWinterGiftWindow(berlinDay: string): boolean {
  const yearNum = Number(berlinDay.slice(0, 4));
  if (!Number.isInteger(yearNum) || yearNum < 2026) {
    return false;
  }
  const y = berlinDay.slice(0, 4);
  return berlinDay >= `${y}-12-24` && berlinDay <= `${y}-12-26`;
}

export function daysUntilWinterGift(berlinDay: string): number {
  const giftStart = `${winterYearFor(berlinDay)}-12-24`;
  if (berlinDay >= giftStart) {
    return 0;
  }
  const openMs = Date.parse(`${giftStart}T00:00:00Z`);
  const dayMs = Date.parse(`${berlinDay}T00:00:00Z`);
  if (!Number.isFinite(openMs) || !Number.isFinite(dayMs)) {
    return 0;
  }
  return Math.max(0, Math.round((openMs - dayMs) / 86_400_000));
}

export function winterRunsToday(events: readonly GameEvent[], personId: PersonId, berlinDay: string): number {
  let count = 0;
  for (const event of acceptedWinterRuns(events, personId)) {
    if (event.localDate === berlinDay) {
      count += 1;
    }
  }
  return count;
}

export function winterRunsLeftToday(events: readonly GameEvent[], personId: PersonId, berlinDay: string): number {
  return Math.max(0, WINTER_DAILY_RUN_LIMIT - winterRunsToday(events, personId, berlinDay));
}

export function winterRainKeyClaimedToday(events: readonly GameEvent[], personId: PersonId, berlinDay: string): boolean {
  return events.some(
    (event) =>
      event.personId === personId &&
      event.payload.type === "GoalClaimed" &&
      event.payload.goalId === WINTER_RAIN_KEY_GOAL_ID &&
      event.payload.periodKey === berlinDay,
  );
}

const WINTER_SURPRISES: readonly WinterSurpriseKind[] = ["kakao", "schneeball", "schneemann"];

export function winterSurpriseForSeed(seed: number): WinterSurpriseKind {
  return WINTER_SURPRISES[Math.abs(seed) % WINTER_SURPRISES.length] ?? "kakao";
}

export const WINTER_BASE_GOLD_SHARE = 0.25;
export const WINTER_GIFT_GOLD_PCT = 5;
export const WINTER_BONUS_GOLD_PCT = 25;

export function winterRainGold(input: {
  stage: number;
  baseWinGold: number;
  tappedGifts: number;
  goldJackpot: boolean;
  goldenSnowman: boolean;
}): number {
  const x = Math.max(0, input.stage - 1);
  const maxCap = Math.ceil(220 * (1 + 0.035 * x + 0.00095 * x * x));
  const base = Math.max(4, Math.round(input.baseWinGold * WINTER_BASE_GOLD_SHARE));
  const bonusPct =
    Math.max(0, input.tappedGifts) * WINTER_GIFT_GOLD_PCT +
    (input.goldJackpot ? WINTER_BONUS_GOLD_PCT : 0) +
    (input.goldenSnowman ? WINTER_BONUS_GOLD_PCT : 0);
  const mult = 1 + bonusPct / 100;
  return Math.min(maxCap, Math.max(base, Math.round(base * mult)));
}

/** Skaliert die Event-Gegnerstufe fair auf den aktuellen Helden-Fortschritt, ohne die Story-Etappe zu verändern. */
export function winterEventStage(events: readonly GameEvent[], personId: PersonId): number {
  return Math.max(1, Math.min(500, wonStage(events, personId) || 1));
}

export function ownsNordsternCap(events: readonly GameEvent[], personId: PersonId): boolean {
  if (inventory(events, personId).some((item) => item.uniqueId === NORDSTERN_UNIQUE_ID)) {
    return true;
  }
  return activeMarketListings(events).some(
    (listing) => listing.sellerId === personId && listing.item.uniqueId === NORDSTERN_UNIQUE_ID,
  );
}

const winterTreeCache = new WeakMap<readonly GameEvent[], Map<string, WinterTreeProgress>>();

/**
 * Gemeinsamer Familien-Weihnachtsbaum: jeder lebende Trainingssatz im Event-Zeitraum (bis einschl. `berlinDay`) bringt 1★,
 * jede gewonnene Geschenkejagd bringt 2★. Skaliert linear mit der aktiven Mitgliederzahl.
 */
export function winterTreeProgress(
  events: readonly GameEvent[],
  personId: PersonId,
  berlinDay: string,
): WinterTreeProgress {
  return memoFrozen(winterTreeCache, events, `${personId}|${berlinDay}`, () => {
    const year = winterYearFor(berlinDay);
    const startDate = `${year}-12-01`;
    const endDate = `${year}-12-26`;
    const periodKey = winterPeriodKeyFor(berlinDay);
    const active = isEventActive(WINTER_2026, berlinDay);
    const members = rosterOf(events).filter((member) => !member.archived);
    const activeIds = new Set(members.map((member) => member.id));
    const memberCount = Math.max(1, members.length);
    const thresholds: readonly [number, number, number, number] = [
      memberCount * 35,
      memberCount * 75,
      memberCount * 120,
      memberCount * 165,
    ];
    let sportSets = 0;
    const sportByMember = new Map<PersonId, number>();
    for (const member of members) {
      let memberSport = 0;
      for (const entry of livingEntries(events, member.id, berlinDay)) {
        if (
          entry.localDate >= startDate &&
          entry.localDate <= endDate &&
          entry.localDate <= berlinDay &&
          isQualifyingSet(entry.exercise, entry.amount)
        ) {
          sportSets += 1;
          memberSport += 1;
        }
      }
      if (memberSport > 0) {
        sportByMember.set(member.id, memberSport);
      }
    }
    let winterWins = 0;
    const winsByMember = new Map<PersonId, number>();
    for (const event of acceptedWinterRuns(events)) {
      if (
        event.payload.type === "MissionCompleted" &&
        event.payload.won &&
        event.localDate >= startDate &&
        event.localDate <= endDate &&
        event.localDate <= berlinDay &&
        activeIds.has(event.personId)
      ) {
        winterWins += 1;
        winsByMember.set(event.personId, (winsByMember.get(event.personId) ?? 0) + 1);
      }
    }
    let claimed = false;
    for (const event of events) {
      if (
        event.personId === personId &&
        event.payload.type === "GoalClaimed" &&
        event.payload.goalId === WINTER_TREE_GOAL_ID &&
        event.payload.periodKey === periodKey
      ) {
        claimed = true;
      }
    }
    const stars = sportSets + winterWins * WINTER_WIN_STARS;
    const contributors: WinterTreeContributor[] = members
      .map((member) => {
        const memberSport = sportByMember.get(member.id) ?? 0;
        const memberWins = winsByMember.get(member.id) ?? 0;
        const memberStars = memberSport + memberWins * WINTER_WIN_STARS;
        const proj = projectMember(member.id, events, berlinDay);
        return {
          personId: member.id,
          name: member.name,
          look: proj.look,
          level: proj.view.level,
          stars: memberStars,
          sportSets: memberSport,
          winterWins: memberWins,
          sharePercent: stars > 0 ? Math.round((memberStars / stars) * 100) : 0,
        };
      })
      .sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));
    let stage: 0 | 1 | 2 | 3 | 4 = 0;
    if (stars >= thresholds[3]) stage = 4;
    else if (stars >= thresholds[2]) stage = 3;
    else if (stars >= thresholds[1]) stage = 2;
    else if (stars >= thresholds[0]) stage = 1;
    const playStage = winterEventStage(events, personId);
    const giftWindowOpen = isWinterGiftWindow(berlinDay);
    const daysUntilGift = daysUntilWinterGift(berlinDay);
    const runsToday = winterRunsToday(events, personId, berlinDay);
    const runsLeft = Math.max(0, WINTER_DAILY_RUN_LIMIT - runsToday);
    const rainKeyClaimedToday = winterRainKeyClaimedToday(events, personId, berlinDay);
    return {
      active,
      stars,
      target: thresholds[3],
      thresholds,
      stage,
      sportSets,
      winterWins,
      claimed,
      giftWindowOpen,
      daysUntilGift,
      runsToday,
      runsLeft,
      runLimit: WINTER_DAILY_RUN_LIMIT,
      rainKeyClaimedToday,
      canClaim: active && stage >= 4 && !claimed && giftWindowOpen,
      ownsNordstern: ownsNordsternCap(events, personId),
      keyReward: 2,
      goldReward: Math.max(80, Math.round(goldWin(playStage) * 2.5)),
      contributors,
    };
  });
}
