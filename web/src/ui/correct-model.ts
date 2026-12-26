import { displayXp, project, type GameEvent, type PersonId } from "../engine";
import { amountAccepted } from "../engine/mechanics";
import { dayStamp, entryLabel, parseAmount, type LivingEntry } from "./capture";
import { correctEvent, voidEvent } from "./journal";
import { formatJog } from "./sport-amount";

const PREVIEW_DEVICE = "7YYYYYYYYYYYYYYYYYYYYYYYYY";

export type CorrectionEffect = {
  readonly xpDelta: number;
  readonly levelBefore: number;
  readonly levelAfter: number;
};

/** Ganze XP aus der Projektion danach minus vorher. Die Engine bleibt unangetastet. */
export function correctionEffect(events: readonly GameEvent[], person: PersonId, day: string, next: GameEvent): CorrectionEffect {
  const before = project(events, day)[person].view;
  const after = project([...events, next], day)[person].view;
  return {
    xpDelta: displayXp(after.lifetimeTenths) - displayXp(before.lifetimeTenths),
    levelBefore: before.level,
    levelAfter: after.level,
  };
}

export function changeEffect(
  events: readonly GameEvent[],
  person: PersonId,
  day: string,
  entry: LivingEntry,
  amount: number,
  nowMs: number,
): CorrectionEffect {
  return correctionEffect(
    events,
    person,
    day,
    correctEvent({ personId: person, deviceId: PREVIEW_DEVICE, targetId: entry.id, amount, exercise: entry.exercise, nowMs }),
  );
}

export function removeEffect(
  events: readonly GameEvent[],
  person: PersonId,
  day: string,
  entry: LivingEntry,
  nowMs: number,
): CorrectionEffect {
  return correctionEffect(events, person, day, voidEvent({ personId: person, deviceId: PREVIEW_DEVICE, targetId: entry.id, nowMs }));
}

export function draftAmount(exercise: LivingEntry["exercise"], raw: string): { ok: true; amount: number } | { ok: false; message: string } {
  const amount = parseAmount(exercise, raw);
  if (amount === null) {
    return { ok: false, message: "Bitte eine Zahl." };
  }
  if (!amountAccepted(exercise, amount)) {
    return { ok: false, message: "Das ist zu viel." };
  }
  return { ok: true, amount };
}

function signed(value: number): string {
  if (value < 0) {
    return `−${Math.abs(value)}`;
  }
  if (value > 0) {
    return `+${value}`;
  }
  return "0";
}

function levelHint(effect: CorrectionEffect): string {
  if (effect.levelAfter < effect.levelBefore) {
    return ` Stufe sinkt auf ${effect.levelAfter}.`;
  }
  return "";
}

function nextAmountText(entry: LivingEntry, amount: number): string {
  if (entry.exercise === "PLANK") {
    const minutes = Math.trunc(amount / 60);
    const seconds = amount % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }
  if (entry.exercise === "JOG") {
    return formatJog(amount);
  }
  return String(amount);
}

export function changeQuestion(entry: LivingEntry, amount: number, effect: CorrectionEffect): string {
  const current = entryLabel(entry.exercise, entry.amount);
  return `${current} vom ${dayStamp(entry.localDate)} auf ${nextAmountText(entry, amount)} ändern? XP ändert sich um ${signed(effect.xpDelta)}.${levelHint(effect)}`;
}

export function removeQuestion(entry: LivingEntry, effect: CorrectionEffect): string {
  const current = entryLabel(entry.exercise, entry.amount);
  return `${current} vom ${dayStamp(entry.localDate)} entfernen? ${signed(effect.xpDelta)} XP.${levelHint(effect)}`;
}
