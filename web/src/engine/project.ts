import { amountAccepted, awardDay, baseValue, basisTenths, encodeExerciseAmount, formValue, levelForTenths, normalizedAmount, poolCapTenths, poolGainPerEmptyDayTenths, requiredTrainingDays, roundJogMinutes, seriesState, stepForm, trainingThresholdTenths, type SeriesState, afterWeek, kotlinDiv, weightedAttributeShares } from "./mechanics";
import { eventsForPerson, memoFrozen } from "./memo";
import { berlinDate, dayOfWeekValue, epochDay, fromEpochDay, plusDays } from "./time";

function dowFromDay(day: number): number {
  return ((((day + 3) % 7) + 7) % 7) + 1;
}
import { ATTRIBUTE_ORDER, EXERCISE_ORDER, isFamilyId, type Attribute, type AttributeScore, type BoardLine, type CharacterView, type Exercise, type ExercisePreview, type ExerciseRecord, type FamilyProjection, type GameEvent, type LookChoice, type LootItem, type Payload, type PeriodTenths, type PersonId, type PersonProjection } from "./types";
import { rosterOf } from "./roster";
import { isUlid } from "./ulid";

type ResolvedSet = {
  readonly id: string;
  readonly date: string;
  readonly exercise: Exercise;
  readonly amount: number;
};

type AllocatedPoint = {
  readonly id: string;
  readonly attribute: Attribute;
};

type Walked = {
  readonly view: CharacterView;
  readonly weekTenths: number;
  readonly periods: PeriodTenths;
  readonly activeDays: PeriodTenths;
  readonly dayTenths: readonly [number, number, number, number, number, number, number];
  readonly longestWeeks: number;
  readonly lastTraining: string | null;
  readonly bestDay: { readonly [E in Exercise]: number };
  readonly bestWeek: { readonly [E in Exercise]: number };
};

const PREVIEW_ID = "7ZZZZZZZZZZZZZZZZZZZZZZZZZ";
const PREVIEW_DEVICE = "7YYYYYYYYYYYYYYYYYYYYYYYYY";

/** Leben = 10 × (Stufe + Ausdauer gesamt). Ausdauer ist Grundwert + Training + Verteilt. */
export function lifeTotal(level: number, endurance: number): number {
  return 10 * (level + endurance);
}

export function project(events: readonly GameEvent[], today: string): FamilyProjection {
  const out: Record<PersonId, PersonProjection> = {};
  for (const member of rosterOf(events)) {
    const walked = walkPerson(member.id, events, today);
    out[member.id] = { view: walked.view, board: toBoard(walked, today), look: chosenLook(events, member.id, today) };
  }
  return out;
}

export function projectPerson(personId: string, events: readonly GameEvent[], today: string): CharacterView {
  return walkPerson(personId, events, today).view;
}

export function projectMember(personId: string, events: readonly GameEvent[], today: string): PersonProjection {
  const walked = walkPerson(personId, events, today);
  return { view: walked.view, board: toBoard(walked, today), look: chosenLook(events, personId, today) };
}

export function board(personId: string, events: readonly GameEvent[], today: string): BoardLine {
  const walked = walkPerson(personId, events, today);
  return toBoard(walked, today);
}

/** Level-up für die Oberfläche. Die Projektionswerte bleiben dieselben. */
export function leveledUp(before: CharacterView, after: CharacterView): boolean {
  return after.level > before.level;
}

/**
 * Was eine weitere Buchung am Stichtag ändern würde.
 * Dieselbe Projektion wie nach dem Speichern, inklusive Deckel, Serie und Pool.
 * `attributeDeltas` sind die Änderung der sichtbaren Gesamtwerte (Grundwert + Form + Punkte).
 */
export function preview(
  events: readonly GameEvent[],
  personId: PersonId,
  exercise: Exercise,
  amount: number,
  localDate: string,
  today: string,
): ExercisePreview {
  const before = projectPerson(personId, events, today);
  const encoded = encodeExerciseAmount(exercise, amount);
  const hypothetical: GameEvent = {
    id: PREVIEW_ID,
    personId,
    deviceId: PREVIEW_DEVICE,
    createdAt: `${today}T12:00:00Z`,
    localDate,
    schemaVersion: 1,
    payload: encoded.unit === "s" ? { type: "ExerciseLogged", exercise, amount: encoded.amount, unit: "s" } : { type: "ExerciseLogged", exercise, amount: encoded.amount },
  };
  const after = projectPerson(personId, [...events, hypothetical], today);
  const attributeDeltas = {} as { [A in Attribute]: number };
  for (const attribute of ATTRIBUTE_ORDER) {
    attributeDeltas[attribute] = after.attributes[attribute].total - before.attributes[attribute].total;
  }
  return {
    xpTenths: after.lifetimeTenths - before.lifetimeTenths,
    levelBefore: before.level,
    levelAfter: after.level,
    attributeDeltas,
  };
}

function toBoard(walked: Walked, asOf: string): BoardLine {
  const idle = walked.lastTraining === null || epochDay(asOf) - epochDay(walked.lastTraining) >= 7;
  const records = {} as { [E in Exercise]: ExerciseRecord };
  for (const exercise of EXERCISE_ORDER) {
    records[exercise] = { bestDay: walked.bestDay[exercise], bestWeek: walked.bestWeek[exercise] };
  }
  return {
    level: walked.view.level,
    lifetimeTenths: walked.view.lifetimeTenths,
    weekTenths: walked.weekTenths,
    periods: walked.periods,
    activeDays: walked.activeDays,
    dayTenths: walked.dayTenths,
    weeksInRow: walked.view.series.weeksInRow,
    longestWeeks: walked.longestWeeks,
    resting: idle,
    records,
  };
}

const walkedCache = new WeakMap<readonly GameEvent[], Map<string, Walked>>();
const sportTotalsCache = new WeakMap<readonly GameEvent[], Map<string, { readonly [E in Exercise]: AmountPeriods }>>();

function safeEpochDay(dateText: string): number | null {
  try {
    return epochDay(dateText);
  } catch {
    return null;
  }
}

function walkPerson(personId: string, events: readonly GameEvent[], asOf: string): Walked {
  if (!isFamilyId(personId)) {
    throw new Error("personId");
  }
  const asOfDay = epochDay(asOf);
  return memoFrozen(walkedCache, events, `${personId}|${asOf}`, () => {
    const personSource = eventsForPerson(events, personId);
    const forPerson = distinct(
      personSource.filter((event) => {
        if (sportEvent(event)) {
          return accepted(event) && epochDay(event.localDate) <= asOfDay;
        }
        const evDay = safeEpochDay(event.localDate);
        return evDay !== null && isUlid(event.id) && event.schemaVersion === 1 && event.deviceId.trim() !== "" && evDay <= asOfDay;
      }),
    );
    const mine = forPerson.filter((event) => sportEvent(event));
    const resolved = resolveSets(mine);
    const points = resolvePoints(mine);
    let firstDate: string | null = null;
    let firstDay = 0;
    for (const event of mine) {
      const evDay = epochDay(event.localDate);
      if (firstDate === null || evDay < firstDay) {
        firstDate = event.localDate;
        firstDay = evDay;
      }
    }
    if (firstDate === null) {
      return {
        view: character(0, seriesState(), 0, zeroAttr(), zeroAttr(), points),
        weekTenths: 0,
        periods: { day: 0, week: 0, month: 0, year: 0, all: 0 },
        activeDays: { day: 0, week: 0, month: 0, year: 0, all: 0 },
        dayTenths: [0, 0, 0, 0, 0, 0, 0],
        longestWeeks: 0,
        lastTraining: null,
        bestDay: zeroCounts(),
        bestWeek: zeroCounts(),
      };
    }
    const amounts = new Map<string, Map<Exercise, number>>();
    for (const set of resolved) {
      let day = amounts.get(set.date);
      if (!day) {
        day = new Map();
        amounts.set(set.date, day);
      }
      const next = (day.get(set.exercise) ?? 0) + set.amount;
      day.set(set.exercise, set.exercise === "JOG" ? roundJogMinutes(next) : next);
    }
    return walk(firstDate, asOf, amounts, points);
  });
}

function distinct(events: readonly GameEvent[]): GameEvent[] {
  const byId = new Map<string, GameEvent>();
  for (const event of events) {
    const prior = byId.get(event.id);
    if (!prior) {
      byId.set(event.id, event);
    } else if (!sameEvent(prior, event)) {
      throw new Error(`Kennung ${event.id} widerspricht dem Bestand.`);
    }
  }
  return [...byId.values()];
}

function sameEvent(left: GameEvent, right: GameEvent): boolean {
  return (
    left.id === right.id &&
    left.personId === right.personId &&
    left.deviceId === right.deviceId &&
    left.createdAt === right.createdAt &&
    left.localDate === right.localDate &&
    left.schemaVersion === right.schemaVersion &&
    samePayload(left.payload, right.payload)
  );
}

function samePayload(left: Payload, right: Payload): boolean {
  switch (left.type) {
    case "ExerciseLogged":
      return right.type === "ExerciseLogged" && left.exercise === right.exercise && left.amount === right.amount && left.unit === right.unit;
    case "EntryVoided":
      return right.type === "EntryVoided" && left.targetId === right.targetId;
    case "EntryCorrected":
      return right.type === "EntryCorrected" && left.targetId === right.targetId && left.amount === right.amount && left.unit === right.unit;
    case "PointAllocated":
      return right.type === "PointAllocated" && left.attribute === right.attribute;
    case "PointsReset":
      return right.type === "PointsReset" && left.goldSpent === right.goldSpent;
    case "LookChosen":
      return (
        right.type === "LookChosen" &&
        left.sex === right.sex &&
        left.hair === right.hair &&
        left.hairColor === right.hairColor &&
        left.eyeColor === right.eyeColor &&
        left.top === right.top &&
        left.pants === right.pants &&
        left.shoes === right.shoes
      );
    case "MissionCompleted":
      return right.type === "MissionCompleted" && sameMission(left, right);
    case "IdleCollected":
      return (
        right.type === "IdleCollected" &&
        left.fromTs === right.fromTs &&
        left.toTs === right.toTs &&
        left.rulesVersion === right.rulesVersion &&
        left.goldDelta === right.goldDelta &&
        sameMaterials(left.materials, right.materials) &&
        (left.rulesVersion === 1 || (right.rulesVersion === 2 && sameLoot(left.loot, right.loot)))
      );
    case "IdleAreaChosen":
      return right.type === "IdleAreaChosen" && left.areaId === right.areaId;
    case "ItemEquipped":
      return right.type === "ItemEquipped" && left.itemId === right.itemId && left.slot === right.slot;
    case "ItemUnequipped":
      return right.type === "ItemUnequipped" && left.slot === right.slot;
    case "ItemSold":
      return right.type === "ItemSold" && left.itemId === right.itemId && left.tier === right.tier && left.stage === right.stage;
    case "ItemUpgraded":
      return (
        right.type === "ItemUpgraded" &&
        left.itemId === right.itemId &&
        left.kind === right.kind &&
        left.ilvl === right.ilvl &&
        left.quality === right.quality &&
        left.goldSpent === right.goldSpent &&
        sameMaterials(left.bonus, right.bonus)
      );
    case "ChestBought":
      return (
        right.type === "ChestBought" &&
        left.stage === right.stage &&
        left.goldSpent === right.goldSpent &&
        sameLoot(left.loot, right.loot)
      );
    case "MarketListed":
      return (
        right.type === "MarketListed" &&
        left.listingId === right.listingId &&
        left.price === right.price &&
        sameLoot([left.item], [right.item])
      );
    case "MarketUnlisted":
      return right.type === "MarketUnlisted" && left.listingId === right.listingId;
    case "MarketBought":
      return (
        right.type === "MarketBought" &&
        left.listingId === right.listingId &&
        left.sellerId === right.sellerId &&
        left.price === right.price &&
        sameLoot([left.item], [right.item])
      );
    case "MarketSettled":
      return (
        right.type === "MarketSettled" &&
        left.listingId === right.listingId &&
        left.buyerId === right.buyerId &&
        left.price === right.price
      );
    case "SkillUnlocked":
      return right.type === "SkillUnlocked" && left.skillId === right.skillId && left.goldSpent === right.goldSpent;
    case "SkillUpgraded":
      return (
        right.type === "SkillUpgraded" &&
        left.skillId === right.skillId &&
        left.toLevel === right.toLevel &&
        left.goldSpent === right.goldSpent
      );
    case "SkillLoadoutChosen":
      return right.type === "SkillLoadoutChosen" && left.slots.length === right.slots.length && left.slots.every((slot, index) => slot === right.slots[index]);
    case "PassiveLoadoutChosen":
      return right.type === "PassiveLoadoutChosen" && left.slots.length === right.slots.length && left.slots.every((slot, index) => slot === right.slots[index]);
    case "MemberAdded":
      return right.type === "MemberAdded" && left.memberId === right.memberId && left.name === right.name && left.role === right.role;
    case "MemberUpdated":
      return right.type === "MemberUpdated" && left.memberId === right.memberId && left.name === right.name && left.archived === right.archived;
    case "GoalClaimed":
      return (
        right.type === "GoalClaimed" &&
        left.goalId === right.goalId &&
        left.periodKey === right.periodKey &&
        left.goldDelta === right.goldDelta &&
        left.keyDelta === right.keyDelta
      );
    case "BossAttacked":
      return (
        right.type === "BossAttacked" &&
        left.bossId === right.bossId &&
        left.weekKey === right.weekKey &&
        left.damage === right.damage &&
        left.durationS === right.durationS &&
        left.goldDelta === right.goldDelta
      );
    case "CompanionChosen":
      return right.type === "CompanionChosen" && left.companionId === right.companionId;
    case "CompanionSkillUpgraded":
      return (
        right.type === "CompanionSkillUpgraded" &&
        left.companionId === right.companionId &&
        left.skillId === right.skillId &&
        left.toLevel === right.toLevel &&
        left.goldSpent === right.goldSpent
      );
    case "CompanionSkillSelected":
      return (
        right.type === "CompanionSkillSelected" &&
        left.companionId === right.companionId &&
        left.row === right.row &&
        left.skillId === right.skillId
      );
    case "CharmAwarded":
      return (
        right.type === "CharmAwarded" &&
        left.charmId === right.charmId &&
        left.source === right.source &&
        left.year === right.year
      );
    case "CharmEquipped":
      return right.type === "CharmEquipped" && left.charmId === right.charmId;
  }
}

function sportEvent(event: GameEvent): boolean {
  const type = event.payload.type;
  return type === "ExerciseLogged" || type === "EntryVoided" || type === "EntryCorrected" || type === "PointAllocated" || type === "PointsReset";
}

function sameMission(left: Payload & { type: "MissionCompleted" }, right: Payload & { type: "MissionCompleted" }): boolean {
  const shared =
    left.missionId === right.missionId &&
    left.stage === right.stage &&
    left.stars === right.stars &&
    left.won === right.won &&
    left.durationS === right.durationS &&
    left.rulesVersion === right.rulesVersion &&
    left.goldDelta === right.goldDelta &&
    sameLoot(left.loot, right.loot);
  if (!shared || left.won !== right.won) {
    return false;
  }
  if (left.won && right.won) {
    return left.keyUsed === right.keyUsed;
  }
  return true;
}

function sameLoot(left: readonly LootItem[], right: readonly LootItem[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((item, index) => {
    const other = right[index];
    return (
      other !== undefined &&
      item.itemId === other.itemId &&
      item.slot === other.slot &&
      item.ilvl === other.ilvl &&
      item.quality === other.quality &&
      item.uniqueId === other.uniqueId &&
      sameMaterials(item.bonus ?? {}, other.bonus ?? {})
    );
  });
}

function sameMaterials(left: Readonly<Record<string, number>>, right: Readonly<Record<string, number>>): boolean {
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key]);
}

/** Letztes LookChosen nach (createdAt, id). Zählt nicht in XP, Tagen oder Serien. */
export function chosenLook(events: readonly GameEvent[], personId: string, today: string): LookChoice | null {
  const asOfDay = epochDay(today);
  let best: GameEvent | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const event of events) {
    if (event.personId !== personId || event.payload.type !== "LookChosen" || !accepted(event) || epochDay(event.localDate) > asOfDay) {
      continue;
    }
    const ms = Date.parse(event.createdAt);
    if (best === null || ms > bestMs || (ms === bestMs && event.id > best.id)) {
      best = event;
      bestMs = ms;
    }
  }
  if (best === null || best.payload.type !== "LookChosen") {
    return null;
  }
  const body = best.payload;
  return {
    sex: body.sex,
    hair: body.hair,
    hairColor: body.hairColor,
    eyeColor: body.eyeColor,
    top: body.top,
    pants: body.pants,
    shoes: body.shoes,
  };
}

function resolveSets(events: readonly GameEvent[]): ResolvedSet[] {
  const logged: ResolvedSet[] = [];
  const voidedByTarget = new Map<string, string[]>();
  const correctionsByTarget = new Map<string, { id: string; createdAt: string; amount: number; unit?: "s" }[]>();
  for (const event of events) {
    if (event.payload.type === "ExerciseLogged") {
      logged.push({
        id: event.id,
        date: event.localDate,
        exercise: event.payload.exercise,
        amount: normalizedAmount(event.payload.exercise, event.payload.amount, event.payload.unit),
      });
    } else if (event.payload.type === "EntryVoided") {
      const list = voidedByTarget.get(event.payload.targetId);
      if (list === undefined) {
        voidedByTarget.set(event.payload.targetId, [event.createdAt]);
      } else {
        list.push(event.createdAt);
      }
    } else if (event.payload.type === "EntryCorrected") {
      const item = { id: event.id, createdAt: event.createdAt, amount: event.payload.amount, unit: event.payload.unit };
      const list = correctionsByTarget.get(event.payload.targetId);
      if (list === undefined) {
        correctionsByTarget.set(event.payload.targetId, [item]);
      } else {
        list.push(item);
      }
    }
  }
  const resolved: ResolvedSet[] = [];
  for (const set of logged) {
    const voids = voidedByTarget.get(set.id);
    if (voids !== undefined && voids.some((createdAt) => withinCorrectionWindow(set.date, createdAt))) {
      continue;
    }
    let correctionId: string | null = null;
    let amount = set.amount;
    const corrections = correctionsByTarget.get(set.id);
    if (corrections !== undefined) {
      for (const other of corrections) {
        if (other.unit === "s" && set.exercise !== "JOG") {
          continue;
        }
        const normalized = normalizedAmount(set.exercise, other.amount, other.unit);
        if (!withinCorrectionWindow(set.date, other.createdAt) || !amountAccepted(set.exercise, normalized)) {
          continue;
        }
        if (correctionId === null || other.id > correctionId) {
          correctionId = other.id;
          amount = normalized;
        }
      }
    }
    resolved.push({ ...set, amount });
  }
  return resolved;
}

function resolvePoints(events: readonly GameEvent[]): AllocatedPoint[] {
  const relevant = events
    .filter((event) => event.payload.type === "PointAllocated" || event.payload.type === "PointsReset")
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  const out: AllocatedPoint[] = [];
  for (const event of relevant) {
    if (event.payload.type === "PointsReset") {
      out.length = 0;
    } else if (event.payload.type === "PointAllocated") {
      out.push({ id: event.id, attribute: event.payload.attribute });
    }
  }
  return out;
}

function walk(
  firstDate: string,
  asOf: string,
  amounts: ReadonlyMap<string, ReadonlyMap<Exercise, number>>,
  points: readonly AllocatedPoint[],
): Walked {
  let lifetime = 0;
  let pool = 0;
  let series: SeriesState = seriesState();
  let emptyStreak = 0;
  let dayTenthsToday = 0;
  let weekTenths = 0;
  let monthTenths = 0;
  let yearTenths = 0;
  let activeToday = 0;
  let activeWeek = 0;
  let activeMonth = 0;
  let activeYear = 0;
  let activeAll = 0;
  const dayTenths: [number, number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0, 0];
  let longestWeeks = 0;
  let lastTraining: string | null = null;
  const basis = zeroAttr();
  const storage = zeroAttr();
  const bestDay = zeroCounts();
  const bestWeek = zeroCounts();
  const weekBucket = zeroCounts();
  const asOfDay = epochDay(asOf);
  const asOfMondayDay = asOfDay - (dowFromDay(asOfDay) - 1);
  const asOfMonth = asOf.slice(0, 7);
  const asOfYear = asOf.slice(0, 4);
  const firstDay = epochDay(firstDate);
  let cursorDay = firstDay;
  while (cursorDay <= asOfDay) {
    const mondayDay = cursorDay - (dowFromDay(cursorDay) - 1);
    const sundayDay = mondayDay + 6;
    const weekEndDay = sundayDay < asOfDay ? sundayDay : asOfDay;
    const partialFirst = cursorDay === firstDay && firstDay > mondayDay;
    const levelAtMonday = levelForTenths(lifetime);
    let trainingDays = 0;
    let qualifyingEmpty = 0;
    for (let dayIdx = cursorDay; dayIdx <= weekEndDay; dayIdx += 1) {
      const day = fromEpochDay(dayIdx);
      const dayAmounts = amounts.get(day);
      let dayBasis = 0;
      let trained = false;
      const share = zeroAttr();
      for (const exercise of EXERCISE_ORDER) {
        const amount = dayAmounts?.get(exercise) ?? 0;
        const tenths = basisTenths(exercise, amount);
        dayBasis += tenths;
        const shares = weightedAttributeShares(exercise, tenths);
        for (const attribute of ATTRIBUTE_ORDER) {
          share[attribute] += shares[attribute];
        }
        if (amount > bestDay[exercise]) {
          bestDay[exercise] = amount;
        }
        const nextWeek = weekBucket[exercise] + amount;
        weekBucket[exercise] = exercise === "JOG" ? roundJogMinutes(nextWeek) : nextWeek;
        if (amount > 0) {
          trained = true;
        }
      }
      const capScale = dayBasis > 10_000 ? 10_000 / dayBasis : 1;
      for (const attribute of ATTRIBUTE_ORDER) {
        const cappedShare = capScale < 1 ? Math.trunc(share[attribute] * capScale) : share[attribute];
        basis[attribute] += cappedShare;
        storage[attribute] = stepForm(storage[attribute], cappedShare / 10);
      }
      if (trained) {
        lastTraining = day;
        activeAll += 1;
        if (dayIdx === asOfDay) {
          activeToday += 1;
        }
        if (dayIdx >= asOfMondayDay) {
          activeWeek += 1;
        }
        if (day.slice(0, 7) === asOfMonth) {
          activeMonth += 1;
        }
        if (day.slice(0, 4) === asOfYear) {
          activeYear += 1;
        }
      }
      if (!dayAmounts || dayAmounts.size === 0) {
        emptyStreak += 1;
        if (emptyStreak >= 4) {
          qualifyingEmpty += 1;
        }
      } else {
        emptyStreak = 0;
      }
      if (dayBasis >= trainingThresholdTenths(levelAtMonday)) {
        trainingDays += 1;
      }
      const award = awardDay(dayBasis, series.bonus, pool);
      pool = award.poolRemainingTenths;
      lifetime += award.totalTenths;
      if (dayIdx === asOfDay) {
        dayTenthsToday += award.totalTenths;
      }
      if (dayIdx >= asOfMondayDay) {
        weekTenths += award.totalTenths;
        dayTenths[dowFromDay(dayIdx) - 1] += award.totalTenths;
      }
      if (day.slice(0, 7) === asOfMonth) {
        monthTenths += award.totalTenths;
      }
      if (day.slice(0, 4) === asOfYear) {
        yearTenths += award.totalTenths;
      }
    }
    for (const exercise of EXERCISE_ORDER) {
      const bucket = weekBucket[exercise];
      if (bucket > bestWeek[exercise]) {
        bestWeek[exercise] = bucket;
      }
      weekBucket[exercise] = 0;
    }
    if (asOfDay > sundayDay && !partialFirst) {
      const fulfilled = trainingDays >= requiredTrainingDays(levelAtMonday);
      if (!fulfilled) {
        const gain = qualifyingEmpty * poolGainPerEmptyDayTenths(levelAtMonday);
        pool = Math.min(pool + gain, poolCapTenths(levelAtMonday));
      }
      series = afterWeek(series, fulfilled);
      if (series.weeksInRow > longestWeeks) {
        longestWeeks = series.weeksInRow;
      }
    }
    cursorDay = sundayDay + 1;
  }
  return {
    view: character(lifetime, series, pool, basis, storage, points),
    weekTenths,
    periods: { day: dayTenthsToday, week: weekTenths, month: monthTenths, year: yearTenths, all: lifetime },
    activeDays: { day: activeToday, week: activeWeek, month: activeMonth, year: activeYear, all: activeAll },
    dayTenths,
    longestWeeks,
    lastTraining,
    bestDay,
    bestWeek,
  };
}

function character(
  lifetime: number,
  series: SeriesState,
  pool: number,
  basis: { readonly [A in Attribute]: number },
  storage: { readonly [A in Attribute]: number },
  points: readonly AllocatedPoint[],
): CharacterView {
  const level = levelForTenths(lifetime);
  const valid = points.slice(0, Math.max(0, level - 1));
  const counted: { [A in Attribute]: number } = { STR: 0, DEX: 0, DEF: 0, END: 0 };
  for (const point of valid) {
    counted[point.attribute] += 1;
  }
  const scores = {} as { [A in Attribute]: AttributeScore };
  for (const attribute of ATTRIBUTE_ORDER) {
    const base = baseValue(basis[attribute]);
    const stored = storage[attribute];
    const form = formValue(stored, base);
    const allocated = counted[attribute];
    scores[attribute] = {
      base,
      form,
      points: allocated,
      total: base + form + allocated,
      formStorage: stored,
    };
  }
  const endurance = scores.END.total;
  const strength = scores.STR.total;
  return {
    lifetimeTenths: lifetime,
    level,
    series,
    poolTenths: pool,
    attributes: scores,
    lifePoints: lifeTotal(level, endurance),
    armor: scores.DEF.total,
    attack: strength,
    damage: kotlinDiv(strength, 5),
  };
}

function accepted(event: GameEvent): boolean {
  if (!isUlid(event.id) || event.schemaVersion !== 1 || event.deviceId.trim() === "") {
    return false;
  }
  if (!localDateAccepted(event.localDate, event.createdAt)) {
    return false;
  }
  switch (event.payload.type) {
    case "ExerciseLogged":
      if (event.payload.unit === "s" && event.payload.exercise !== "JOG") {
        return false;
      }
      return amountAccepted(event.payload.exercise, normalizedAmount(event.payload.exercise, event.payload.amount, event.payload.unit));
    case "EntryVoided":
      return isUlid(event.payload.targetId);
    case "EntryCorrected":
      return isUlid(event.payload.targetId);
    case "PointAllocated":
      return true;
    case "PointsReset":
      return true;
    case "LookChosen":
      return true;
    case "MissionCompleted":
      return true;
    case "IdleCollected":
      return true;
    case "IdleAreaChosen":
      return true;
    case "ItemEquipped":
      return true;
    case "ItemUnequipped":
      return true;
    case "ItemSold":
      return true;
    case "ItemUpgraded":
      return true;
    case "ChestBought":
      return true;
    case "MarketListed":
      return true;
    case "MarketUnlisted":
      return true;
    case "MarketBought":
      return true;
    case "MarketSettled":
      return true;
    case "SkillUnlocked":
      return true;
    case "SkillUpgraded":
      return true;
    case "SkillLoadoutChosen":
      return true;
    case "PassiveLoadoutChosen":
      return true;
    case "MemberAdded":
      return true;
    case "MemberUpdated":
      return true;
    case "GoalClaimed":
      return true;
    case "BossAttacked":
      return true;
    case "CompanionChosen":
      return true;
    case "CompanionSkillUpgraded":
      return true;
    case "CompanionSkillSelected":
      return true;
    case "CharmAwarded":
      return true;
    case "CharmEquipped":
      return true;
  }
}

function localDateAccepted(localDate: string, createdAt: string): boolean {
  const ms = Date.parse(createdAt);
  if (!Number.isFinite(ms)) {
    return false;
  }
  try {
    const age = epochDay(berlinDate(ms)) - epochDay(localDate);
    return age === 0 || age === 1;
  } catch {
    return false;
  }
}

function withinCorrectionWindow(targetDate: string, createdAt: string): boolean {
  const age = epochDay(berlinDate(Date.parse(createdAt))) - epochDay(targetDate);
  return age >= 0 && age <= 7;
}

function zeroAttr(): { [A in Attribute]: number } {
  return { STR: 0, DEX: 0, DEF: 0, END: 0 };
}

function zeroCounts(): { [E in Exercise]: number } {
  return { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 0 };
}

export type AmountPeriods = {
  readonly day: number;
  readonly week: number;
  readonly month: number;
  readonly year: number;
  readonly all: number;
};

/** Wiederholungen, Sekunden oder Minuten je Sportart. Dieselbe Annahme wie die XP-Zeile, ohne sie zu verändern. */
export function sportTotals(personId: string, events: readonly GameEvent[], asOf: string): { readonly [E in Exercise]: AmountPeriods } {
  if (!isFamilyId(personId)) {
    throw new Error("personId");
  }
  const asOfDay = epochDay(asOf);
  return memoFrozen(sportTotalsCache, events, `${personId}|${asOf}`, () => {
    const totals = zeroCounts();
    const dayCounts = zeroCounts();
    const week = zeroCounts();
    const month = zeroCounts();
    const year = zeroCounts();
    const weekStart = epochDay(plusDays(asOf, -(dayOfWeekValue(asOf) - 1)));
    const asOfMonth = asOf.slice(0, 7);
    const asOfYear = asOf.slice(0, 4);
    const mine = distinct(
      eventsForPerson(events, personId).filter(
        (event) => sportEvent(event) && accepted(event) && epochDay(event.localDate) <= asOfDay,
      ),
    );
    for (const set of resolveSets(mine)) {
      const day = epochDay(set.date);
      const addTo = (bucket: { [E in Exercise]: number }) => {
        const next = bucket[set.exercise] + set.amount;
        bucket[set.exercise] = set.exercise === "JOG" ? roundJogMinutes(next) : next;
      };
      addTo(totals);
      if (day === asOfDay) {
        addTo(dayCounts);
      }
      if (day >= weekStart) {
        addTo(week);
      }
      if (set.date.slice(0, 7) === asOfMonth) {
        addTo(month);
      }
      if (set.date.slice(0, 4) === asOfYear) {
        addTo(year);
      }
    }
    const pack = (exercise: Exercise): AmountPeriods => ({
      day: dayCounts[exercise],
      week: week[exercise],
      month: month[exercise],
      year: year[exercise],
      all: totals[exercise],
    });
    return {
      PUSHUP: pack("PUSHUP"),
      SQUAT: pack("SQUAT"),
      SITUP: pack("SITUP"),
      PLANK: pack("PLANK"),
      JOG: pack("JOG"),
    };
  });
}
