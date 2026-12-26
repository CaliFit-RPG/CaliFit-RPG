import { roundJogMinutes } from "../engine";

export type RunMode = "jog" | "walk";

export const WALK_MIN_MINUTES = 10;
export const WALK_RATIO = 0.5;
export const WALK_SOFT_MAX_MINUTES = 240;
export const WALK_HARD_MAX_MINUTES = 600;
export const WALK_ADD_STEPS: readonly number[] = [10, 15, 30];

/** Rechnet Spazier-Minuten im Verhältnis 2:1 exakt in Laufen-Minuten um. */
export function walkToRunMinutes(walkMinutes: number): number {
  if (!Number.isFinite(walkMinutes) || walkMinutes <= 0) {
    return 0;
  }
  return roundJogMinutes(walkMinutes * WALK_RATIO);
}

/** Formatiert Spazier-Minuten kompakt als `Xm`. */
export function formatWalk(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return "0m";
  }
  return `${Math.max(0, Math.round(minutes))}m`;
}

export function runModeKey(person: string): string {
  return `califit-run-mode-${person}`;
}

export function lastWalkKey(person: string): string {
  return `califit-last-walk-${person}`;
}

export function walkIntroKey(person: string): string {
  return `califit-walk-intro-v1-${person}`;
}

export function readRunMode(person: string): RunMode {
  try {
    return localStorage.getItem(runModeKey(person)) === "walk" ? "walk" : "jog";
  } catch {
    return "jog";
  }
}

export function writeRunMode(person: string, mode: RunMode): void {
  try {
    localStorage.setItem(runModeKey(person), mode);
  } catch {
    // Private Mode / Speicherlimit ignorieren
  }
}

export function readLastWalkAmount(person: string): string | null {
  try {
    const raw = localStorage.getItem(lastWalkKey(person));
    return raw !== null && raw.trim().length > 0 ? raw : null;
  } catch {
    return null;
  }
}

export function writeLastWalkAmount(person: string, formatted: string): void {
  try {
    localStorage.setItem(lastWalkKey(person), formatted);
  } catch {
    // Private Mode / Speicherlimit ignorieren
  }
}

export function readWalkIntroSeen(person: string): boolean {
  try {
    return localStorage.getItem(walkIntroKey(person)) === "1";
  } catch {
    return false;
  }
}

export function writeWalkIntroSeen(person: string): void {
  try {
    localStorage.setItem(walkIntroKey(person), "1");
  } catch {
    // Private Mode / Speicherlimit ignorieren
  }
}

export function clearWalkLocalStorage(person: string | null = null): void {
  try {
    if (person !== null) {
      localStorage.removeItem(runModeKey(person));
      localStorage.removeItem(lastWalkKey(person));
      localStorage.removeItem(walkIntroKey(person));
      return;
    }
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (
        key !== null &&
        (key.startsWith("califit-run-mode-") ||
          key.startsWith("califit-last-walk-") ||
          key.startsWith("califit-walk-intro-v1-"))
      ) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      localStorage.removeItem(key);
    }
  } catch {
    // Private Mode ignorieren
  }
}
