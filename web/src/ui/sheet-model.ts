import type { DollLook } from "../bilderbuch/colors";
import { personLook } from "../bilderbuch/figure-model";
import {
  ATTRIBUTE_WEIGHTS,
  EXERCISE_ORDER,
  FAMILY_IDS,
  displayXp,
  type Attribute,
  type Exercise,
  type ExerciseRecord,
  type GameEvent,
  type LookChoice,
  type PersonId,
} from "../engine";
import { dollFromChoice } from "./hero-screen-model";
import { livingEntries } from "./capture";
import { xpWholeToReach } from "../engine/mechanics";
import { formatCompact } from "./format";
import { formatJog, formatPlank } from "./sport-amount";

export function sheetDoll(person: PersonId, look: LookChoice | null): DollLook {
  return look === null ? personLook(person) : dollFromChoice(look);
}

/** Ganze XP. Die Rundung steht in der Engine (`displayXp`), nicht noch einmal hier. */
export function xpWhole(tenths: number): number {
  return displayXp(tenths);
}

export type LevelBar = { readonly current: number; readonly span: number };

/** Fortschritt innerhalb des Levels, in ganzen XP. Level 99 hat keine weitere Stufe. */
export function levelXpBar(level: number, lifetimeTenths: number): LevelBar {
  const floor = xpWholeToReach(level);
  const next = level >= 99 ? floor : xpWholeToReach(level + 1);
  const span = Math.max(0, next - floor);
  const into = Math.max(0, xpWhole(lifetimeTenths) - floor);
  return { current: span === 0 ? 0 : Math.min(into, span), span };
}

export function levelXpText(level: number, lifetimeTenths: number): string {
  const bar = levelXpBar(level, lifetimeTenths);
  if (bar.span === 0) {
    const whole = xpWhole(lifetimeTenths);
    return `${whole >= 10_000 ? formatCompact(whole) : whole} XP`;
  }
  const curText = bar.current >= 10_000 ? formatCompact(bar.current) : String(bar.current);
  const spanText = bar.span >= 10_000 ? formatCompact(bar.span) : String(bar.span);
  return `${curText} / ${spanText} XP`;
}

/** Füllung des XP-Balkens. Level 99 bleibt voll; knapp vor Stufenaufstieg maximal 99 %, solange die Schwelle noch nicht erreicht ist. */
export function levelXpPercent(level: number, lifetimeTenths: number): number {
  const bar = levelXpBar(level, lifetimeTenths);
  if (bar.span === 0) {
    return 100;
  }
  if (level < 99 && bar.current >= bar.span && lifetimeTenths < xpWholeToReach(level + 1) * 10) {
    return 99;
  }
  return (100 * bar.current) / bar.span;
}

/** Höhe eines Wochentags im Chart. Ohne XP bleibt ein flacher Sockel. */
export function weekBarHeight(tenths: number, peak: number): number {
  const plinth = 3;
  if (tenths <= 0) {
    return plinth;
  }
  const scale = peak <= 0 ? 0 : tenths / peak;
  return Math.max(plinth + 1, Math.round(scale * 28));
}

/** Sichtbarer Eigenschaftswert: Basis, Form und Punkte, wie die Engine sie schon getrennt hat. */
export function attributeTotal(score: { readonly base: number; readonly form: number; readonly points: number }): number {
  return score.base + score.form + score.points;
}

/** Eine Zeile im Fenster Werte. Dieselben drei Teile wie im aria-label. */
export function attributeBreakdown(score: { readonly base: number; readonly form: number; readonly points: number }): string {
  return `Grundwert ${score.base}, Training ${score.form}, Verteilt ${score.points}`;
}

export function werteLineLabel(abbrev: string, score: { readonly base: number; readonly form: number; readonly points: number }): string {
  return `${abbrev} ${attributeTotal(score)}: ${attributeBreakdown(score)}`;
}

export function attributeAria(
  abbrev: string,
  name: string,
  score: { readonly base: number; readonly form: number; readonly points: number },
): string {
  const total = attributeTotal(score);
  return `${abbrev} ${total}, ${name} ${total}, ${attributeBreakdown(score)}`;
}

/** Übungen, die diese Eigenschaft speisen. Plank liegt auf allen vier. */
export function trainingExercises(attribute: Attribute): readonly Exercise[] {
  return EXERCISE_ORDER.filter((exercise) => ATTRIBUTE_WEIGHTS[exercise][attribute] > 0);
}

/** Plank als m:ss, Joggen mit m, die anderen Bestwerte als Zahl (ab 10 000 kompakt). */
export function recordDayText(exercise: Exercise, bestDay: number): string {
  if (exercise === "PLANK") {
    return formatPlank(bestDay);
  }
  if (exercise === "JOG") {
    return formatJog(bestDay);
  }
  return bestDay >= 10_000 ? formatCompact(bestDay) : String(bestDay);
}

/**
 * Tage mit mindestens einem lebenden Übungseintrag dieser Person.
 * Dieselbe Menge wie `livingEntries`: eine Streichung zählt nur im Korrekturfenster.
 */
export function trainingDayCount(events: readonly GameEvent[], personId: string): number {
  const days = new Set<string>();
  for (const entry of livingEntries(events, personId)) {
    days.add(entry.localDate);
  }
  return days.size;
}

/** Sichtbarer Text neben den Kästchen. Ein Tag bleibt Singular. */
export function trainingDayLabel(days: number): string {
  return days === 1 ? "1 Tag" : `${days} Tage`;
}

/** Höchstens vier abgehakte Kästchen. Null Tage zeigt ein leeres Kästchen. */
export function dayChecks(days: number): readonly boolean[] {
  if (days <= 0) {
    return [false];
  }
  return Array.from({ length: Math.min(days, 4) }, () => true);
}

/** Vier Kästchen je Schild. Eine gerade abgeschlossene Vierergruppe bleibt voll. */
export function shieldFilled(weeksInRow: number): number {
  if (weeksInRow <= 0) {
    return 0;
  }
  const rest = weeksInRow % 4;
  return rest === 0 ? 4 : rest;
}

/** aria der Herkunftszeile. Die Zahl ist das projizierte Grundleben, inkl. Verteidigungs-Beitrag. */
export function lifeOriginLabel(level: number, endurance: number, lifePoints: number, defense?: number): string {
  if (defense !== undefined) {
    return `Leben ${lifePoints}. Stufe ${level} plus Ausdauer ${endurance}, mal 10, plus Verteidigung ${defense} mal 4.`;
  }
  return `Leben ${lifePoints}. Stufe ${level} plus Ausdauer ${endurance}, mal 10.`;
}

export type RecordMedal = "gold" | "silver" | "bronze";

export type RecordRow = {
  readonly personId: PersonId;
  readonly name?: string;
  readonly amount: number;
  readonly place: number;
  readonly medal: RecordMedal | null;
  readonly bar: number;
};

const MEDAL_FOR_PLACE: Readonly<Record<number, RecordMedal>> = { 1: "gold", 2: "silver", 3: "bronze" };

/** Alle aktiven Mitglieder, bester oben, Null unten. Gleichstand teilt den Platz. */
export function recordRanking(
  amounts: Readonly<Record<PersonId, number>>,
  names?: Readonly<Record<PersonId, string>>,
): readonly RecordRow[] {
  const keys = Object.keys(amounts);
  const order = keys.length > 0 ? keys : [...FAMILY_IDS];
  const people = order.map((personId) => ({ personId, amount: Math.max(0, amounts[personId] ?? 0) }));
  const best = people.reduce((peak, row) => Math.max(peak, row.amount), 0);
  const sorted = [...people].sort((a, b) => {
    if ((a.amount <= 0) !== (b.amount <= 0)) {
      return a.amount <= 0 ? 1 : -1;
    }
    if (a.amount !== b.amount) {
      return b.amount - a.amount;
    }
    return order.indexOf(a.personId) - order.indexOf(b.personId);
  });
  return sorted.map((row) => {
    const place = sorted.filter((other) => other.amount > row.amount).length + 1;
    return {
      personId: row.personId,
      name: names?.[row.personId] ?? row.personId,
      amount: row.amount,
      place,
      medal: row.amount > 0 ? (MEDAL_FOR_PLACE[place] ?? null) : null,
      bar: best === 0 ? 0 : Math.round((100 * row.amount) / best),
    };
  });
}

export function familyRecordRows(
  records: Readonly<Record<PersonId, { readonly [E in Exercise]: ExerciseRecord }>>,
  exercise: Exercise,
  names?: Readonly<Record<PersonId, string>>,
): readonly RecordRow[] {
  const amounts: Record<PersonId, number> = {};
  for (const personId of Object.keys(records)) {
    const rec = records[personId];
    if (rec) {
      amounts[personId] = rec[exercise].bestDay;
    }
  }
  return recordRanking(amounts, names);
}

export type SeriesLine = {
  readonly weeksInRow: number;
  readonly longestWeeks: number;
};

/** Zwei Schilde, von links. Ein volles Symbol je vorhandenem Schild, der Rest grau. */
export function shieldMarks(shields: number): readonly boolean[] {
  return [0, 1].map((index) => index < shields);
}

/** Serie oder längste Serie, dieselbe Platzregel wie die Rekorde. */
export function familySeriesRows(
  series: Readonly<Record<PersonId, SeriesLine>>,
  field: keyof SeriesLine,
  names?: Readonly<Record<PersonId, string>>,
): readonly RecordRow[] {
  const amounts: Record<PersonId, number> = {};
  for (const personId of Object.keys(series)) {
    const line = series[personId];
    if (line) {
      amounts[personId] = line[field];
    }
  }
  return recordRanking(amounts, names);
}

export function weekCountText(weeks: number): string {
  const n = Math.max(0, Math.trunc(weeks));
  return `${n} Wo.`;
}

export function weekCountLabel(place: number, personId: PersonId, weeks: number): string {
  const n = Math.max(0, Math.trunc(weeks));
  const unit = n === 1 ? "Woche" : "Wochen";
  return `Platz ${place}, ${personId}, ${n} ${unit}`;
}
