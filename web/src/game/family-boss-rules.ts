import { isQualifyingSet, livingEntries, roundJogMinutes, type GameEvent, type PersonId } from "../engine";
import { memoFrozen } from "../engine/memo";

export const FAMILY_BOSS_BONUS_SETS = 5;
export const FAMILY_BOSS_BONUS_JOG_MIN = 10;

export type FamilyBossBonusProgress = {
  readonly maxExerciseSets: number;
  readonly jogMinutes: number;
  readonly earned: boolean;
  readonly totalLimit: 1 | 2;
};

function compareBossEvents(left: GameEvent, right: GameEvent): number {
  const lt = Date.parse(left.createdAt);
  const rt = Date.parse(right.createdAt);
  if (Number.isFinite(lt) && Number.isFinite(rt) && lt !== rt) {
    return lt - rt;
  }
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

/** 1 Bonus-Versuch ab 5 qualifizierten Sätzen einer Übung ODER ≥10 qualifizierten Joggen-Minuten heute. */
export function familyBossBonusProgress(events: readonly GameEvent[], personId: PersonId, day: string): FamilyBossBonusProgress {
  const living = livingEntries(events, personId, day).filter(
    (entry) => entry.localDate === day && isQualifyingSet(entry.exercise, entry.amount),
  );
  const byExercise = new Map<string, number>();
  let jogMinutes = 0;
  for (const entry of living) {
    byExercise.set(entry.exercise, (byExercise.get(entry.exercise) ?? 0) + 1);
    if (entry.exercise === "JOG") {
      jogMinutes = roundJogMinutes(jogMinutes + entry.amount);
    }
  }
  let maxExerciseSets = 0;
  for (const count of byExercise.values()) {
    if (count > maxExerciseSets) {
      maxExerciseSets = count;
    }
  }
  const earned = maxExerciseSets >= FAMILY_BOSS_BONUS_SETS || jogMinutes >= FAMILY_BOSS_BONUS_JOG_MIN;
  return {
    maxExerciseSets,
    jogMinutes,
    earned,
    totalLimit: earned ? 2 : 1,
  };
}

const acceptedBossCache = new WeakMap<readonly GameEvent[], Map<string, readonly GameEvent[]>>();

/**
 * Akzeptierte `BossAttacked`-Ereignisse (Multi-Geräte-sicher):
 * dedupliziert nach `event.id`, chronologisch nach `(createdAt, id)` sortiert
 * und strikt auf das jeweilige Tageslimit (1 Basis, 2 mit Sport-Bonus) je `(personId, localDate)` begrenzt.
 */
export function acceptedBossAttacks(events: readonly GameEvent[], personId?: PersonId): readonly GameEvent[] {
  return memoFrozen(acceptedBossCache, events, personId ?? "*", () => {
    const seen = new Set<string>();
    const raw: GameEvent[] = [];
    for (const event of events) {
      if (event.schemaVersion !== 1 || event.payload.type !== "BossAttacked" || seen.has(event.id)) {
        continue;
      }
      if (personId !== undefined && event.personId !== personId) {
        continue;
      }
      seen.add(event.id);
      raw.push(event);
    }
    raw.sort(compareBossEvents);
    const counts = new Map<string, number>();
    const limitCache = new Map<string, 1 | 2>();
    const accepted: GameEvent[] = [];
    for (const event of raw) {
      const key = `${event.personId}|${event.localDate}`;
      const used = counts.get(key) ?? 0;
      let limit: 1 | 2;
      if (used === 0) {
        limit = 1;
      } else {
        let cached = limitCache.get(key);
        if (cached === undefined) {
          cached = familyBossBonusProgress(events, event.personId, event.localDate).totalLimit;
          limitCache.set(key, cached);
        }
        limit = cached;
        if (used >= limit) {
          continue;
        }
      }
      counts.set(key, used + 1);
      accepted.push(event);
    }
    return accepted;
  });
}

export function familyBossAttemptsToday(events: readonly GameEvent[], personId: PersonId, day: string): number {
  let count = 0;
  for (const event of acceptedBossAttacks(events, personId)) {
    if (event.localDate === day) {
      count += 1;
    }
  }
  return count;
}
