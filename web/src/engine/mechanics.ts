import { ATTRIBUTE_WEIGHTS, EXERCISES, type Attribute, type Exercise } from "./types";

/** Halbwertszeit 21 Tage: r = 0,5^(1/21). */
export const FORM_DECAY: number = 0.5 ** (1 / 21);

export type DayAward = {
  readonly cappedBasisTenths: number;
  readonly afterSeriesTenths: number;
  readonly recoveryTenths: number;
  readonly totalTenths: number;
  readonly poolRemainingTenths: number;
};

export type SeriesState = {
  readonly bonus: number;
  readonly weeksInRow: number;
  readonly shields: number;
  readonly strike: boolean;
};

/**
 * Kotlin-Ganzzahldivision (`/`) für Beträge, die in eine sichere Ganzzahl passen.
 * Schneidet zur Null, anders als `Math.floor` bei negativen Werten.
 */
export function kotlinDiv(numerator: number, denominator: number): number {
  return Math.trunc(numerator / denominator);
}

/**
 * Motivierender Frühstart (Tag 1–14 spürbar schneller), der glatt in die Langzeitkurve bis Stufe 99 übergeht.
 * Formel: (25·s^2.2 + 37·(e^(0.106·s) − 1)) · (0,20 + 0,80 · s / (s + 24)), s = Stufe − 1.
 */
const LEVEL_XP_WHOLE: readonly number[] = [
  0, 7, 32, 85, 172, 300, 475, 704, 990, 1339, 1755, 2243, 2806, 3448, 4172, 4982, 5880, 6870, 7954, 9134, 10414,
  11796, 13282, 14874, 16574, 18386, 20310, 22349, 24505, 26781, 29178, 31698, 34344, 37118, 40023, 43060, 46232,
  49542, 52993, 56587, 60328, 64218, 68262, 72464, 76826, 81355, 86054, 90929, 95986, 101232, 106672, 112314,
  118168, 124242, 130547, 137093, 143894, 150962, 158314, 165965, 173936, 182246, 190918, 199979, 209457, 219382,
  229791, 240722, 252219, 264330, 277108, 290614, 304912, 320078, 336192, 353347, 371644, 391196, 412128, 434581,
  458710, 484688, 512708, 542985, 575757, 611291, 649880, 691856, 737584, 787471, 841971, 901589, 966886, 1038488,
  1117090, 1203466, 1298479, 1403086, 1518355,
];

export function seriesState(
  bonus = 0,
  weeksInRow = 0,
  shields = 0,
  strike = false,
): SeriesState {
  if (bonus < 0 || bonus > 30 || weeksInRow < 0 || shields < 0 || shields > 2) {
    throw new Error("Serie");
  }
  return { bonus, weeksInRow, shields, strike };
}

export function afterWeek(state: SeriesState, fulfilled: boolean): SeriesState {
  if (fulfilled) {
    const row = state.weeksInRow + 1;
    return seriesState(
      Math.min(30, state.bonus + 3),
      row,
      row % 4 === 0 ? Math.min(2, state.shields + 1) : state.shields,
      false,
    );
  }
  if (state.shields > 0) {
    return seriesState(state.bonus, 0, state.shields - 1, state.strike);
  }
  if (!state.strike) {
    return seriesState(kotlinDiv(state.bonus, 2), 0, 0, true);
  }
  return seriesState(0, 0, 0, true);
}

export function hundredthsToTenths(hundredths: number): number {
  if (!Number.isFinite(hundredths) || hundredths < 0) {
    throw new Error("Hundertstel");
  }
  return kotlinDiv(hundredths + 5, 10);
}

/** Rundet Joggen-Minuten exakt auf den nächsten Ganzzahl-Sekunden-Wert (verhindert Float-Drift). */
export function roundJogMinutes(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return 0;
  }
  return Math.round(minutes * 60) / 60;
}

/** Normalisiert gespeicherte Mengen auf Engine-Basiseinheiten (Joggen in Minuten, sonst 1:1). */
export function normalizedAmount(exercise: Exercise, amount: number, unit?: "s"): number {
  if (exercise === "JOG" && unit === "s") {
    return amount / 60;
  }
  return amount;
}

/** Kodiert eine Übungsmenge für das Event-Log; Restsekunden beim Joggen als exakte Ganzzahl-Sekunden mit `unit: "s"`. */
export function encodeExerciseAmount(exercise: Exercise, amount: number): { readonly amount: number; readonly unit?: "s" } {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { amount: 0 };
  }
  if (exercise === "JOG") {
    const totalSec = Math.round(amount * 60);
    if (totalSec % 60 !== 0) {
      return { amount: totalSec, unit: "s" };
    }
    return { amount: totalSec / 60 };
  }
  return { amount: Math.round(amount) };
}

/** Abnehmender Ertrag auf der Tagessumme einer Übung, Ergebnis in Zehntel-XP. */
export function basisTenths(exercise: Exercise, amount: number): number {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("Menge");
  }
  if (exercise === "JOG") {
    const spec = EXERCISES.JOG;
    const secs = Math.round(amount * 60);
    const fullCapS = spec.fullUnits * 60;
    const halfCapS = spec.halfUnits * 60;
    const fullS = Math.min(secs, fullCapS);
    const halfS = Math.min(Math.max(secs - fullCapS, 0), halfCapS);
    const tailS = Math.max(secs - fullCapS - halfCapS, 0);
    const ratePerSec = kotlinDiv(spec.hundredthsPerUnit, 60);
    const halfRatePerSec = kotlinDiv(ratePerSec, 2);
    const tailRatePerSec = kotlinDiv(ratePerSec, 5);
    return hundredthsToTenths(ratePerSec * fullS + halfRatePerSec * halfS + tailRatePerSec * tailS);
  }
  const spec = EXERCISES[exercise];
  const full = Math.min(amount, spec.fullUnits);
  const half = Math.min(Math.max(amount - spec.fullUnits, 0), spec.halfUnits);
  const tail = Math.max(amount - spec.fullUnits - spec.halfUnits, 0);
  const rate = spec.hundredthsPerUnit;
  const hundredths = rate * full + kotlinDiv(rate, 2) * half + kotlinDiv(rate, 5) * tail;
  return hundredthsToTenths(hundredths);
}

/** Anteil einer Übung an einer Eigenschaft, in Zehnteln. Gewicht ist Hundertstel, Schnitt zur Null. */
export function weightedTenths(exercise: Exercise, tenths: number, attribute: Attribute): number {
  if (!Number.isFinite(tenths) || tenths < 0 || !Number.isInteger(tenths)) {
    throw new Error("Zehntel");
  }
  return kotlinDiv(tenths * ATTRIBUTE_WEIGHTS[exercise][attribute], 100);
}

/** Verlustfreie Verteilung der Tages-Zehntel auf alle 4 Eigenschaften nach dem Largest-Remainder-Verfahren (0 % Plank-Rundungsverlust). */
export function weightedAttributeShares(exercise: Exercise, tenths: number): { readonly [A in Attribute]: number } {
  if (!Number.isFinite(tenths) || tenths < 0 || !Number.isInteger(tenths)) {
    throw new Error("Zehntel");
  }
  const weights = ATTRIBUTE_WEIGHTS[exercise];
  const attrs: readonly Attribute[] = ["STR", "DEX", "DEF", "END"];
  const floors: Record<Attribute, number> = { STR: 0, DEX: 0, DEF: 0, END: 0 };
  const remainders: { attr: Attribute; rem: number; index: number }[] = [];
  let sum = 0;
  attrs.forEach((attr, index) => {
    const num = tenths * weights[attr];
    const base = kotlinDiv(num, 100);
    floors[attr] = base;
    sum += base;
    remainders.push({ attr, rem: num % 100, index });
  });
  let leftover = tenths - sum;
  remainders.sort((left, right) => right.rem - left.rem || left.index - right.index);
  for (const item of remainders) {
    if (leftover <= 0) {
      break;
    }
    if (weights[item.attr] > 0) {
      floors[item.attr] += 1;
      leftover -= 1;
    }
  }
  return floors;
}

/** Reihenfolge ist bindend: Deckel, dann Serie, dann Pool. */
export function awardDay(basis: number, bonusPercent: number, poolTenths: number): DayAward {
  if (
    !Number.isFinite(basis) ||
    !Number.isFinite(poolTenths) ||
    !Number.isFinite(bonusPercent) ||
    basis < 0 ||
    poolTenths < 0 ||
    bonusPercent < 0 ||
    bonusPercent > 30
  ) {
    throw new Error("Tageswertung");
  }
  const capped = Math.min(10_000, basis);
  const afterSeries = kotlinDiv(capped * (100 + bonusPercent), 100);
  const recovery = Math.min(poolTenths, kotlinDiv(capped, 2));
  return {
    cappedBasisTenths: capped,
    afterSeriesTenths: afterSeries,
    recoveryTenths: recovery,
    totalTenths: afterSeries + recovery,
    poolRemainingTenths: poolTenths - recovery,
  };
}

export function levelFormulaXp(level: number): number {
  if (level < 1 || level > 99) {
    throw new Error("Level");
  }
  if (level === 1) {
    return 0;
  }
  const steps = level - 1;
  const base = 25 * steps ** 2.2 + 37 * (Math.exp(0.106 * steps) - 1);
  return base * (0.2 + 0.8 * (steps / (steps + 24)));
}

/** Kaufmännisch: 0,5 aufwärts auf ganze XP. `floor(Wert + 0,5)`, nicht `Math.round`. */
export function commercialWholeXp(value: number): number {
  if (value < 0) {
    throw new Error("XP");
  }
  return Math.floor(value + 0.5);
}

/**
 * Anzeige-XP: Zehntel kaufmännisch auf eine ganze Zahl.
 * 935 Zehntel (93,5) → 94, 934 Zehntel (93,4) → 93.
 */
export function displayXp(tenths: number): number {
  if (!Number.isInteger(tenths)) {
    throw new Error("Zehntel");
  }
  const sign = tenths < 0 ? -1 : 1;
  const mag = kotlinDiv(Math.abs(tenths) + 5, 10);
  return mag === 0 ? 0 : sign * mag;
}

export function xpWholeToReach(level: number): number {
  if (level < 1 || level > 99) {
    throw new Error("Level");
  }
  return LEVEL_XP_WHOLE[level - 1];
}

export function xpTenthsToReach(level: number): number {
  return xpWholeToReach(level) * 10;
}

export function levelForTenths(tenths: number): number {
  if (!Number.isFinite(tenths) || tenths < 0) {
    throw new Error("XP");
  }
  let level = 1;
  while (level < 99 && tenths >= xpTenthsToReach(level + 1)) {
    level += 1;
  }
  return level;
}

export function trainingThresholdTenths(level: number): number {
  if (!Number.isFinite(level) || level < 1 || level > 99) {
    throw new Error("Level");
  }
  return (18 + level) * 10;
}

export function requiredTrainingDays(level: number): number {
  if (!Number.isFinite(level) || level < 1 || level > 99) {
    throw new Error("Level");
  }
  if (level <= 14) {
    return 2;
  }
  return 3;
}

export function baseValue(lifetimeBasisTenths: number): number {
  if (!Number.isFinite(lifetimeBasisTenths) || lifetimeBasisTenths < 0) {
    throw new Error("Basis");
  }
  const xp = lifetimeBasisTenths / 10;
  return 5 + Math.floor(Math.sqrt(xp / 25));
}

export function stepForm(storage: number, basisXp: number): number {
  if (!Number.isFinite(storage) || !Number.isFinite(basisXp)) {
    throw new Error("Form");
  }
  return storage * FORM_DECAY + basisXp;
}

export function formValue(storage: number, base: number): number {
  if (!Number.isFinite(storage) || !Number.isFinite(base) || storage < 0 || base < 0) {
    throw new Error("Form");
  }
  const raw = Math.floor(Math.sqrt(storage / 10));
  return Math.min(raw, base);
}

export function maxPoolGrowthXp(level: number): number {
  const thresholdXp = kotlinDiv(trainingThresholdTenths(level), 10);
  return 7 * kotlinDiv(thresholdXp, 4);
}

export function poolCapTenths(level: number): number {
  return trainingThresholdTenths(level) * 10;
}

export function poolGainPerEmptyDayTenths(level: number): number {
  return kotlinDiv(kotlinDiv(trainingThresholdTenths(level), 10), 4) * 10;
}

export function amountAccepted(exercise: Exercise, amount: number): boolean {
  if (!Number.isFinite(amount)) {
    return false;
  }
  if (exercise === "JOG") {
    const secs = Math.round(amount * 60);
    return secs >= 1 && secs <= EXERCISES.JOG.hardMax * 60;
  }
  return Number.isInteger(amount) && amount > 0 && amount <= EXERCISES[exercise].hardMax;
}

/** Mindestumfang, damit ein einzelner Sport-Eintrag als vollständiger Satz zählt (Schlüssel, Satz-Ziele & Baum-Sterne). */
export function isQualifyingSet(exercise: Exercise, amount: number): boolean {
  if (!Number.isFinite(amount)) {
    return false;
  }
  if (exercise === "JOG") {
    return Math.round(amount * 60) >= 180;
  }
  if (exercise === "PLANK") {
    return amount >= 10;
  }
  return amount >= 5;
}
