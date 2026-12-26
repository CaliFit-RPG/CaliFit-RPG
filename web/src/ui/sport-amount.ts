import { EXERCISES, roundJogMinutes, type Exercise } from "../engine";
import { WALK_HARD_MAX_MINUTES, formatWalk, type RunMode } from "./run-mode";

/** Plus-Stufen. Plank in Sekunden, Joggen in Minuten, die anderen in Wiederholungen. */
export const ADD_STEPS: { readonly [E in Exercise]: readonly number[] } = {
  PUSHUP: [5, 10, 20],
  SQUAT: [5, 10, 20],
  SITUP: [5, 10, 20],
  PLANK: [10, 30, 60],
  JOG: [5, 10, 15],
};

export function formatQuick(exercise: Exercise, amount: number): string {
  if (exercise === "PLANK") {
    return formatPlank(amount);
  }
  if (exercise === "JOG") {
    return formatJog(amount);
  }
  return String(amount);
}

/** Joggen: ganze Minuten als `Xm`, mit Sekunden als `m:ss`. */
export function formatJog(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return "0m";
  }
  const totalSec = Math.max(0, Math.round(minutes * 60));
  const wholeMin = Math.trunc(totalSec / 60);
  const restSec = totalSec % 60;
  if (restSec === 0) {
    return `${wholeMin}m`;
  }
  return `${wholeMin}:${String(restSec).padStart(2, "0")}`;
}

export function formatPlank(seconds: number): string {
  const safe = Math.max(0, Math.trunc(seconds));
  const minutes = Math.trunc(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

/** Sichtbarer Text der Plus-Stufe. Plank sagt Sekunden oder Minuten, Joggen Minuten/Sekunden, der Rest nur die Zahl. */
export function addLabel(exercise: Exercise, delta: number): string {
  if (exercise === "PLANK") {
    if (delta >= 60 && delta % 60 === 0) {
      return `+${delta / 60}m`;
    }
    return `+${delta}s`;
  }
  if (exercise === "JOG") {
    const secs = Math.round(delta * 60);
    if (secs % 60 !== 0) {
      return `${secs < 0 ? "−" : "+"}${Math.abs(secs)}s`;
    }
    return `+${formatJog(delta)}`;
  }
  return `+${delta}`;
}

/** Addiert und klemmt auf 0 … hardMax. Ein leeres Feld zählt als null. */
export function addAmount(exercise: Exercise, raw: string, delta: number, runMode: RunMode = "jog"): string {
  if (exercise === "JOG" && runMode === "walk") {
    const next = Math.round(currentAmount("JOG", raw) + delta);
    const capped = Math.min(WALK_HARD_MAX_MINUTES, Math.max(0, next));
    return formatWalk(capped);
  }
  const rawNext = currentAmount(exercise, raw) + delta;
  const next = exercise === "JOG" ? roundJogMinutes(rawNext) : rawNext;
  const capped = Math.min(EXERCISES[exercise].hardMax, Math.max(0, next));
  return formatQuick(exercise, capped);
}

export function resetAmount(exercise: Exercise): string {
  return formatQuick(exercise, 0);
}

export function canAdd(exercise: Exercise, raw: string, runMode: RunMode = "jog"): boolean {
  if (exercise === "JOG" && runMode === "walk") {
    return Math.round(currentAmount("JOG", raw)) < WALK_HARD_MAX_MINUTES;
  }
  if (exercise === "JOG") {
    return Math.round(currentAmount(exercise, raw) * 60) < EXERCISES.JOG.hardMax * 60;
  }
  return currentAmount(exercise, raw) < EXERCISES[exercise].hardMax;
}

export function canSubtract(exercise: Exercise, raw: string, runMode: RunMode = "jog"): boolean {
  if (exercise === "JOG" && runMode === "walk") {
    return Math.round(currentAmount("JOG", raw)) > 0;
  }
  if (exercise === "JOG") {
    return Math.round(currentAmount(exercise, raw) * 60) > 0;
  }
  return currentAmount(exercise, raw) > 0;
}

/** Ein Schritt am Zähler: immer um eins (Plank in Sekunden, Laufen in Minuten, sonst Wiederholungen). */
export function stepAmount(exercise: Exercise, raw: string, direction: -1 | 1, runMode: RunMode = "jog"): string {
  return addAmount(exercise, raw, direction, runMode);
}

function parseClockSeconds(raw: string): number | null {
  const parts = raw.split(":");
  if (parts.length !== 2 || !/^\d+$/.test(parts[0] ?? "") || !/^\d+$/.test(parts[1] ?? "")) {
    return null;
  }
  const minutes = Number(parts[0]);
  const seconds = Number(parts[1]);
  if (minutes < 0 || seconds > 59) {
    return null;
  }
  return minutes * 60 + seconds;
}

function currentAmount(exercise: Exercise, raw: string): number {
  const text = raw.trim();
  if (text.length === 0) {
    return 0;
  }
  if (exercise === "PLANK" && text.includes(":")) {
    return parseClockSeconds(text) ?? 0;
  }
  if (exercise === "JOG") {
    if (text.includes(":")) {
      const totalSec = parseClockSeconds(text);
      return totalSec !== null ? totalSec / 60 : 0;
    }
    const minSec = /^(\d+)\s*m\s*(\d{1,2})\s*s$/i.exec(text);
    if (minSec && minSec[1] !== undefined && minSec[2] !== undefined) {
      const minutes = Number(minSec[1]);
      const seconds = Number(minSec[2]);
      return seconds <= 59 ? (minutes * 60 + seconds) / 60 : 0;
    }
    const secOnly = /^(\d+)\s*s$/i.exec(text);
    if (secOnly && secOnly[1] !== undefined) {
      return Number(secOnly[1]) / 60;
    }
    if (text.endsWith("m")) {
      const bare = text.slice(0, -1).trim();
      return /^\d+$/.test(bare) ? Number(bare) : 0;
    }
  }
  if (!/^\d+$/.test(text)) {
    return 0;
  }
  return Number(text);
}
