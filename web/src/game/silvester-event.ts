import { envelopeAccepted, isQualifyingSet, projectMember, type LookChoice } from "../engine";
import { livingEntries } from "../engine/entries";
import { eventsForPerson, memoFrozen } from "../engine/memo";
import { rosterOf } from "../engine/roster";
import type { GameEvent, PersonId } from "../engine/types";
import { settleCharms, type OwnedCharm } from "./charms";
import {
  SILVESTER_2026,
  SILVESTER_FIREWORKS_GOAL_ID,
  SILVESTER_ORACLE_GOAL_ID,
  SILVESTER_ROCKET_MISSION_ID,
  silvesterAnchorYearFor,
} from "./events";
import { goldCap, goldWin } from "./hero";
import { wonStage } from "./idle";

export {
  SILVESTER_FIREWORKS_GOAL_ID,
  SILVESTER_ORACLE_GOAL_ID,
  SILVESTER_ROCKET_MISSION_ID,
  silvesterAnchorYearFor,
};

export const SILVESTER_DAILY_ROCKET_LIMIT = 3;
export const SILVESTER_SPORT_SPARKS = 2;
export const SILVESTER_ROCKET_RUN_SPARKS = 3;

export function isSilvesterActive(berlinDay: string): boolean {
  return SILVESTER_2026.enabled && silvesterAnchorYearFor(berlinDay) !== null;
}

export function isNewYearDay(berlinDay: string): boolean {
  const year = Number(berlinDay.slice(0, 4));
  return Number.isInteger(year) && year >= 2027 && berlinDay.slice(4) === "-01-01";
}

function effectiveAnchorYear(berlinDay: string): number {
  const direct = silvesterAnchorYearFor(berlinDay);
  if (direct !== null) {
    return direct;
  }
  const year = Number(berlinDay.slice(0, 4));
  if (!Number.isInteger(year) || year < 2026) {
    return 2026;
  }
  return berlinDay.slice(4) <= "-01-15" && year >= 2027 ? year - 1 : year;
}

export function silvesterPeriodKeyFor(berlinDay: string): string {
  return `${effectiveAnchorYear(berlinDay)}-12-31`;
}

export function silvesterSourceFor(berlinDay: string): string {
  return `silvester-${effectiveAnchorYear(berlinDay)}`;
}

export function silvesterNewYearFor(berlinDay: string): number {
  return effectiveAnchorYear(berlinDay) + 1;
}

export function silvesterDateRange(anchorYear: number): { readonly start: string; readonly end: string } {
  return {
    start: `${anchorYear}-12-31`,
    end: `${anchorYear + 1}-01-01`,
  };
}

export function silvesterEventStage(events: readonly GameEvent[], personId: PersonId): number {
  return Math.max(1, Math.min(500, wonStage(events, personId) || 1));
}

function compareEventTimeId(left: GameEvent, right: GameEvent): number {
  const lt = Date.parse(left.createdAt);
  const rt = Date.parse(right.createdAt);
  if (Number.isFinite(lt) && Number.isFinite(rt) && lt !== rt) {
    return lt - rt;
  }
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

/**
 * Akzeptierte Raketen-Läufe (Multi-Geräte-sicher):
 * dedupliziert nach `event.id`, chronologisch sortiert und je `(personId, localDate)` auf max. 3 Läufe gedeckelt.
 */
export function acceptedSilvesterRuns(events: readonly GameEvent[], personId?: PersonId): readonly GameEvent[] {
  const seen = new Set<string>();
  const raw: GameEvent[] = [];
  for (const event of events) {
    if (
      event.payload.type !== "MissionCompleted" ||
      event.payload.missionId !== SILVESTER_ROCKET_MISSION_ID ||
      event.payload.won !== true ||
      silvesterAnchorYearFor(event.localDate) === null ||
      seen.has(event.id) ||
      (personId !== undefined && event.personId !== personId) ||
      !envelopeAccepted(event)
    ) {
      continue;
    }
    seen.add(event.id);
    raw.push(event);
  }
  raw.sort(compareEventTimeId);
  const perDay = new Map<string, number>();
  const accepted: GameEvent[] = [];
  for (const event of raw) {
    const key = `${event.personId}|${event.localDate}`;
    const used = perDay.get(key) ?? 0;
    if (used >= SILVESTER_DAILY_ROCKET_LIMIT) {
      continue;
    }
    perDay.set(key, used + 1);
    accepted.push(event);
  }
  return accepted;
}

export function silvesterRunsToday(events: readonly GameEvent[], personId: PersonId, berlinDay: string): number {
  let count = 0;
  for (const event of acceptedSilvesterRuns(events, personId)) {
    if (event.localDate === berlinDay) {
      count += 1;
    }
  }
  return count;
}

export function silvesterRocketGold(input: {
  readonly stage: number;
  readonly baseWinGold: number;
  readonly perfectCount: number;
  readonly goodCount: number;
  readonly puffCount: number;
  readonly goldBonusHit: boolean;
}): number {
  const maxCap = goldCap(input.stage);
  const base = Math.max(5, Math.round(input.baseWinGold * 0.2));
  const bonusPct =
    Math.max(0, input.perfectCount) * 15 +
    Math.max(0, input.goodCount) * 8 +
    Math.max(0, input.puffCount) * 3 +
    (input.goldBonusHit ? 25 : 0);
  const mult = 1 + bonusPct / 100;
  return Math.min(maxCap, Math.max(base, Math.round(base * mult)));
}

export type RocketTimingHit = "perfect" | "good" | "puff";

export type RocketSpec = {
  readonly id: number;
  readonly color: string;
  readonly accent: string;
  readonly speedPctPerSec: number;
  readonly isGoldFinale: boolean;
  readonly lanePct: number;
};

const ROCKET_PALETTES: readonly { readonly color: string; readonly accent: string }[] = [
  { color: "#ff5a79", accent: "#ffd166" },
  { color: "#4ea8ff", accent: "#b8e8ff" },
  { color: "#7bd34f", accent: "#e4ff8f" },
  { color: "#b37bff", accent: "#ffd4ff" },
  { color: "#ff8c42", accent: "#fff0a8" },
];

const ROCKET_LANES: readonly number[] = [24, 72, 38, 78, 28, 50];
const ROCKET_SPEEDS: readonly number[] = [38, 44, 41, 47, 44, 42];

export function buildRocketSequence(seed: number): readonly RocketSpec[] {
  const safeSeed = Number.isFinite(seed) ? Math.abs(Math.trunc(seed)) : 0;
  const out: RocketSpec[] = [];
  for (let i = 0; i < 6; i += 1) {
    const isGoldFinale = i === 5;
    const pal = ROCKET_PALETTES[(safeSeed + i) % ROCKET_PALETTES.length] ?? ROCKET_PALETTES[0];
    const jitter = ((safeSeed >> (i * 2)) % 5) - 2;
    out.push({
      id: i + 1,
      color: isGoldFinale ? "#ffd859" : pal.color,
      accent: isGoldFinale ? "#fff9d6" : pal.accent,
      speedPctPerSec: Math.max(34, (ROCKET_SPEEDS[i] ?? 42) + jitter),
      isGoldFinale,
      lanePct: ROCKET_LANES[i] ?? 50,
    });
  }
  return out;
}

export function evaluateRocketTiming(altitudePct: number): RocketTimingHit {
  if (altitudePct >= 64 && altitudePct <= 86) {
    return "perfect";
  }
  if ((altitudePct >= 48 && altitudePct < 64) || (altitudePct > 86 && altitudePct <= 96)) {
    return "good";
  }
  return "puff";
}

export type SilvesterContributor = {
  readonly personId: PersonId;
  readonly name: string;
  readonly look: LookChoice | null;
  readonly level: number;
  readonly sparks: number;
  readonly sportSets: number;
  readonly rocketRuns: number;
  readonly sharePercent: number;
};

export type SilvesterProgress = {
  readonly active: boolean;
  readonly anchorYear: number;
  readonly newYear: number;
  readonly periodKey: string;
  readonly source: string;
  readonly sparks: number;
  readonly target: number;
  readonly thresholds: readonly [number, number, number];
  readonly stage: 0 | 1 | 2 | 3;
  readonly sportSets: number;
  readonly rocketRuns: number;
  readonly runsToday: number;
  readonly runsLeft: number;
  readonly runLimit: number;
  readonly fireworksClaimed: boolean;
  readonly canClaimFireworks: boolean;
  readonly fireworksGoldReward: number;
  readonly fireworksKeyReward: 1;
  readonly hasQualifiedSport: boolean;
  readonly oracleWindowOpen: boolean;
  readonly oracleAwarded: OwnedCharm | null;
  readonly oracleGoalClaimed: boolean;
  readonly canPourOracle: boolean;
  readonly oracleGoldReward: number;
  readonly oracleKeyReward: 1;
  readonly contributors: readonly SilvesterContributor[];
};

const silvesterCache = new WeakMap<readonly GameEvent[], Map<string, SilvesterProgress>>();

export function silvesterProgress(
  events: readonly GameEvent[],
  personId: PersonId,
  berlinDay: string,
): SilvesterProgress {
  return memoFrozen(silvesterCache, events, `${personId}|${berlinDay}`, () => {
    const active = isSilvesterActive(berlinDay);
    const anchorYear = effectiveAnchorYear(berlinDay);
    const newYear = anchorYear + 1;
    const { start, end } = silvesterDateRange(anchorYear);
    const periodKey = `${anchorYear}-12-31`;
    const source = `silvester-${anchorYear}`;
    const upper = berlinDay < end ? berlinDay : end;

    const members = rosterOf(events).filter((member) => !member.archived);
    const activeIds = new Set(members.map((member) => member.id));
    const memberCount = Math.max(1, members.length);
    const thresholds: readonly [number, number, number] = [
      memberCount * 6,
      memberCount * 12,
      memberCount * 18,
    ];

    let sportSets = 0;
    const sportByMember = new Map<PersonId, number>();
    for (const member of members) {
      let count = 0;
      for (const entry of livingEntries(events, member.id, upper)) {
        if (entry.localDate >= start && entry.localDate <= upper && isQualifyingSet(entry.exercise, entry.amount)) {
          count += 1;
        }
      }
      sportSets += count;
      if (count > 0) {
        sportByMember.set(member.id, count);
      }
    }

    let hasQualifiedSport = (sportByMember.get(personId) ?? 0) > 0;
    if (!hasQualifiedSport && !activeIds.has(personId)) {
      for (const entry of livingEntries(events, personId, upper)) {
        if (entry.localDate >= start && entry.localDate <= upper && isQualifyingSet(entry.exercise, entry.amount)) {
          hasQualifiedSport = true;
          break;
        }
      }
    }

    let rocketRuns = 0;
    let runsToday = 0;
    const runsByMember = new Map<PersonId, number>();
    for (const event of acceptedSilvesterRuns(events)) {
      if (event.personId === personId && event.localDate === berlinDay) {
        runsToday += 1;
      }
      if (event.localDate >= start && event.localDate <= upper && activeIds.has(event.personId)) {
        rocketRuns += 1;
        runsByMember.set(event.personId, (runsByMember.get(event.personId) ?? 0) + 1);
      }
    }

    let fireworksClaimed = false;
    let oracleGoalClaimed = false;
    for (const event of eventsForPerson(events, personId)) {
      if (event.payload.type !== "GoalClaimed" || event.payload.periodKey !== periodKey || !envelopeAccepted(event)) {
        continue;
      }
      if (event.payload.goalId === SILVESTER_FIREWORKS_GOAL_ID) {
        fireworksClaimed = true;
      } else if (event.payload.goalId === SILVESTER_ORACLE_GOAL_ID) {
        oracleGoalClaimed = true;
      }
    }

    const sparks = sportSets * SILVESTER_SPORT_SPARKS + rocketRuns * SILVESTER_ROCKET_RUN_SPARKS;
    const contributors: SilvesterContributor[] = members
      .map((member) => {
        const mSport = sportByMember.get(member.id) ?? 0;
        const mRuns = runsByMember.get(member.id) ?? 0;
        const mSparks = mSport * SILVESTER_SPORT_SPARKS + mRuns * SILVESTER_ROCKET_RUN_SPARKS;
        const proj = projectMember(member.id, events, berlinDay);
        return {
          personId: member.id,
          name: member.name,
          look: proj.look,
          level: proj.view.level,
          sparks: mSparks,
          sportSets: mSport,
          rocketRuns: mRuns,
          sharePercent: sparks > 0 ? Math.round((mSparks / sparks) * 100) : 0,
        };
      })
      .sort((a, b) => b.sparks - a.sparks || a.name.localeCompare(b.name));

    let stage: 0 | 1 | 2 | 3 = 0;
    if (sparks >= thresholds[2]) stage = 3;
    else if (sparks >= thresholds[1]) stage = 2;
    else if (sparks >= thresholds[0]) stage = 1;

    const runsLeft = Math.max(0, SILVESTER_DAILY_ROCKET_LIMIT - runsToday);
    const playStage = silvesterEventStage(events, personId);
    const settledCharms = settleCharms(events, personId);
    const oracleAwarded = settledCharms.awardedSources.get(source) ?? null;
    const oracleWindowOpen = active && isNewYearDay(berlinDay);

    return {
      active,
      anchorYear,
      newYear,
      periodKey,
      source,
      sparks,
      target: thresholds[2],
      thresholds,
      stage,
      sportSets,
      rocketRuns,
      runsToday,
      runsLeft,
      runLimit: SILVESTER_DAILY_ROCKET_LIMIT,
      fireworksClaimed,
      canClaimFireworks: active && stage >= 3 && !fireworksClaimed,
      fireworksGoldReward: Math.max(60, Math.round(goldWin(playStage) * 1.8)),
      fireworksKeyReward: 1,
      hasQualifiedSport,
      oracleWindowOpen,
      oracleAwarded,
      oracleGoalClaimed,
      canPourOracle: active && oracleWindowOpen && hasQualifiedSport && oracleAwarded === null && !oracleGoalClaimed,
      oracleGoldReward: Math.max(50, Math.round(goldWin(playStage) * 1.5)),
      oracleKeyReward: 1,
      contributors,
    };
  });
}
