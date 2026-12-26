import { envelopeAccepted, isQualifyingSet, livingEntries, roundJogMinutes, type Exercise, type GameEvent } from "../engine";
import { eventsForPerson, memoFrozen } from "../engine/memo";
import { berlinDate, dayOfWeekValue, epochDay, plusDays } from "../engine/time";
import { SILVESTER_ROCKET_MISSION_ID, WINTER_MISSION_ID, acceptedWinterRuns } from "./events-constants";
import { acceptedSilvesterRuns } from "./silvester-event";
import { acceptedBossAttacks } from "./family-boss-rules";
import { SKILLS, canUnlockSkill, loadoutOf, ownedSkillIds, passiveLoadoutOf, skillById, skillLevelsOf, skillSpend, skillUpgradeCost, unlockedPassiveSlots, type SkillId } from "./skills";
import { companionSpend } from "./companions";
import { goldWin } from "./hero";
import { gearFinances } from "./worn";

export type GameView = {
  readonly gold: number;
  readonly keys: number;
  readonly stage: number;
};

const STAGE_CAP = 500;

function compareTimeId(leftMs: number, leftId: string, rightMs: number, rightId: string): number {
  const a = Number.isFinite(leftMs) ? leftMs : 0;
  const b = Number.isFinite(rightMs) ? rightMs : 0;
  if (a !== b) {
    return a - b;
  }
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
}

/** Hoher RPG-Goldpreis für das Neu-Verteilen von Attributpunkten (ab 500 Gold, skaliert mit Punkten & Etappe). */
export function pointsResetCost(spentPoints: number, stage: number): number {
  const safePts = Math.max(1, Math.floor(spentPoints));
  return Math.max(500, safePts * 150 + Math.round(goldWin(Math.max(1, stage)) * 5));
}

function pointsResetSpend(events: readonly GameEvent[], personId: string): number {
  const seen = new Set<string>();
  const relevant: GameEvent[] = [];
  for (const event of events) {
    if (
      event.personId === personId &&
      (event.payload.type === "PointAllocated" || event.payload.type === "PointsReset") &&
      !seen.has(event.id) &&
      envelopeAccepted(event)
    ) {
      seen.add(event.id);
      relevant.push(event);
    }
  }
  relevant.sort((left, right) => compareTimeId(Date.parse(left.createdAt), left.id, Date.parse(right.createdAt), right.id));
  let seenResetAfterLastPoint = false;
  let spent = 0;
  for (const event of relevant) {
    if (event.payload.type === "PointAllocated") {
      seenResetAfterLastPoint = false;
      continue;
    }
    if (event.payload.type === "PointsReset") {
      if (!seenResetAfterLastPoint && event.payload.goldSpent !== undefined && event.payload.goldSpent > 0) {
        spent += event.payload.goldSpent;
      }
      seenResetAfterLastPoint = true;
    }
  }
  return spent;
}

const goldOfCache = new WeakMap<readonly GameEvent[], Map<string, number>>();
const keysOfCache = new WeakMap<readonly GameEvent[], Map<string, number>>();
const stageOfCache = new WeakMap<readonly GameEvent[], Map<string, number>>();

/** Gold aus Missionen, Idle, Wochenzielen, NPC-Verkäufen und Marktplatz minus wirksame Ausgaben (Skills, Aufwertungen, Truhen, Markt, Neu-Verteilen). */
export function goldOf(events: readonly GameEvent[], personId: string): number {
  return memoFrozen(goldOfCache, events, personId, () => {
    const personEvents = eventsForPerson(events, personId);
    const gear = gearFinances(events, personId);
    return Math.max(
      0,
      missionGold(personEvents, personId) +
        bossGold(personEvents, personId) +
        idleGold(personEvents, personId) +
        goalGold(personEvents, personId) +
        gear.sold +
        gear.marketEarned -
        skillSpend(personEvents, personId) -
        companionSpend(personEvents, personId) -
        pointsResetSpend(personEvents, personId) -
        gear.spent -
        gear.marketSpent,
    );
  });
}

export type DayKeyProgress = {
  readonly distinctExercises: number;
  readonly maxSetsOneExercise: number;
  readonly exercisesWith3Sets: number;
  readonly jogMinutes: number;
  readonly setsByExercise: Readonly<Record<Exercise, number>>;
  readonly earnedToday: 0 | 1 | 2;
  readonly dailyClaimed: boolean;
  readonly totalToday: 0 | 1 | 2 | 3;
};

export const DAILY_KEY_JOG_MINUTES = 10;

export function computeDaySportKeys(
  entries: readonly { readonly exercise: string; readonly amount: number }[],
): {
  readonly distinctExercises: number;
  readonly maxSetsOneExercise: number;
  readonly exercisesWith3Sets: number;
  readonly jogMinutes: number;
  readonly setsByExercise: Readonly<Record<Exercise, number>>;
  readonly earnedToday: 0 | 1 | 2;
} {
  const counts = new Map<string, number>();
  const setsByExercise: Record<Exercise, number> = { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 0 };
  let jogMinutes = 0;
  for (const entry of entries) {
    if (!isQualifyingSet(entry.exercise as Exercise, entry.amount)) {
      continue;
    }
    counts.set(entry.exercise, (counts.get(entry.exercise) ?? 0) + 1);
    if (entry.exercise in setsByExercise) {
      setsByExercise[entry.exercise as Exercise] += 1;
    }
    if (entry.exercise === "JOG") {
      jogMinutes = roundJogMinutes(jogMinutes + entry.amount);
    }
  }
  const distinctExercises = counts.size;
  let maxSetsOneExercise = 0;
  let exercisesWith3Sets = 0;
  for (const [exercise, count] of counts.entries()) {
    if (count > maxSetsOneExercise) {
      maxSetsOneExercise = count;
    }
    if (count >= 3 || (exercise === "JOG" && jogMinutes >= DAILY_KEY_JOG_MINUTES)) {
      exercisesWith3Sets += 1;
    }
  }
  const hasKey1 = maxSetsOneExercise >= 3 || jogMinutes >= DAILY_KEY_JOG_MINUTES;
  const earnedToday: 0 | 1 | 2 = exercisesWith3Sets >= 3 ? 2 : hasKey1 ? 1 : 0;
  return { distinctExercises, maxSetsOneExercise, exercisesWith3Sets, jogMinutes, setsByExercise, earnedToday };
}

/**
 * Fortschritt für die Tagesschlüssel:
 * 1. Schlüssel: ≥ 3 Sätze einer Übung ODER ≥ 10 Min. qualifiziertes Joggen am Tag
 * 2. Schlüssel: ≥ 3 verschiedene Übungen mit je ≥ 3 Sätzen (oder ≥ 10 Min. Joggen)
 * 3. Schlüssel: Alle 3 Tagesaufgaben abgeschlossen & abgeholt (bis 3/Tag)
 */
export function dayKeyProgress(events: readonly GameEvent[], personId: string, day: string): DayKeyProgress {
  const todayQualifying = livingEntries(events, personId, day).filter(
    (entry) => entry.localDate === day && isQualifyingSet(entry.exercise, entry.amount),
  );
  const { distinctExercises, maxSetsOneExercise, exercisesWith3Sets, jogMinutes, setsByExercise, earnedToday } =
    computeDaySportKeys(todayQualifying);
  let dailyClaimed = false;
  for (const event of events) {
    if (
      event.personId === personId &&
      event.payload.type === "GoalClaimed" &&
      event.payload.periodKey === day &&
      event.payload.keyDelta > 0 &&
      !event.payload.goalId.startsWith("event-")
    ) {
      dailyClaimed = true;
    }
  }
  const totalToday = Math.min(3, earnedToday + (dailyClaimed ? 1 : 0)) as 0 | 1 | 2 | 3;
  return {
    distinctExercises,
    maxSetsOneExercise,
    exercisesWith3Sets,
    jogMinutes,
    setsByExercise,
    earnedToday,
    dailyClaimed,
    totalToday,
  };
}

/**
 * Schlüssel chronologisch ohne Vorratsobergrenze:
 * - Tägliche Deckel bleiben unverändert (+1 bei 3 Sätzen/Übung oder ≥ 10 Min. Joggen, +1 bei 3×3 Sätzen, +1 Tagesaufgabe)
 * - plus Wochen- und Familienziele.
 * - Jeder Schlüssel-Einsatz in einer Mission zieht 1 Schlüssel ab.
 */
export function keysOf(events: readonly GameEvent[], personId: string): number {
  return memoFrozen(keysOfCache, events, personId, () => {
    const livingById = new Map(
      livingEntries(events, personId)
        .filter((entry) => isQualifyingSet(entry.exercise, entry.amount))
        .map((entry) => [entry.id, entry] as const),
    );
    const personEvents = eventsForPerson(events, personId);
    const seenIds = new Set<string>();
    const byDay = new Map<string, GameEvent[]>();
    const marks: { localDate: string; ms: number; id: string; kind: "spend" | "normal" | "bonus"; gain: number }[] = [];

    for (const event of personEvents) {
      if (event.schemaVersion !== 1 || seenIds.has(event.id)) {
        continue;
      }
      seenIds.add(event.id);
      if (event.payload.type === "ExerciseLogged" && livingById.has(event.id)) {
        const list = byDay.get(event.localDate);
        if (list === undefined) {
          byDay.set(event.localDate, [event]);
        } else {
          list.push(event);
        }
      }
      if (event.payload.type === "MissionCompleted" && event.payload.won && event.payload.keyUsed && event.payload.missionId !== "welcome") {
        const ms = Date.parse(event.createdAt);
        const day = /^\d{4}-\d{2}-\d{2}$/u.test(event.localDate) ? event.localDate : berlinDate(Number.isFinite(ms) ? ms : 0);
        marks.push({ localDate: day, ms, id: event.id, kind: "spend", gain: 0 });
      }
    }
    for (const claim of uniqueGoalClaims(personEvents, personId)) {
      if (claim.keyDelta > 0) {
        const isWeeklyBonus = claim.keyDelta >= 2 || claim.goalId === "personal-all" || claim.goalId.startsWith("family-");
        const day = /^\d{4}-\d{2}-\d{2}$/u.test(claim.localDate) ? claim.localDate : berlinDate(Number.isFinite(claim.ms) ? claim.ms : 0);
        marks.push({
          localDate: day,
          ms: claim.ms,
          id: claim.id,
          kind: isWeeklyBonus ? "bonus" : "normal",
          gain: claim.keyDelta,
        });
      }
    }
    for (const [day, list] of byDay.entries()) {
      list.sort((left, right) => compareTimeId(Date.parse(left.createdAt), left.id, Date.parse(right.createdAt), right.id));
      const counts = new Map<string, number>();
      const completed = new Set<string>();
      let jogMinutes = 0;
      let firstAwarded = false;
      let secondAwarded = false;
      for (const event of list) {
        const norm = livingById.get(event.id);
        if (!norm || event.payload.type !== "ExerciseLogged") {
          continue;
        }
        const nextCount = (counts.get(norm.exercise) ?? 0) + 1;
        counts.set(norm.exercise, nextCount);
        if (norm.exercise === "JOG") {
          jogMinutes = roundJogMinutes(jogMinutes + norm.amount);
        }
        const completedThis = nextCount >= 3 || (norm.exercise === "JOG" && jogMinutes >= DAILY_KEY_JOG_MINUTES);
        if (completedThis && !completed.has(norm.exercise)) {
          completed.add(norm.exercise);
          const ms = Date.parse(event.createdAt);
          if (!firstAwarded) {
            firstAwarded = true;
            marks.push({ localDate: day, ms, id: event.id, kind: "normal", gain: 1 });
          }
          if (!secondAwarded && completed.size >= 3) {
            secondAwarded = true;
            marks.push({ localDate: day, ms, id: `${event.id}~bonus`, kind: "normal", gain: 1 });
          }
        }
      }
    }
    // Tagesgleiche Earn-Marks vor Spend-Marks sortieren (verhindert Same-Day-Void+Relog-Exploit ohne Cross-Day-Verzerrung).
    marks.sort((left, right) => {
      if (left.localDate !== right.localDate) {
        return left.localDate < right.localDate ? -1 : 1;
      }
      const leftSpend = left.kind === "spend" ? 1 : 0;
      const rightSpend = right.kind === "spend" ? 1 : 0;
      if (leftSpend !== rightSpend) {
        return leftSpend - rightSpend;
      }
      return compareTimeId(left.ms, left.id, right.ms, right.id);
    });

    let total = 0;
    for (const mark of marks) {
      if (mark.kind === "spend") {
        total = Math.max(0, total - 1);
      } else {
        total += mark.gain;
      }
    }
    return total;
  });
}

/** Nächste Etappe. Ohne Sieg ist sie 1. Mit Siegen ist sie der höchste Sieg plus 1, höchstens 500. */
export function stageOf(events: readonly GameEvent[], personId: string): number {
  return memoFrozen(stageOfCache, events, personId, () => {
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
    if (best === 0) {
      return 1;
    }
    return Math.min(STAGE_CAP, best + 1);
  });
}

/** Nichts, wenn das Gold fehlt, das Skill-Tier gesperrt ist, die Fähigkeit schon da ist oder sie von Anfang an gehört. */
export function planUnlock(
  events: readonly GameEvent[],
  personId: string,
  skillId: string,
  heroLevel = 99,
): { readonly skillId: SkillId; readonly goldSpent: number } | null {
  const skill = skillById(skillId);
  const owned = ownedSkillIds(events, personId);
  if (skill === undefined || !canUnlockSkill(skill.id, heroLevel, owned)) {
    return null;
  }
  if (goldOf(events, personId) < skill.gold) {
    return null;
  }
  return { skillId: skill.id, goldSpent: skill.gold };
}

/** Plant eine Gold-Aufwertung einer bereits gekauften Fähigkeit auf das nächste Level (max. 10). */
export function planSkillUpgrade(
  events: readonly GameEvent[],
  personId: string,
  skillId: string,
): { readonly skillId: SkillId; readonly toLevel: number; readonly goldSpent: number } | null {
  const skill = skillById(skillId);
  if (skill === undefined || !ownedSkillIds(events, personId).has(skill.id)) {
    return null;
  }
  const current = skillLevelsOf(events, personId)[skill.id] || 1;
  const cost = skillUpgradeCost(skill.id, current);
  if (cost === null || goldOf(events, personId) < cost) {
    return null;
  }
  return { skillId: skill.id, toLevel: current + 1, goldSpent: cost };
}

/**
 * Roter Punkt, nur solange ein Platz frei ist.
 * A: eine gekaufte Fähigkeit liegt in keinem Platz.
 * B: eine bezahlbare, noch nicht gekaufte Fähigkeit steht nicht in `seen`.
 * `seen` kommt vom Gerät. Die Funktion selbst speichert nichts.
 */
export function skillNudge(events: readonly GameEvent[], personId: string, seen: ReadonlySet<string> = new Set(), heroLevel = 99): boolean {
  const slots = loadoutOf(events, personId);
  const owned = ownedSkillIds(events, personId);
  const pSlots = passiveLoadoutOf(events, personId, heroLevel);
  const passiveCap = unlockedPassiveSlots(heroLevel);
  const hasFreePassive = pSlots.slice(0, passiveCap).some((slot) => slot === null);
  if (hasFreePassive && [...owned].some((id) => skillById(id)?.kind === "passive" && !pSlots.includes(id))) {
    return true;
  }
  if (!slots.some((slot) => slot === null)) {
    return false;
  }
  if ([...owned].some((id) => skillById(id)?.kind === "active" && !slots.includes(id))) {
    return true;
  }
  return SKILLS.some((skill) => skill.kind === "active" && planUnlock(events, personId, skill.id, heroLevel) !== null && !seen.has(skill.id));
}

export function projectGame(events: readonly GameEvent[], personId: string): GameView {
  return {
    gold: goldOf(events, personId),
    keys: keysOf(events, personId),
    stage: stageOf(events, personId),
  };
}

function uniqueGoalClaims(
  events: readonly GameEvent[],
  personId: string,
): { id: string; ms: number; localDate: string; goalId: string; goldDelta: number; keyDelta: 0 | 1 | 2 | 3 }[] {
  const seenIds = new Set<string>();
  const raw: { id: string; ms: number; localDate: string; goalId: string; key: string; goldDelta: number; keyDelta: 0 | 1 | 2 | 3 }[] = [];
  for (const event of events) {
    if (event.personId !== personId || event.payload.type !== "GoalClaimed" || seenIds.has(event.id)) {
      continue;
    }
    seenIds.add(event.id);
    raw.push({
      id: event.id,
      ms: Date.parse(event.createdAt),
      localDate: event.localDate,
      goalId: event.payload.goalId,
      key: `${event.payload.periodKey}:${event.payload.goalId}`,
      goldDelta: event.payload.goldDelta,
      keyDelta: event.payload.keyDelta,
    });
  }
  raw.sort((left, right) => compareTimeId(left.ms, left.id, right.ms, right.id));
  const seenKeys = new Set<string>();
  const unique: { id: string; ms: number; localDate: string; goalId: string; goldDelta: number; keyDelta: 0 | 1 | 2 | 3 }[] = [];
  for (const item of raw) {
    if (seenKeys.has(item.key)) {
      continue;
    }
    seenKeys.add(item.key);
    unique.push({
      id: item.id,
      ms: item.ms,
      localDate: item.localDate,
      goalId: item.goalId,
      goldDelta: item.goldDelta,
      keyDelta: item.keyDelta,
    });
  }
  return unique;
}

function goalGold(events: readonly GameEvent[], personId: string): number {
  let gold = 0;
  for (const claim of uniqueGoalClaims(events, personId)) {
    gold += claim.goldDelta;
  }
  return gold;
}

function missionGold(events: readonly GameEvent[], personId: string): number {
  const seen = new Set<string>();
  const acceptedWinterIds = new Set(acceptedWinterRuns(events, personId).map((ev) => ev.id));
  const acceptedSilvesterIds = new Set(acceptedSilvesterRuns(events, personId).map((ev) => ev.id));
  let firstWelcome: GameEvent | null = null;
  let gold = 0;
  for (const event of events) {
    if (event.schemaVersion === 1 && event.personId === personId && event.payload.type === "MissionCompleted" && !seen.has(event.id)) {
      seen.add(event.id);
      if (event.payload.missionId === "welcome") {
        if (
          firstWelcome === null ||
          compareTimeId(Date.parse(event.createdAt), event.id, Date.parse(firstWelcome.createdAt), firstWelcome.id) < 0
        ) {
          firstWelcome = event;
        }
        continue;
      }
      if (event.payload.missionId === WINTER_MISSION_ID && !acceptedWinterIds.has(event.id)) {
        continue;
      }
      if (event.payload.missionId === SILVESTER_ROCKET_MISSION_ID && !acceptedSilvesterIds.has(event.id)) {
        continue;
      }
      gold += event.payload.goldDelta;
    }
  }
  if (firstWelcome !== null && firstWelcome.payload.type === "MissionCompleted") {
    gold += firstWelcome.payload.goldDelta;
  }
  return gold;
}

function bossGold(events: readonly GameEvent[], personId: string): number {
  let gold = 0;
  for (const event of acceptedBossAttacks(events, personId)) {
    if (event.payload.type === "BossAttacked") {
      gold += event.payload.goldDelta;
    }
  }
  return gold;
}

function idleGold(events: readonly GameEvent[], personId: string): number {
  let gold = 0;
  for (const share of idleShares(events, personId)) {
    gold += share.gold;
  }
  return gold;
}

export type GoldPeriods = {
  readonly day: number;
  readonly week: number;
  readonly month: number;
  readonly year: number;
  readonly all: number;
};

const goldFoundCache = new WeakMap<readonly GameEvent[], Map<string, GoldPeriods>>();

/**
 * Gefundenes Gold (Missionen, Idle nach Berliner Kalendertag anteilig, Wochen-/Tagesziele) bis `asOf`.
 * Ohne Abzug der Ausgaben und ohne Zukunfts-Ereignisse nach `asOf`.
 */
export function goldFound(events: readonly GameEvent[], personId: string, asOf: string): GoldPeriods {
  return memoFrozen(goldFoundCache, events, `${personId}|${asOf}`, () => {
    const personEvents = eventsForPerson(events, personId);
    const weekStart = epochDay(plusDays(asOf, -(dayOfWeekValue(asOf) - 1)));
    const asOfDay = epochDay(asOf);
    const asOfMonth = asOf.slice(0, 7);
    const asOfYear = asOf.slice(0, 4);
    const acceptedWinterIds = new Set(acceptedWinterRuns(personEvents, personId).map((ev) => ev.id));
    const acceptedSilvesterIds = new Set(acceptedSilvesterRuns(personEvents, personId).map((ev) => ev.id));
    const acceptedBossIds = new Set(acceptedBossAttacks(personEvents, personId).map((ev) => ev.id));
    const seenMission = new Set<string>();
    let firstWelcome: GameEvent | null = null;
    const dated: { date: string; gold: number }[] = [];
    for (const event of personEvents) {
      if (event.schemaVersion !== 1 || event.personId !== personId || seenMission.has(event.id)) {
        continue;
      }
      if (event.payload.type === "MissionCompleted") {
        seenMission.add(event.id);
        if (event.payload.missionId === "welcome") {
          if (
            firstWelcome === null ||
            compareTimeId(Date.parse(event.createdAt), event.id, Date.parse(firstWelcome.createdAt), firstWelcome.id) < 0
          ) {
            firstWelcome = event;
          }
          continue;
        }
        if (event.payload.missionId === WINTER_MISSION_ID && !acceptedWinterIds.has(event.id)) {
          continue;
        }
        if (event.payload.missionId === SILVESTER_ROCKET_MISSION_ID && !acceptedSilvesterIds.has(event.id)) {
          continue;
        }
        dated.push({ date: event.localDate, gold: event.payload.goldDelta });
      } else if (event.payload.type === "BossAttacked" && acceptedBossIds.has(event.id)) {
        seenMission.add(event.id);
        dated.push({ date: event.localDate, gold: event.payload.goldDelta });
      }
    }
    if (firstWelcome !== null && firstWelcome.payload.type === "MissionCompleted") {
      dated.push({ date: firstWelcome.localDate, gold: firstWelcome.payload.goldDelta });
    }
    dated.push(...idleShares(personEvents, personId));
    for (const claim of uniqueGoalClaims(personEvents, personId)) {
      dated.push({ date: claim.localDate, gold: claim.goldDelta });
    }
    let todayGold = 0;
    let week = 0;
    let month = 0;
    let year = 0;
    let all = 0;
    for (const share of dated) {
      let day: number;
      try {
        day = epochDay(share.date);
      } catch {
        continue;
      }
      if (day > asOfDay) {
        continue;
      }
      all += share.gold;
      if (day === asOfDay) {
        todayGold += share.gold;
      }
      if (day >= weekStart) {
        week += share.gold;
      }
      if (share.date.slice(0, 7) === asOfMonth) {
        month += share.gold;
      }
      if (share.date.slice(0, 4) === asOfYear) {
        year += share.gold;
      }
    }
    return { day: todayGold, week, month, year, all };
  });
}

/** Findet exakt den UTC-Millisekunden-Start des nächsten Berliner Kalendertags nach `ms` (DST-sicher). */
function nextBerlinMidnightMs(ms: number, currentDate: string): number {
  let lo = ms;
  let hi = ms + 25 * 3_600_000;
  while (berlinDate(hi) === currentDate) {
    hi += 3_600_000;
  }
  while (hi - lo > 60_000) {
    const mid = Math.floor((lo + hi) / 2);
    if (berlinDate(mid) === currentDate) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  while (hi - lo > 1_000) {
    const mid = Math.floor((lo + hi) / 2);
    if (berlinDate(mid) === currentDate) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return hi;
}

/** Teilt ein unabgedecktes Idle-Intervall verlustfrei (Largest-Remainder) auf Berliner Kalendertage auf. */
function splitSpanByBerlinDay(startMs: number, endMs: number, spanGold: number): { date: string; gold: number }[] {
  if (spanGold <= 0 || endMs <= startMs) {
    return [];
  }
  const startDate = berlinDate(startMs);
  const endDate = berlinDate(endMs - 1);
  if (startDate === endDate) {
    return [{ date: startDate, gold: spanGold }];
  }
  const segments: { date: string; ms: number }[] = [];
  let cursor = startMs;
  let curDate = startDate;
  while (cursor < endMs) {
    const nextMid = nextBerlinMidnightMs(cursor, curDate);
    const segEnd = Math.min(endMs, nextMid);
    segments.push({ date: curDate, ms: segEnd - cursor });
    cursor = segEnd;
    if (cursor < endMs) {
      curDate = berlinDate(cursor);
    }
  }
  const totalMs = endMs - startMs;
  const allocated = segments.map((seg, idx) => {
    const exact = (spanGold * seg.ms) / totalMs;
    const whole = Math.floor(exact);
    return { idx, date: seg.date, whole, rem: exact - whole };
  });
  let rest = spanGold - allocated.reduce((sum, item) => sum + item.whole, 0);
  const byRem = [...allocated].sort((a, b) => b.rem - a.rem || a.idx - b.idx);
  for (let i = 0; i < byRem.length && rest > 0; i += 1) {
    const pick = byRem[i];
    if (pick) {
      pick.whole += 1;
      rest -= 1;
    }
  }
  return allocated.filter((item) => item.whole > 0).map((item) => ({ date: item.date, gold: item.whole }));
}

function idleShares(events: readonly GameEvent[], personId: string): { date: string; gold: number }[] {
  const seenIds = new Set<string>();
  const spans: { from: number; to: number; gold: number; id: string }[] = [];
  for (const event of events) {
    if (event.personId !== personId || event.payload.type !== "IdleCollected" || seenIds.has(event.id)) {
      continue;
    }
    seenIds.add(event.id);
    const from = Date.parse(event.payload.fromTs);
    const to = Date.parse(event.payload.toTs);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
      continue;
    }
    spans.push({ from, to, gold: event.payload.goldDelta, id: event.id });
  }
  spans.sort((left, right) => left.from - right.from || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  let covered = Number.NEGATIVE_INFINITY;
  const shares: { date: string; gold: number }[] = [];
  for (const span of spans) {
    const start = Math.max(span.from, covered);
    const length = span.to - span.from;
    if (start < span.to && length > 0) {
      const spanGold = Math.round((span.gold * (span.to - start)) / length);
      shares.push(...splitSpanByBerlinDay(start, span.to, spanGold));
    }
    if (span.to > covered) {
      covered = span.to;
    }
  }
  return shares;
}
