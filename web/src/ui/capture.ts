import { CORRECTION_DAYS, EXERCISES, displayXp, livingEntries, plusDays, today, type Exercise, type GameEvent, type LivingEntry } from "../engine";
import { amountAccepted } from "../engine/mechanics";
import { epochDay } from "../engine/time";
import {
  WALK_HARD_MAX_MINUTES,
  WALK_MIN_MINUTES,
  WALK_SOFT_MAX_MINUTES,
  walkToRunMinutes,
  type RunMode,
} from "./run-mode";

export { CORRECTION_DAYS, livingEntries, type LivingEntry };

export type CapturePlan =
  | { readonly ok: false; readonly message: string; readonly really: boolean }
  | { readonly ok: true; readonly amount: number; readonly localDate: string };

function amountSoft(exercise: Exercise, amount: number): boolean {
  const spec = EXERCISES[exercise];
  return amount >= spec.softMin && amount <= spec.softMax;
}

function parseClockAmount(raw: string): number | null {
  const parts = raw.split(":");
  if (parts.length !== 2 || parts[1]?.length !== 2) {
    return null;
  }
  if (!/^\d+$/.test(parts[0] ?? "") || !/^\d+$/.test(parts[1])) {
    return null;
  }
  const minutes = Number(parts[0]);
  const seconds = Number(parts[1]);
  if (minutes < 0 || seconds > 59) {
    return null;
  }
  const total = minutes * 60 + seconds;
  return total > 0 ? total : null;
}

export function parseAmount(exercise: Exercise, raw: string): number | null {
  const text = raw.trim();
  if (exercise === "PLANK" && text.includes(":")) {
    return parseClockAmount(text);
  }
  if (exercise === "JOG") {
    if (text.includes(":")) {
      const totalSec = parseClockAmount(text);
      return totalSec !== null ? totalSec / 60 : null;
    }
    const minSec = /^(\d+)\s*m\s*(\d{1,2})\s*s$/i.exec(text);
    if (minSec && minSec[1] !== undefined && minSec[2] !== undefined) {
      const minutes = Number(minSec[1]);
      const seconds = Number(minSec[2]);
      if (seconds > 59) {
        return null;
      }
      const totalSec = minutes * 60 + seconds;
      return totalSec > 0 ? totalSec / 60 : null;
    }
    const secOnly = /^(\d+)\s*s$/i.exec(text);
    if (secOnly && secOnly[1] !== undefined) {
      const totalSec = Number(secOnly[1]);
      return totalSec > 0 ? totalSec / 60 : null;
    }
  }
  const bare = exercise === "JOG" && text.endsWith("m") ? text.slice(0, -1).trim() : text;
  if (bare.length === 0 || !/^\d+$/.test(bare)) {
    return null;
  }
  return Number(bare);
}

/** Eingabeprüfung der Oberfläche. Das Datum kommt aus `today(clock)`. */
export function interpretCapture(
  exercise: Exercise | null,
  raw: string,
  yesterday: boolean,
  confirmed: boolean,
  nowMs: number,
  runMode: RunMode = "jog",
): CapturePlan {
  if (exercise === null) {
    return { ok: false, message: "Tippe eine Übung.", really: false };
  }
  if (exercise === "JOG" && runMode === "walk") {
    const walkMin = parseAmount("JOG", raw);
    if (walkMin === null) {
      return { ok: false, message: "Bitte eine Zahl.", really: false };
    }
    if (walkMin < WALK_MIN_MINUTES) {
      return { ok: false, message: "Spazieren erst ab 10 Min.", really: false };
    }
    if (walkMin > WALK_HARD_MAX_MINUTES) {
      return { ok: false, message: "Das ist zu viel.", really: false };
    }
    if (walkMin > WALK_SOFT_MAX_MINUTES && !confirmed) {
      return { ok: false, message: "Wirklich so lange?", really: true };
    }
    const converted = walkToRunMinutes(walkMin);
    if (!amountAccepted("JOG", converted)) {
      return { ok: false, message: "Das ist zu viel.", really: false };
    }
    const day = today({ now: () => nowMs });
    return { ok: true, amount: converted, localDate: yesterday ? plusDays(day, -1) : day };
  }
  const amount = parseAmount(exercise, raw);
  if (amount === null) {
    return { ok: false, message: "Bitte eine Zahl.", really: false };
  }
  if (!amountAccepted(exercise, amount)) {
    return { ok: false, message: "Das ist zu viel.", really: false };
  }
  if (!amountSoft(exercise, amount) && !confirmed) {
    return {
      ok: false,
      message: amount < EXERCISES[exercise].softMin ? "Wirklich so kurz?" : "Wirklich so viele?",
      really: true,
    };
  }
  const day = today({ now: () => nowMs });
  return { ok: true, amount, localDate: yesterday ? plusDays(day, -1) : day };
}

/** Ganze XP, kaufmännisch aus Zehnteln. */
export function pointsLabel(tenths: number): string {
  return String(displayXp(tenths));
}

export function rewardText(beforeTenths: number, afterTenths: number): string {
  const delta = afterTenths - beforeTenths;
  if (delta > 0) {
    return `${pointsLabel(delta)} XP`;
  }
  if (delta < 0) {
    return "Zurückgenommen.";
  }
  return "Schon notiert.";
}

export function freePoints(level: number, spent: number): number {
  return Math.max(0, level - 1 - spent);
}

export function entryLabel(exercise: Exercise, amount: number): string {
  if (exercise === "PLANK") {
    const minutes = Math.trunc(amount / 60);
    const seconds = amount % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")} Plank`;
  }
  if (exercise === "PUSHUP") {
    return amount === 1 ? "1 Liegestütz" : `${amount} Liegestütze`;
  }
  if (exercise === "SQUAT") {
    return amount === 1 ? "1 Kniebeuge" : `${amount} Kniebeugen`;
  }
  if (exercise === "JOG") {
    const totalSec = Math.max(0, Math.round(amount * 60));
    const restSec = totalSec % 60;
    const mins = Math.trunc(totalSec / 60);
    if (restSec !== 0) {
      return `${mins}:${String(restSec).padStart(2, "0")} Laufen`;
    }
    return mins === 1 ? "1 min Laufen" : `${mins} min Laufen`;
  }
  return amount === 1 ? "1 Sit-up" : `${amount} Sit-ups`;
}

export type EntryLine = { readonly id: string; readonly label: string };

export function entryLines(events: readonly GameEvent[], personId: string, day: string): EntryLine[] {
  return livingEntries(events, personId)
    .filter((entry) => entry.localDate === day)
    .map((entry) => ({ id: entry.id, label: entryLabel(entry.exercise, entry.amount) }));
}

/** Eigene Einträge im Korrekturfenster, neueste oben. */
export function recentEntries(events: readonly GameEvent[], personId: string, day: string): LivingEntry[] {
  const oldest = epochDay(plusDays(day, -CORRECTION_DAYS));
  const newest = epochDay(day);
  return livingEntries(events, personId)
    .filter((entry) => {
      const date = epochDay(entry.localDate);
      return date >= oldest && date <= newest;
    })
    .sort((left, right) => {
      if (left.localDate !== right.localDate) {
        return left.localDate < right.localDate ? 1 : -1;
      }
      return left.id < right.id ? 1 : -1;
    });
}

/** Kalendertag wie im Dialog: 28.11. */
export function dayStamp(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(iso);
  if (!match || match[3] === undefined || match[2] === undefined) {
    return iso;
  }
  return `${Number(match[3])}.${match[2]}.`;
}
