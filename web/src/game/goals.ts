import { EXERCISE_ORDER, activeMembers, displayXp, isQualifyingSet, livingEntries, projectMember, projectPerson, roundJogMinutes, type Exercise, type GameEvent, type PersonId } from "../engine";
import { basisTenths } from "../engine/mechanics";
import { eventsForPerson, memoFrozen } from "../engine/memo";
import { dayOfWeekValue, epochDay, isoWeekKey, plusDays } from "../engine/time";

export { isoWeekKey };
import { goldWin } from "./hero";
import { stageOf } from "./project-game";

export type DailyTaskId =
  | "daily-pushup"
  | "daily-squat"
  | "daily-situp"
  | "daily-plank"
  | "daily-jog"
  | "daily-sets"
  | "daily-variety"
  | "daily-all5"
  | "daily-xp";

export type DailyGoalId = "daily-all" | DailyTaskId;

export type FamilyGoalId = "family-days" | "family-variety" | "family-sets";

export type PersonalTaskId =
  | "personal-days"
  | "personal-variety"
  | "personal-sets"
  | "personal-strength"
  | "personal-combos"
  | "personal-xp";

export type PersonalGoalId = "personal-all" | PersonalTaskId;

export type GoalId = DailyGoalId | FamilyGoalId | PersonalGoalId;
export type GoalScope = "daily" | "personal" | "family";

export type ExerciseSetProgress = {
  readonly exercise: Exercise;
  readonly count: number;
  readonly target: number;
};

export type DailyTask = {
  readonly id: DailyTaskId;
  readonly title: string;
  readonly unit: string;
  readonly current: number;
  readonly target: number;
  readonly done: boolean;
  readonly breakdown?: readonly ExerciseSetProgress[];
};

export type GoalContributor = {
  readonly personId: PersonId;
  readonly name: string;
  /** Anzahl geleisteter Beiträge (Tage, verschiedene Übungen mit ≥3 Sätzen oder Sätze — je nach Wochen-Motto). */
  readonly count: number;
};

export type GoalStatus = {
  readonly id: GoalId;
  readonly scope: GoalScope;
  readonly periodKey: string;
  readonly title: string;
  readonly unit: string;
  readonly current: number;
  readonly target: number;
  readonly done: boolean;
  readonly claimed: boolean;
  readonly claimable: boolean;
  readonly goldReward: number;
  readonly keyReward: 0 | 1 | 2 | 3;
  readonly breakdown?: readonly ExerciseSetProgress[];
};

export type DailyGoalStatus = GoalStatus & {
  readonly id: "daily-all";
  readonly scope: "daily";
  readonly tasks: readonly DailyTask[];
};

export type FamilyGoalStatus = GoalStatus & {
  readonly id: FamilyGoalId;
  readonly scope: "family";
  readonly contributors: readonly GoalContributor[];
};

export type PersonalWeeklyGoalStatus = GoalStatus & {
  readonly id: "personal-all";
  readonly scope: "personal";
  readonly tasks: readonly GoalStatus[];
};

export type WeeklyGoalsView = {
  readonly periodKey: string;
  readonly day: string;
  readonly weekStart: string;
  readonly weekEnd: string;
  readonly daily: DailyGoalStatus;
  readonly weekly: PersonalWeeklyGoalStatus;
  readonly family: FamilyGoalStatus;
  readonly personal: readonly GoalStatus[];
  readonly claimableCount: number;
};

export function weekRange(day: string): { readonly start: string; readonly end: string; readonly periodKey: string; readonly weekIndex: number } {
  const start = plusDays(day, -(dayOfWeekValue(day) - 1));
  const end = plusDays(start, 6);
  const weekIndex = Math.floor((epochDay(start) - 4) / 7);
  return { start, end, periodKey: isoWeekKey(day), weekIndex };
}

/** Bereits abgeholte Ziele einer Person (`periodKey:goalId`). */
export function claimedGoalKeys(events: readonly GameEvent[], personId: PersonId): Set<string> {
  const keys = new Set<string>();
  for (const event of events) {
    if (event.personId === personId && event.payload.type === "GoalClaimed") {
      keys.add(`${event.payload.periodKey}:${event.payload.goalId}`);
    }
  }
  return keys;
}

/** Sanfte, kindgerechte Level-Skalierung (Lv 1 → min, Lv 20+ → max), gerundet auf `step`. */
export function scaleByLevel(level: number, min: number, max: number, step = 5): number {
  const safe = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
  const t = Math.min(1, Math.max(0, (safe - 1) / 19));
  const raw = min + (max - min) * t;
  return Math.max(min, Math.min(max, Math.round(raw / step) * step));
}

/** Fallback-Wochen-XP-Ziel ohne 28-Tage-Verlauf (250 XP am Start bis 800 XP — echte Wochenleistung). */
export function weeklyXpTarget(level: number): number {
  const safeLevel = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
  const raw = Math.max(250, Math.min(800, 220 + safeLevel * 30));
  return Math.round(raw / 10) * 10;
}

const DAILY_FOCUS_ORDER: readonly ("daily-pushup" | "daily-squat" | "daily-situp" | "daily-plank" | "daily-jog")[] = [
  "daily-pushup",
  "daily-squat",
  "daily-situp",
  "daily-plank",
  "daily-jog",
];

const DAILY_ENDURANCE_ORDER: readonly ("daily-sets" | "daily-variety" | "daily-all5")[] = [
  "daily-sets",
  "daily-variety",
  "daily-all5",
];

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? null;
  }
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function roundStep(value: number, min: number, max: number, step: number): number {
  return Math.max(min, Math.min(max, Math.round(value / step) * step));
}

/** Deterministische Fokus-Tagesaufgabe (rotiert täglich über alle 5 Übungsarten). */
export function dailyGoalIdFor(day: string): DailyTaskId {
  const range = weekRange(day);
  const idx = mod(epochDay(day) + range.weekIndex * 2, DAILY_FOCUS_ORDER.length);
  return DAILY_FOCUS_ORDER[idx] ?? "daily-pushup";
}

function dailyEnduranceIdFor(day: string): "daily-sets" | "daily-variety" | "daily-all5" {
  const idx = mod(epochDay(day), DAILY_ENDURANCE_ORDER.length);
  return DAILY_ENDURANCE_ORDER[idx] ?? "daily-sets";
}

export type DailyFeedback = "flow" | "normal" | "ease" | "rebound";

type RollingBaseline = {
  readonly dailyExercise: Record<Exercise, number | null>;
  readonly dailyXp: number | null;
  readonly weeklyXp: number | null;
  readonly weeklyStrength: number | null;
  readonly exByDay: Record<Exercise, ReadonlyMap<string, number>>;
  readonly dailyXpByDate: ReadonlyMap<string, number>;
  readonly firstEntryDate: string | null;
  readonly firstEntryByEx: Record<Exercise, string | null>;
};

/**
 * Selbstkalibrierende Basis aus den 28 Tagen VOR dem jeweiligen Stichtag:
 * - Tages-Basis: Tage [day-28 .. day-1] (bewegt sich heute nicht während des Trainings!)
 * - Wochen-Basis: 4 Vorwochen [weekStart-28 .. weekStart-1] (bleibt die ganze Woche stabil!)
 */
function computeRollingBaseline(
  living: readonly { readonly exercise: Exercise; readonly amount: number; readonly localDate: string }[],
  day: string,
  weekStart: string,
): RollingBaseline {
  const dayStart = plusDays(day, -28);
  const weekHistStart = plusDays(weekStart, -28);

  const exByDay: Record<Exercise, Map<string, number>> = {
    PUSHUP: new Map(),
    SQUAT: new Map(),
    SITUP: new Map(),
    PLANK: new Map(),
    JOG: new Map(),
  };
  const dayExerciseSums = new Map<string, Record<Exercise, number>>();
  const weekStartEpoch = epochDay(weekHistStart);
  const weekDayExerciseSums: Map<string, Record<Exercise, number>>[] = Array.from(
    { length: 4 },
    () => new Map<string, Record<Exercise, number>>(),
  );
  const weeklyStrengthBuckets = [0, 0, 0, 0];
  const activeWeekBuckets = new Set<number>();
  let firstEntryDate: string | null = null;
  const firstEntryByEx: Record<Exercise, string | null> = {
    PUSHUP: null,
    SQUAT: null,
    SITUP: null,
    PLANK: null,
    JOG: null,
  };

  for (const entry of living) {
    if (entry.localDate < day) {
      if (firstEntryDate === null || entry.localDate < firstEntryDate) {
        firstEntryDate = entry.localDate;
      }
      const prevExFirst = firstEntryByEx[entry.exercise];
      if (prevExFirst === null || entry.localDate < prevExFirst) {
        firstEntryByEx[entry.exercise] = entry.localDate;
      }
    }
    if (entry.localDate >= dayStart && entry.localDate < day) {
      const m = exByDay[entry.exercise];
      const nextEx = (m.get(entry.localDate) ?? 0) + entry.amount;
      m.set(entry.localDate, entry.exercise === "JOG" ? roundJogMinutes(nextEx) : nextEx);
      let sums = dayExerciseSums.get(entry.localDate);
      if (!sums) {
        sums = { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 0 };
        dayExerciseSums.set(entry.localDate, sums);
      }
      const nextSum = sums[entry.exercise] + entry.amount;
      sums[entry.exercise] = entry.exercise === "JOG" ? roundJogMinutes(nextSum) : nextSum;
    }
    if (entry.localDate >= weekHistStart && entry.localDate < weekStart) {
      const bucket = Math.floor((epochDay(entry.localDate) - weekStartEpoch) / 7);
      if (bucket >= 0 && bucket < 4) {
        const bMap = weekDayExerciseSums[bucket];
        if (bMap) {
          activeWeekBuckets.add(bucket);
          let sums = bMap.get(entry.localDate);
          if (!sums) {
            sums = { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 0 };
            bMap.set(entry.localDate, sums);
          }
          const nextEx = sums[entry.exercise] + entry.amount;
          sums[entry.exercise] = entry.exercise === "JOG" ? roundJogMinutes(nextEx) : nextEx;
          if (entry.exercise === "PUSHUP" || entry.exercise === "SQUAT") {
            weeklyStrengthBuckets[bucket] = (weeklyStrengthBuckets[bucket] ?? 0) + entry.amount;
          }
        }
      }
    }
  }

  const dailyXpValues: number[] = [];
  const dailyXpByDate = new Map<string, number>();
  for (const [dateKey, sums] of dayExerciseSums.entries()) {
    let dayTenths = 0;
    for (const ex of EXERCISE_ORDER) {
      if (sums[ex] > 0) {
        dayTenths += basisTenths(ex, sums[ex]);
      }
    }
    const dayXp = Math.min(10_000, dayTenths) / 10;
    dailyXpValues.push(dayXp);
    dailyXpByDate.set(dateKey, dayXp);
  }

  const weeklyXpBuckets = weekDayExerciseSums.map((bMap) => {
    let weekXp = 0;
    for (const sums of bMap.values()) {
      let dayTenths = 0;
      for (const ex of EXERCISE_ORDER) {
        if (sums[ex] > 0) {
          dayTenths += basisTenths(ex, sums[ex]);
        }
      }
      weekXp += Math.min(10_000, dayTenths) / 10;
    }
    return weekXp;
  });

  const dailyExercise: Record<Exercise, number | null> = {
    PUSHUP: median([...exByDay.PUSHUP.values()]),
    SQUAT: median([...exByDay.SQUAT.values()]),
    SITUP: median([...exByDay.SITUP.values()]),
    PLANK: median([...exByDay.PLANK.values()]),
    JOG: median([...exByDay.JOG.values()]),
  };
  const dailyXp = median(dailyXpValues);
  const activeWeeks = [...activeWeekBuckets];
  const weeklyXp =
    activeWeeks.length > 0 ? median(activeWeeks.map((b) => weeklyXpBuckets[b] ?? 0)) : null;
  const strengthWeeks = activeWeeks.filter((b) => (weeklyStrengthBuckets[b] ?? 0) > 0);
  const weeklyStrength =
    strengthWeeks.length > 0 ? median(strengthWeeks.map((b) => weeklyStrengthBuckets[b] ?? 0)) : null;

  return { dailyExercise, dailyXp, weeklyXp, weeklyStrength, exByDay, dailyXpByDate, firstEntryDate, firstEntryByEx };
}

const weeklyGoalsCache = new WeakMap<readonly GameEvent[], Map<string, WeeklyGoalsView>>();

/**
 * Berechnet Tages-Aufgabe (3. Tagesschlüssel), rotierendes Familien-Koop-Wochenziel (+3 Schlüssel)
 * und 3 abwechslungsreiche, selbstkalibrierende persönliche Wochenziele.
 */
export function projectWeeklyGoals(
  events: readonly GameEvent[],
  personId: PersonId,
  day: string,
  hint?: { readonly level?: number; readonly weekXp?: number; readonly todayXp?: number; readonly stage?: number },
): WeeklyGoalsView {
  const hintKey =
    hint === undefined
      ? ""
      : `${hint.level ?? ""}:${hint.weekXp ?? ""}:${hint.todayXp ?? ""}:${hint.stage ?? ""}`;
  return memoFrozen(weeklyGoalsCache, events, `${personId}|${day}|${hintKey}`, () => {
    const range = weekRange(day);
    const members = activeMembers(events);
    const claimed = claimedGoalKeys(eventsForPerson(events, personId), personId);
    const stage = hint?.stage ?? stageOf(events, personId);
    const baseGold = goldWin(stage);

  let level = hint?.level;
  let weekXp = hint?.weekXp;
  let todayXp = hint?.todayXp;
  if (level === undefined || weekXp === undefined || todayXp === undefined) {
    const projected = projectMember(personId, events, day);
    const dowIdx = dayOfWeekValue(day) - 1;
    level = level ?? projected.view.level;
    weekXp = weekXp ?? displayXp(projected.board.weekTenths);
    todayXp = todayXp ?? displayXp(projected.board.dayTenths[dowIdx] ?? 0);
  }

  // Persönliche Wochendaten & Tagesdaten (stichtagsgenau bis `day`)
  const selfLiving = livingEntries(events, personId, day);
  const prevWeekEnd = plusDays(range.start, -1);
  const prevDay = plusDays(day, -1);
  const weekLevel = selfLiving.length === 0 ? level : projectPerson(personId, events, prevWeekEnd).level;
  const dayStartLevel = selfLiving.length === 0 ? level : projectPerson(personId, events, prevDay).level;
  const baseline = computeRollingBaseline(selfLiving, day, range.start);
  const selfDays = new Set<string>();
  const selfExerciseSets = new Map<string, number>();
  const selfDayExercises = new Map<string, Set<string>>();
  let selfSets = 0;
  let selfStrengthReps = 0;

  const todayTotals: Record<Exercise, number> = { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 0 };
  const weekDaySums = new Map<string, Record<Exercise, number>>();
  const todayExerciseSets = new Map<string, number>();
  let todaySets = 0;

  for (const entry of selfLiving) {
    const countsAsSet = isQualifyingSet(entry.exercise, entry.amount);
    if (entry.localDate >= range.start && entry.localDate <= day) {
      selfDays.add(entry.localDate);
      let daySums = weekDaySums.get(entry.localDate);
      if (!daySums) {
        daySums = { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 0 };
        weekDaySums.set(entry.localDate, daySums);
      }
      const nextWeekEx = daySums[entry.exercise] + entry.amount;
      daySums[entry.exercise] = entry.exercise === "JOG" ? roundJogMinutes(nextWeekEx) : nextWeekEx;
      if (countsAsSet) {
        selfExerciseSets.set(entry.exercise, (selfExerciseSets.get(entry.exercise) ?? 0) + 1);
        selfSets += 1;
        let daySet = selfDayExercises.get(entry.localDate);
        if (daySet === undefined) {
          daySet = new Set<string>();
          selfDayExercises.set(entry.localDate, daySet);
        }
        daySet.add(entry.exercise);
      }
      if (entry.exercise === "PUSHUP" || entry.exercise === "SQUAT") {
        selfStrengthReps += entry.amount;
      }
    }
    if (entry.localDate === day) {
      const nextToday = (todayTotals[entry.exercise] ?? 0) + entry.amount;
      todayTotals[entry.exercise] = entry.exercise === "JOG" ? roundJogMinutes(nextToday) : nextToday;
      if (countsAsSet) {
        todayExerciseSets.set(entry.exercise, (todayExerciseSets.get(entry.exercise) ?? 0) + 1);
        todaySets += 1;
      }
    }
  }

  let todayBasisTenths = 0;
  for (const ex of EXERCISE_ORDER) {
    if (todayTotals[ex] > 0) {
      todayBasisTenths += basisTenths(ex, todayTotals[ex]);
    }
  }
  const todayBasisXp = Math.round(Math.min(10_000, todayBasisTenths) / 10);
  let weekBasisXp = 0;
  for (const sums of weekDaySums.values()) {
    let dayTenths = 0;
    for (const ex of EXERCISE_ORDER) {
      if (sums[ex] > 0) {
        dayTenths += basisTenths(ex, sums[ex]);
      }
    }
    weekBasisXp += Math.min(10_000, dayTenths) / 10;
  }
  weekBasisXp = Math.round(weekBasisXp);

  let comboDays = 0;
  for (const set of selfDayExercises.values()) {
    if (set.size >= 3) {
      comboDays += 1;
    }
  }
  let selfExercises3Sets = 0;
  for (const count of selfExerciseSets.values()) {
    if (count >= 3) {
      selfExercises3Sets += 1;
    }
  }
  let todayExercises3Sets = 0;
  for (const count of todayExerciseSets.values()) {
    if (count >= 3) {
      todayExercises3Sets += 1;
    }
  }

  // 1. 3 anspruchsvolle Tagesaufgaben (alle 3 erledigt → 3. Tagesschlüssel + Bonusgold)
  const focusTaskId = dailyGoalIdFor(day);
  const enduranceTaskId = dailyEnduranceIdFor(day);
  const effectiveTodayXp = hint?.todayXp !== undefined ? Math.max(0, Math.round(hint.todayXp)) : todayBasisXp;
  const dailyTasks: readonly DailyTask[] = [
    buildDailyTask(focusTaskId, day, dayStartLevel, baseline, claimed, todayTotals, todaySets, todayExerciseSets, todayExercises3Sets, effectiveTodayXp),
    buildDailyTask(enduranceTaskId, day, dayStartLevel, baseline, claimed, todayTotals, todaySets, todayExerciseSets, todayExercises3Sets, effectiveTodayXp),
    buildDailyTask("daily-xp", day, dayStartLevel, baseline, claimed, todayTotals, todaySets, todayExerciseSets, todayExercises3Sets, effectiveTodayXp),
  ];
  const dailyDoneCount = dailyTasks.filter((task) => task.done).length;
  const dailyGold = Math.max(25, Math.round(baseGold * 0.75));
  const dailyClaimed =
    claimed.has(`${day}:daily-all`) ||
    [...claimed].some((key) => key.startsWith(`${day}:daily-`));
  const dailyDone = dailyDoneCount >= dailyTasks.length;
  const daily: DailyGoalStatus = {
    id: "daily-all",
    scope: "daily",
    periodKey: day,
    title: "Tagesaufgaben",
    unit: "Aufgaben",
    current: dailyDoneCount,
    target: dailyTasks.length,
    done: dailyDone,
    claimed: dailyClaimed,
    claimable: dailyDone && !dailyClaimed,
    goldReward: dailyGold,
    keyReward: 1,
    tasks: dailyTasks,
  };

  // 2. Rotierendes Familien-Koop-Wochenziel (+3 Extraschlüssel + 2x Gold je Mitglied — echte Wochenleistung!)
  const familySlot = mod(range.weekIndex, 3);
  const familyId: FamilyGoalId = familySlot === 0 ? "family-days" : familySlot === 1 ? "family-variety" : "family-sets";
  const memberLiving = new Map<PersonId, ReturnType<typeof livingEntries>>();
  for (const member of members) {
    memberLiving.set(member.id, member.id === personId ? selfLiving : livingEntries(events, member.id, day));
  }
  const contributors: GoalContributor[] = members.map((member) => {
    const living = memberLiving.get(member.id) ?? [];
    if (familyId === "family-days") {
      const days = new Set<string>();
      for (const entry of living) {
        if (entry.localDate >= range.start && entry.localDate <= day) {
          days.add(entry.localDate);
        }
      }
      return { personId: member.id, name: member.name, count: days.size };
    }
    if (familyId === "family-variety") {
      const counts = new Map<string, number>();
      for (const entry of living) {
        if (entry.localDate >= range.start && entry.localDate <= day && isQualifyingSet(entry.exercise, entry.amount)) {
          counts.set(entry.exercise, (counts.get(entry.exercise) ?? 0) + 1);
        }
      }
      let qualified = 0;
      for (const count of counts.values()) {
        if (count >= 3) {
          qualified += 1;
        }
      }
      return { personId: member.id, name: member.name, count: qualified };
    }
    let sets = 0;
    for (const entry of living) {
      if (entry.localDate >= range.start && entry.localDate <= day && isQualifyingSet(entry.exercise, entry.amount)) {
        sets += 1;
      }
    }
    return { personId: member.id, name: member.name, count: sets };
  });

  const lookbackStart = plusDays(range.start, -14);
  const activeCount = Math.max(
    1,
    members.filter((member) => {
      const living = memberLiving.get(member.id) ?? [];
      return living.some((entry) => entry.localDate >= lookbackStart && entry.localDate <= prevWeekEnd);
    }).length || members.length,
  );
  const familyCurrent = contributors.reduce((sum, item) => sum + item.count, 0);
  const maxVarietyPossible = Math.max(1, activeCount * EXERCISE_ORDER.length);
  const familyTarget =
    familyId === "family-days"
      ? Math.max(5, activeCount * 5)
      : familyId === "family-variety"
        ? Math.min(maxVarietyPossible, activeCount === 1 ? 4 : Math.max(8, activeCount * 4))
        : Math.max(25, activeCount * 25);
  const familyMeta =
    familyId === "family-days"
      ? { title: "Familien-Serie", unit: "Tage" }
      : familyId === "family-variety"
        ? { title: "Bunte Familie (je ≥3 Sätze)", unit: "Übungen" }
        : { title: "Gemeinsam stark", unit: "Sätze" };
  const familyClaimed = claimed.has(`${range.periodKey}:${familyId}`);
  const familyDone = familyCurrent >= familyTarget;
  const family: FamilyGoalStatus = {
    id: familyId,
    scope: "family",
    periodKey: range.periodKey,
    title: familyMeta.title,
    unit: familyMeta.unit,
    current: familyCurrent,
    target: familyTarget,
    done: familyDone,
    claimed: familyClaimed,
    claimable: familyDone && !familyClaimed,
    goldReward: baseGold * 2,
    keyReward: 3,
    contributors,
  };

  // 3. Drei persönliche Wochenziele — Belohnung kumuliert (+3× Gold + 1 Extraschlüssel) erst nach Abschluss ALLER 3 Ziele!
  const makePersonal = (
    id: PersonalTaskId,
    title: string,
    unit: string,
    current: number,
    target: number,
    breakdown?: readonly ExerciseSetProgress[],
  ): GoalStatus => {
    const done = current >= target;
    return {
      id,
      scope: "personal",
      periodKey: range.periodKey,
      title,
      unit,
      current,
      target,
      done,
      claimed: false,
      claimable: false,
      goldReward: 0,
      keyReward: 0,
      ...(breakdown !== undefined ? { breakdown } : {}),
    };
  };

  const daysTarget = weekLevel >= 5 ? 5 : 4;
  const rotatingSlot = mod(range.weekIndex, 4);
  let rotatingGoal: GoalStatus;
  if (rotatingSlot === 0) {
    const varietyTarget = weekLevel >= 6 ? 5 : 4;
    rotatingGoal = makePersonal(
      "personal-variety",
      `${varietyTarget} Übungen (je ≥3 Sätze)`,
      "Übungen",
      selfExercises3Sets,
      varietyTarget,
      buildExerciseBreakdown(selfExerciseSets, 3),
    );
  } else if (rotatingSlot === 1) {
    const setsTarget = Math.min(36, Math.max(20, 18 + Math.floor(weekLevel / 2)));
    rotatingGoal = makePersonal("personal-sets", `${setsTarget} Sätze`, "Sätze", selfSets, setsTarget);
  } else if (rotatingSlot === 2) {
    const fallbackReps = scaleByLevel(weekLevel, 150, 350, 10);
    const repsTarget =
      baseline.weeklyStrength !== null ? roundStep(baseline.weeklyStrength * 1.25, 120, 1_200, 10) : fallbackReps;
    rotatingGoal = makePersonal("personal-strength", `${repsTarget} Liegestütz/Kniebeuge`, "Wdh.", selfStrengthReps, repsTarget);
  } else {
    rotatingGoal = makePersonal("personal-combos", "3 Übungen an 4 Tagen", "Tage", comboDays, 4);
  }

  const effectiveWeekXp = hint?.weekXp !== undefined ? Math.max(0, Math.round(hint.weekXp)) : weekBasisXp;
  const xpTarget =
    baseline.weeklyXp !== null ? roundStep(baseline.weeklyXp * 1.15, 250, 2_500, 10) : weeklyXpTarget(weekLevel);
  const personal: readonly GoalStatus[] = [
    makePersonal("personal-days", `${daysTarget} Tage aktiv`, "Tage", selfDays.size, daysTarget),
    rotatingGoal,
    makePersonal("personal-xp", `${xpTarget} XP`, "XP", effectiveWeekXp, xpTarget),
  ];
  const personalDoneCount = personal.filter((goal) => goal.done).length;
  const personalDone = personalDoneCount >= personal.length;
  const priorSubClaims = personal.filter((goal) => claimed.has(`${range.periodKey}:${goal.id}`)).length;
  const weeklyClaimed = claimed.has(`${range.periodKey}:personal-all`) || priorSubClaims >= personal.length;
  const weeklyGold = Math.max(baseGold, baseGold * 3 - priorSubClaims * baseGold);
  const weekly: PersonalWeeklyGoalStatus = {
    id: "personal-all",
    scope: "personal",
    periodKey: range.periodKey,
    title: "Deine Ziele",
    unit: "Ziele",
    current: personalDoneCount,
    target: personal.length,
    done: personalDone,
    claimed: weeklyClaimed,
    claimable: personalDone && !weeklyClaimed,
    goldReward: weeklyGold,
    keyReward: 1,
    tasks: personal,
  };

  const claimableCount =
    (daily.claimable ? 1 : 0) + (weekly.claimable ? 1 : 0) + (family.claimable ? 1 : 0);

    return {
      periodKey: range.periodKey,
      day,
      weekStart: range.start,
      weekEnd: range.end,
      daily,
      weekly,
      family,
      personal,
      claimableCount,
    };
  });
}

function adaptiveStretch(med: number, softThreshold: number, feedback: DailyFeedback): number {
  if (feedback === "rebound") {
    return 0.9;
  }
  if (feedback === "ease") {
    return 1.05;
  }
  if (feedback === "flow") {
    if (med <= softThreshold) {
      return 1.3;
    }
    return Math.max(1.15, 1.3 - ((med - softThreshold) / softThreshold) * 0.15);
  }
  if (med <= softThreshold) {
    return 1.2;
  }
  return Math.max(1.1, 1.2 - ((med - softThreshold) / softThreshold) * 0.1);
}

function jogStretch(med: number, feedback: DailyFeedback): number {
  if (feedback === "rebound") {
    return 0.9;
  }
  if (feedback === "ease") {
    return 1.0;
  }
  if (feedback === "flow") {
    return Math.max(1.15, Math.min(1.25, 1.25 - Math.max(0, med - 20) * 0.005));
  }
  return Math.max(1.1, Math.min(1.18, 1.18 - Math.max(0, med - 20) * 0.004));
}

function dailyXpStretch(feedback: DailyFeedback): number {
  if (feedback === "rebound") {
    return 0.9;
  }
  if (feedback === "ease") {
    return 1.05;
  }
  if (feedback === "flow") {
    return 1.25;
  }
  return 1.2;
}

function resolveFeedbackFromHistory(
  priorDays: readonly string[],
  succeeded: (d: string) => boolean,
): DailyFeedback {
  const d0 = priorDays[0];
  if (d0 === undefined) {
    return "normal";
  }
  const s0 = succeeded(d0);
  const d1 = priorDays[1];
  const s1 = d1 !== undefined ? succeeded(d1) : null;
  if (s0 && s1 === true) {
    return "flow";
  }
  if (s0) {
    return "normal";
  }
  if (s1 === false) {
    return "rebound";
  }
  return "ease";
}

function priorFocusDays(id: DailyTaskId, day: string, firstEntryDate: string | null): readonly string[] {
  if (firstEntryDate === null) {
    return [];
  }
  const found: string[] = [];
  for (let offset = 1; offset <= 28 && found.length < 2; offset += 1) {
    const candidate = plusDays(day, -offset);
    if (candidate < firstEntryDate) {
      break;
    }
    if (dailyGoalIdFor(candidate) === id) {
      found.push(candidate);
    }
  }
  return found;
}

function priorCalendarDays(day: string, firstEntryDate: string | null): readonly string[] {
  if (firstEntryDate === null) {
    return [];
  }
  const found: string[] = [];
  for (let offset = 1; offset <= 2; offset += 1) {
    const candidate = plusDays(day, -offset);
    if (candidate < firstEntryDate) {
      break;
    }
    found.push(candidate);
  }
  return found;
}

function buildExerciseBreakdown(counts: ReadonlyMap<string, number>, target: number): readonly ExerciseSetProgress[] {
  return EXERCISE_ORDER.map((exercise) => ({
    exercise,
    count: counts.get(exercise) ?? 0,
    target,
  }));
}

function adaptiveExerciseTarget(
  id: "daily-pushup" | "daily-squat" | "daily-situp" | "daily-plank",
  ex: Exercise,
  day: string,
  level: number,
  baseline: RollingBaseline,
  claimed: ReadonlySet<string>,
  soft: number,
  min: number,
  max: number,
  step: number,
  coldMin: number,
  coldMax: number,
): number {
  const med = baseline.dailyExercise[ex];
  if (med === null) {
    return scaleByLevel(level, coldMin, coldMax, step);
  }
  const normalRef = roundStep(med * adaptiveStretch(med, soft, "normal"), min, max, step);
  const feedback = resolveFeedbackFromHistory(
    priorFocusDays(id, day, baseline.firstEntryByEx[ex]),
    (d) => claimed.has(`${d}:daily-all`) || claimed.has(`${d}:${id}`) || (baseline.exByDay[ex].get(d) ?? 0) >= normalRef,
  );
  return roundStep(med * adaptiveStretch(med, soft, feedback), min, max, step);
}

function buildDailyTask(
  id: DailyTaskId,
  day: string,
  level: number,
  baseline: RollingBaseline,
  claimed: ReadonlySet<string>,
  todayTotals: Record<Exercise, number>,
  todaySets: number,
  todayExerciseSets: ReadonlyMap<string, number>,
  todayExercises3Sets: number,
  todayXp: number,
): DailyTask {
  let title: string;
  let unit: string;
  let current: number;
  let target: number;
  let breakdown: readonly ExerciseSetProgress[] | undefined;
  switch (id) {
    case "daily-pushup": {
      target = adaptiveExerciseTarget("daily-pushup", "PUSHUP", day, level, baseline, claimed, 125, 15, 300, 5, 25, 70);
      title = `${target} Liegestütze`;
      unit = "Wdh.";
      current = todayTotals.PUSHUP;
      break;
    }
    case "daily-squat": {
      target = adaptiveExerciseTarget("daily-squat", "SQUAT", day, level, baseline, claimed, 160, 20, 400, 5, 35, 95);
      title = `${target} Kniebeugen`;
      unit = "Wdh.";
      current = todayTotals.SQUAT;
      break;
    }
    case "daily-situp": {
      target = adaptiveExerciseTarget("daily-situp", "SITUP", day, level, baseline, claimed, 160, 20, 400, 5, 35, 90);
      title = `${target} Sit-ups`;
      unit = "Wdh.";
      current = todayTotals.SITUP;
      break;
    }
    case "daily-plank": {
      target = adaptiveExerciseTarget("daily-plank", "PLANK", day, level, baseline, claimed, 180, 40, 480, 10, 90, 240);
      title = `${target}s Plank`;
      unit = "Sek.";
      current = todayTotals.PLANK;
      break;
    }
    case "daily-jog": {
      const med = baseline.dailyExercise.JOG;
      if (med === null) {
        target = 5;
      } else {
        const normalRef = roundStep(med * jogStretch(med, "normal"), 5, 60, 1);
        const feedback = resolveFeedbackFromHistory(
          priorFocusDays("daily-jog", day, baseline.firstEntryByEx.JOG),
          (d) => claimed.has(`${d}:daily-all`) || claimed.has(`${d}:daily-jog`) || (baseline.exByDay.JOG.get(d) ?? 0) >= normalRef,
        );
        target = roundStep(med * jogStretch(med, feedback), 5, 60, 1);
      }
      title = `${target} Min. Laufen`;
      unit = "Min.";
      current = todayTotals.JOG;
      break;
    }
    case "daily-sets": {
      target = level <= 2 ? 10 : 12;
      title = `${target} Sätze heute`;
      unit = "Sätze";
      current = todaySets;
      break;
    }
    case "daily-variety": {
      target = level <= 2 ? 3 : 4;
      title = `${target}×3 Sätze heute`;
      unit = "Übungen";
      current = todayExercises3Sets;
      breakdown = buildExerciseBreakdown(todayExerciseSets, 3);
      break;
    }
    case "daily-all5": {
      target = level <= 2 ? 4 : 5;
      title = level <= 2 ? "4 Übungen heute" : "Alle 5 Übungen";
      unit = "Übungen";
      current = todayExerciseSets.size;
      breakdown = buildExerciseBreakdown(todayExerciseSets, 1);
      break;
    }
    case "daily-xp": {
      const med = baseline.dailyXp;
      if (med === null) {
        target = scaleByLevel(level, 60, 220, 10);
      } else {
        const normalRef = roundStep(med * dailyXpStretch("normal"), 40, 600, 10);
        const feedback = resolveFeedbackFromHistory(
          priorCalendarDays(day, baseline.firstEntryDate),
          (d) => claimed.has(`${d}:daily-all`) || (baseline.dailyXpByDate.get(d) ?? 0) >= normalRef,
        );
        target = roundStep(med * dailyXpStretch(feedback), 40, 600, 10);
      }
      title = `${target} XP heute`;
      unit = "XP";
      current = todayXp;
      break;
    }
  }
  return { id, title, unit, current, target, done: current >= target, ...(breakdown !== undefined ? { breakdown } : {}) };
}

/** Prüft vor dem Schreiben, ob das Ziel wirklich abschließbar und noch nicht abgeholt ist. */
export function planGoalClaim(
  events: readonly GameEvent[],
  personId: PersonId,
  day: string,
  goalId: GoalId,
  hint?: { readonly level?: number; readonly weekXp?: number; readonly todayXp?: number; readonly stage?: number },
): GoalStatus | null {
  const view = projectWeeklyGoals(events, personId, day, hint);
  const found =
    view.daily.id === goalId
      ? view.daily
      : view.weekly.id === goalId
        ? view.weekly
        : view.family.id === goalId
          ? view.family
          : null;
  if (!found || !found.claimable) {
    return null;
  }
  return found;
}
