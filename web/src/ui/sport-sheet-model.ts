import { displayXp, isQualifyingSet, livingEntries, preview, type Exercise, type GameEvent, type PersonId } from "../engine";
import { DAILY_KEY_JOG_MINUTES, computeDaySportKeys, dayKeyProgress } from "../game/project-game";
import { interpretCapture, parseAmount } from "./capture";
import { WALK_MIN_MINUTES, type RunMode } from "./run-mode";

export type CaptureLivePreview = {
  readonly xp: number;
  readonly levelUp: number | null;
  readonly keysGain: number;
  readonly setProgress: number | null;
  readonly jogKeyProgress: { readonly currentMinutes: number; readonly targetMinutes: number } | null;
  readonly jogMinHint: boolean;
  readonly walkEquivalentMinutes: number | null;
  readonly walkMinHint: boolean;
  readonly keyExerciseProgress: number | null;
};

/**
 * Berechnet die Live-Vorschau beim Sätze-Erfassen exakt nach denselben Regeln wie die Projektion (`isQualifyingSet` + `dayKeyProgress`).
 */
export function computeCapturePreview(input: {
  readonly events: readonly GameEvent[];
  readonly person: PersonId;
  readonly exercise: Exercise;
  readonly amountText: string;
  readonly day: string;
  readonly nowMs: number;
  readonly runMode?: RunMode;
}): CaptureLivePreview | null {
  if (input.amountText.trim().length === 0) {
    return null;
  }
  const isWalk = input.exercise === "JOG" && input.runMode === "walk";
  if (isWalk) {
    const walkMin = parseAmount("JOG", input.amountText);
    if (walkMin !== null && walkMin > 0 && walkMin < WALK_MIN_MINUTES) {
      return {
        xp: 0,
        levelUp: null,
        keysGain: 0,
        setProgress: null,
        jogKeyProgress: null,
        jogMinHint: false,
        walkEquivalentMinutes: null,
        walkMinHint: true,
        keyExerciseProgress: null,
      };
    }
  }
  const parsed = interpretCapture(input.exercise, input.amountText, false, true, input.nowMs, input.runMode ?? "jog");
  if (!parsed.ok) {
    return null;
  }
  const delta = preview(input.events, input.person, input.exercise, parsed.amount, input.day, input.day);
  const beforeKeys = dayKeyProgress(input.events, input.person, input.day);
  const todayQualifying = livingEntries(input.events, input.person, input.day).filter(
    (entry) => entry.localDate === input.day && isQualifyingSet(entry.exercise, entry.amount),
  );
  const qualifies = isQualifyingSet(input.exercise, parsed.amount);
  const nextEntries = qualifies
    ? [...todayQualifying, { exercise: input.exercise, amount: parsed.amount }]
    : todayQualifying;
  const nextKeys = computeDaySportKeys(nextEntries);
  const keysGain = Math.max(0, nextKeys.earnedToday - beforeKeys.earnedToday);
  const setsForThis = todayQualifying.filter((entry) => entry.exercise === input.exercise).length;
  const nextSetsForThis = qualifies ? setsForThis + 1 : setsForThis;
  const isJog = input.exercise === "JOG";
  const jogCompletedBefore = beforeKeys.setsByExercise.JOG >= 3 || beforeKeys.jogMinutes >= DAILY_KEY_JOG_MINUTES;
  const jogCompletedAfter = nextKeys.setsByExercise.JOG >= 3 || nextKeys.jogMinutes >= DAILY_KEY_JOG_MINUTES;
  return {
    xp: displayXp(delta.xpTenths),
    levelUp: delta.levelAfter > delta.levelBefore ? delta.levelAfter : null,
    keysGain,
    setProgress: !isJog && qualifies && nextSetsForThis < 3 && beforeKeys.earnedToday < 2 ? nextSetsForThis : null,
    jogKeyProgress:
      isJog && qualifies && keysGain === 0 && !jogCompletedAfter && beforeKeys.earnedToday < 2
        ? { currentMinutes: nextKeys.jogMinutes, targetMinutes: DAILY_KEY_JOG_MINUTES }
        : null,
    jogMinHint: isJog && !isWalk && !qualifies && parsed.amount > 0 && beforeKeys.earnedToday < 2 && !jogCompletedBefore,
    walkEquivalentMinutes: isWalk ? parsed.amount : null,
    walkMinHint: false,
    keyExerciseProgress:
      qualifies &&
      keysGain === 0 &&
      beforeKeys.earnedToday === 1 &&
      nextKeys.exercisesWith3Sets > beforeKeys.exercisesWith3Sets &&
      nextKeys.exercisesWith3Sets < 3
        ? nextKeys.exercisesWith3Sets
        : null,
  };
}
