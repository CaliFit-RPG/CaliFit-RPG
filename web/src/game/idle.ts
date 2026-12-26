import type { GameEvent } from "../engine";
import { eventsForPerson, memoFrozen } from "../engine/memo";
import { areaById, areaOfStage } from "./areas";
import { goldScale } from "./hero";

/** Höchstens sieben Tage. Das Relay lässt keine längere Spanne zu. */
export const IDLE_CAP_HOURS = 168;
export const IDLE_GOLD_RATE = 3;
export const MAX_IDLE_GOLD_BONUS = 150;
export const LAUBWACHT_UNIQUE_ID = "laubwacht";
const STAGE_CAP = 500;

export function isRaeuberwaldStage(stage: number): boolean {
  return Number.isFinite(stage) && stage >= 1 && stage <= STAGE_CAP && areaOfStage(stage).id === 1;
}

/** Gemeinsame Obergrenze für IdleCollected.goldDelta (identisch in Client-Parser & Relay-Validator). */
export function idleGoldCap(hours: number): number {
  if (!Number.isFinite(hours) || hours <= 0) {
    return 0;
  }
  return Math.ceil(hours * goldScale(STAGE_CAP) * IDLE_GOLD_RATE * (1 + MAX_IDLE_GOLD_BONUS / 100));
}

const HOUR_MS = 3_600_000;
const WEEK_MS = IDLE_CAP_HOURS * HOUR_MS;

export type IdleOffer = {
  readonly stage: number;
  readonly fromMs: number | null;
  readonly toMs: number;
  readonly hours: number;
  readonly gold: number;
};

const wonStageCache = new WeakMap<readonly GameEvent[], Map<string, number>>();

/** Höchste gewonnene Etappe. Ohne Sieg ist sie 0. */
export function wonStage(events: readonly GameEvent[], personId: string): number {
  return memoFrozen(wonStageCache, events, personId, () => {
    let best = 0;
    for (const event of eventsForPerson(events, personId)) {
      if (
        event.payload.type === "MissionCompleted" &&
        event.payload.won &&
        event.payload.missionId !== "welcome" &&
        event.payload.missionId !== "ring-drop" &&
        !event.payload.missionId.startsWith("event-") &&
        event.payload.stage > best
      ) {
        best = event.payload.stage;
      }
    }
    return best;
  });
}

/**
 * Farm-Etappe. Ohne Wahl das Minimum aus Wand und höchstem Sieg.
 * Mit gültigem Gebiet zusätzlich nicht über dessen letzte Etappe.
 */
export function idleStage(wallStage: number, won: number, areaLast: number | null = null): number {
  if (won < 1 || wallStage < 1) {
    return 0;
  }
  if (areaLast === null) {
    return Math.min(wallStage, won);
  }
  return Math.min(areaLast, won, wallStage);
}

/** Letzte gültige Gebietswahl. Eine unerreichbare Wahl bleibt im Log und ändert nichts. */
export function chosenAreaId(events: readonly GameEvent[], personId: string): number | null {
  const won = wonStage(events, personId);
  const picks = events
    .filter((event) => event.personId === personId && event.payload.type === "IdleAreaChosen")
    .sort((left, right) => {
      const lt = Date.parse(left.createdAt);
      const rt = Date.parse(right.createdAt);
      if (Number.isFinite(lt) && Number.isFinite(rt) && lt !== rt) {
        return lt - rt;
      }
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });
  let chosen: number | null = null;
  for (const event of picks) {
    if (event.payload.type !== "IdleAreaChosen") {
      continue;
    }
    const area = areaById(event.payload.areaId);
    if (area && area.first <= won + 1) {
      chosen = area.id;
    }
  }
  return chosen;
}

/** Gold je Stunde (Grundrate × Goldbonus × ggf. Laubwacht-Verdopplung im Räuberwald), abgerundet. */
export function idleGoldAmount(stage: number, hours: number, goldBonusPercent = 0, uniqueIds?: readonly string[]): number {
  if (!Number.isFinite(stage) || !Number.isFinite(hours) || !Number.isFinite(goldBonusPercent) || stage < 1 || hours <= 0) {
    return 0;
  }
  const safeStage = Math.max(1, Math.min(STAGE_CAP, Math.floor(stage)));
  const capped = Math.min(IDLE_CAP_HOURS, hours);
  const clampedBonus = Math.min(MAX_IDLE_GOLD_BONUS, Math.max(0, goldBonusPercent));
  const uniqueMult = uniqueIds?.includes(LAUBWACHT_UNIQUE_ID) && isRaeuberwaldStage(safeStage) ? 2 : 1;
  const mult = IDLE_GOLD_RATE * (1 + clampedBonus / 100) * uniqueMult;
  return Math.floor(capped * goldScale(safeStage) * mult + 1e-9);
}

/**
 * Beutel seit dem letzten Einsammeln, sonst seit dem ersten Sieg.
 * Gerätezeit in der Zukunft gibt nichts. Die geschriebene Spanne bleibt bei sieben Tagen.
 */
export function idleOffer(
  events: readonly GameEvent[],
  personId: string,
  wallStage: number,
  nowMs: number,
  goldBonusPercent = 0,
  uniqueIds?: readonly string[],
): IdleOffer {
  const won = wonStage(events, personId);
  const chosen = chosenAreaId(events, personId);
  const stage = idleStage(wallStage, won, chosen === null ? null : (areaById(chosen)?.last ?? null));
  const anchor = stage === 0 ? null : anchorMs(events, personId);
  if (anchor === null || nowMs <= anchor) {
    return { stage, fromMs: anchor, toMs: nowMs, hours: 0, gold: 0 };
  }
  const hours = Math.min(IDLE_CAP_HOURS, (nowMs - anchor) / HOUR_MS);
  return { stage, fromMs: anchor, toMs: nowMs, hours, gold: idleGoldAmount(stage, hours, goldBonusPercent, uniqueIds) };
}

/** `fromTs` für das Ereignis. Länger als sieben Tage wird vorne beschnitten, `toTs` bleibt jetzt. */
export function idleSpan(fromMs: number, nowMs: number): { fromMs: number; toMs: number } {
  if (nowMs <= fromMs) {
    return { fromMs, toMs: nowMs };
  }
  return { fromMs: Math.max(fromMs, nowMs - WEEK_MS), toMs: nowMs };
}

function anchorMs(events: readonly GameEvent[], personId: string): number | null {
  let firstWin: { t: number; id: string } | null = null;
  let lastTo: { t: number; id: string } | null = null;
  for (const event of events) {
    if (event.personId !== personId) {
      continue;
    }
    if (
      event.payload.type === "MissionCompleted" &&
      event.payload.won &&
      event.payload.missionId !== "welcome" &&
      event.payload.missionId !== "ring-drop" &&
      !event.payload.missionId.startsWith("event-")
    ) {
      const t = Date.parse(event.createdAt);
      if (!Number.isFinite(t)) {
        continue;
      }
      if (firstWin === null || t < firstWin.t || (t === firstWin.t && event.id < firstWin.id)) {
        firstWin = { t, id: event.id };
      }
    }
    if (event.payload.type === "IdleCollected") {
      const t = Date.parse(event.payload.toTs);
      if (!Number.isFinite(t)) {
        continue;
      }
      if (lastTo === null || t > lastTo.t || (t === lastTo.t && event.id > lastTo.id)) {
        lastTo = { t, id: event.id };
      }
    }
  }
  if (lastTo !== null) {
    return lastTo.t;
  }
  return firstWin === null ? null : firstWin.t;
}
