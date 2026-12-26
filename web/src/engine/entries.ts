import { amountAccepted, normalizedAmount } from "./mechanics";
import { eventsForPerson, memoFrozen } from "./memo";
import { berlinDate, epochDay } from "./time";
import type { Exercise, GameEvent } from "./types";
import { isUlid } from "./ulid";

export type LivingEntry = {
  readonly id: string;
  readonly exercise: Exercise;
  readonly amount: number;
  readonly localDate: string;
};

/** Dieselbe Frist wie die Engine: 0 bis 7 Berliner Tage nach dem Eintrag. */
export const CORRECTION_DAYS = 7;

function localDateAccepted(localDate: string, createdAt: string): boolean {
  const ms = Date.parse(createdAt);
  if (!Number.isFinite(ms)) {
    return false;
  }
  try {
    const age = epochDay(berlinDate(ms)) - epochDay(localDate);
    return age === 0 || age === 1;
  } catch {
    return false;
  }
}

export function envelopeAccepted(event: GameEvent): boolean {
  return (
    isUlid(event.id) &&
    event.schemaVersion === 1 &&
    event.deviceId.trim() !== "" &&
    localDateAccepted(event.localDate, event.createdAt)
  );
}

function correctionCounts(targetDate: string, createdAt: string): boolean {
  const age = epochDay(berlinDate(Date.parse(createdAt))) - epochDay(targetDate);
  return age >= 0 && age <= CORRECTION_DAYS;
}

const livingCache = new WeakMap<readonly GameEvent[], Map<string, readonly LivingEntry[]>>();

/**
 * Lebende Sätze dieser Person: Streichung und die letzte gültige Korrektur,
 * mit exakt derselben Annahme-, Fenster-, Mengen- und Deduplizierungsregel wie `project.ts` (O(N), memoisiert auf eingefrorenem Snapshot).
 */
export function livingEntries(events: readonly GameEvent[], personId: string, asOf?: string): LivingEntry[] {
  const asOfDay = asOf !== undefined ? epochDay(asOf) : null;
  const cached = memoFrozen(livingCache, events, `${personId}|${asOf ?? "*"}`, () => {
    const seenIds = new Set<string>();
    const voidedByTarget = new Map<string, string[]>();
    const correctionsByTarget = new Map<string, { id: string; createdAt: string; amount: number; unit?: "s" }[]>();
    const logged: { id: string; exercise: Exercise; amount: number; localDate: string }[] = [];

    for (const event of eventsForPerson(events, personId)) {
      const t = event.payload.type;
      if (t !== "ExerciseLogged" && t !== "EntryVoided" && t !== "EntryCorrected") {
        continue;
      }
      if (seenIds.has(event.id) || !envelopeAccepted(event)) {
        continue;
      }
      if (asOfDay !== null && epochDay(event.localDate) > asOfDay) {
        continue;
      }
      if (event.payload.type === "ExerciseLogged") {
        if (event.payload.unit === "s" && event.payload.exercise !== "JOG") {
          continue;
        }
        const amount = normalizedAmount(event.payload.exercise, event.payload.amount, event.payload.unit);
        if (!amountAccepted(event.payload.exercise, amount)) {
          continue;
        }
        seenIds.add(event.id);
        logged.push({
          id: event.id,
          exercise: event.payload.exercise,
          amount,
          localDate: event.localDate,
        });
      } else if (event.payload.type === "EntryVoided") {
        if (!isUlid(event.payload.targetId)) {
          continue;
        }
        seenIds.add(event.id);
        const list = voidedByTarget.get(event.payload.targetId);
        if (list === undefined) {
          voidedByTarget.set(event.payload.targetId, [event.createdAt]);
        } else {
          list.push(event.createdAt);
        }
      } else if (event.payload.type === "EntryCorrected") {
        if (!isUlid(event.payload.targetId)) {
          continue;
        }
        seenIds.add(event.id);
        const list = correctionsByTarget.get(event.payload.targetId);
        const item = { id: event.id, createdAt: event.createdAt, amount: event.payload.amount, unit: event.payload.unit };
        if (list === undefined) {
          correctionsByTarget.set(event.payload.targetId, [item]);
        } else {
          list.push(item);
        }
      }
    }

    const lines: LivingEntry[] = [];
    for (const entry of logged) {
      const voids = voidedByTarget.get(entry.id);
      if (voids !== undefined && voids.some((createdAt) => correctionCounts(entry.localDate, createdAt))) {
        continue;
      }
      let correctionId: string | null = null;
      let amount = entry.amount;
      const corrections = correctionsByTarget.get(entry.id);
      if (corrections !== undefined) {
        for (const other of corrections) {
          if (other.unit === "s" && entry.exercise !== "JOG") {
            continue;
          }
          const normalized = normalizedAmount(entry.exercise, other.amount, other.unit);
          if (!correctionCounts(entry.localDate, other.createdAt) || !amountAccepted(entry.exercise, normalized)) {
            continue;
          }
          if (correctionId === null || other.id > correctionId) {
            correctionId = other.id;
            amount = normalized;
          }
        }
      }
      lines.push({ id: entry.id, exercise: entry.exercise, amount, localDate: entry.localDate });
    }
    return Object.freeze(lines);
  });
  return [...cached];
}
