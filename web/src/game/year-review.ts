import { EXERCISE_ORDER, envelopeAccepted, isQualifyingSet, projectMember, roundJogMinutes, type Exercise, type GameEvent, type LookChoice, type PersonId } from "../engine";
import { livingEntries } from "../engine/entries";
import { eventsForPerson, memoFrozen } from "../engine/memo";
import { rosterOf } from "../engine/roster";
import { WINTER_MISSION_ID, acceptedWinterRuns } from "./events";
import { acceptedBossAttacks } from "./family-boss";

export type YearReviewMember = {
  readonly personId: PersonId;
  readonly name: string;
  readonly look: LookChoice | null;
  readonly level: number;
  readonly totalSets: number;
  readonly activeDays: number;
  readonly totalUnits: number;
};

export type YearReview = {
  readonly year: number;
  readonly personal: {
    readonly totalsByExercise: Readonly<Record<Exercise, number>>;
    readonly setsByExercise: Readonly<Record<Exercise, number>>;
    readonly totalSets: number;
    readonly activeDays: number;
    readonly favoriteExercise: Exercise | null;
    readonly missionsWon: number;
    readonly bossesDefeated: number;
    readonly familyBossRounds: number;
    readonly uniquesFound: number;
    readonly level: number;
  };
  readonly family: {
    readonly totalsByExercise: Readonly<Record<Exercise, number>>;
    readonly totalSets: number;
    readonly activeDays: number;
    readonly familyBossRounds: number;
    readonly members: readonly YearReviewMember[];
  };
};

const yearReviewCache = new WeakMap<readonly GameEvent[], Map<string, YearReview>>();

function emptyExerciseRecord(): Record<Exercise, number> {
  return { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 0 };
}

/**
 * Aggregiert rein lokal aus dem bestehenden Journal den Jahresrückblick (Sportjahr, Abenteuer, Familie)
 * für ein bestimmtes Kalenderjahr `year` bis einschl. `berlinDay`.
 */
export function projectYearReview(
  events: readonly GameEvent[],
  personId: PersonId,
  year: number,
  berlinDay: string,
): YearReview {
  return memoFrozen(yearReviewCache, events, `${personId}|${year}|${berlinDay}`, () => {
    const start = `${year}-01-01`;
    const end = `${year}-12-31`;
    const upper = berlinDay < end ? berlinDay : end;

    const personalTotals = emptyExerciseRecord();
    const personalSets = emptyExerciseRecord();
    const personalDaySet = new Set<string>();
    const familyTotals = emptyExerciseRecord();
    const familyDaySet = new Set<string>();
    let personalTotalSets = 0;
    let familyTotalSets = 0;

    const membersRaw = rosterOf(events).filter((member) => !member.archived);
    const activeMemberIds = new Set(membersRaw.map((member) => member.id));
    const memberReview: YearReviewMember[] = [];

    for (const member of membersRaw) {
      const mTotals = emptyExerciseRecord();
      const mDays = new Set<string>();
      let mSets = 0;
      let mUnits = 0;
      for (const entry of livingEntries(events, member.id, berlinDay)) {
        if (entry.localDate < start || entry.localDate > upper) {
          continue;
        }
        const amt = entry.exercise === "JOG" ? roundJogMinutes(entry.amount) : Math.round(entry.amount);
        mTotals[entry.exercise] += amt;
        familyTotals[entry.exercise] += amt;
        mUnits += entry.exercise === "JOG" ? Math.round(amt) : amt;
        if (isQualifyingSet(entry.exercise, entry.amount)) {
          mSets += 1;
          familyTotalSets += 1;
          mDays.add(entry.localDate);
          familyDaySet.add(entry.localDate);
          if (member.id === personId) {
            personalSets[entry.exercise] += 1;
            personalTotalSets += 1;
            personalDaySet.add(entry.localDate);
          }
        }
        if (member.id === personId) {
          personalTotals[entry.exercise] += amt;
        }
      }
      const proj = projectMember(member.id, events, berlinDay);
      memberReview.push({
        personId: member.id,
        name: member.name,
        look: proj.look,
        level: proj.view.level,
        totalSets: mSets,
        activeDays: mDays.size,
        totalUnits: Math.round(mUnits),
      });
    }

    // Fallback, falls `personId` noch nicht oder archiviert im Roster steht
    if (!activeMemberIds.has(personId)) {
      for (const entry of livingEntries(events, personId, berlinDay)) {
        if (entry.localDate < start || entry.localDate > upper) {
          continue;
        }
        const amt = entry.exercise === "JOG" ? roundJogMinutes(entry.amount) : Math.round(entry.amount);
        personalTotals[entry.exercise] += amt;
        if (isQualifyingSet(entry.exercise, entry.amount)) {
          personalSets[entry.exercise] += 1;
          personalTotalSets += 1;
          personalDaySet.add(entry.localDate);
        }
      }
    }

    personalTotals.JOG = Math.round(personalTotals.JOG);
    familyTotals.JOG = Math.round(familyTotals.JOG);

    let favoriteExercise: Exercise | null = null;
    let bestSets = 0;
    let bestAmount = -1;
    for (const ex of EXERCISE_ORDER) {
      const sets = personalSets[ex];
      const amt = personalTotals[ex];
      if (sets > bestSets || (sets > 0 && sets === bestSets && amt > bestAmount)) {
        bestSets = sets;
        bestAmount = amt;
        favoriteExercise = ex;
      }
    }

    // Abenteuer-Zahlen für `personId` und gemeinsame Familienboss-Runden
    let missionsWon = 0;
    let bossesDefeated = 0;
    let personalBossRounds = 0;
    let familyBossRounds = 0;
    let uniquesFound = 0;

    const seenMissionIds = new Set<string>();
    const seenLootIds = new Set<string>();
    const seenUniqueIds = new Set<string>();

    for (const event of acceptedBossAttacks(events)) {
      if (event.localDate < start || event.localDate > upper) {
        continue;
      }
      if (activeMemberIds.has(event.personId)) {
        familyBossRounds += 1;
      }
      if (event.personId === personId) {
        personalBossRounds += 1;
      }
    }

    for (const event of acceptedWinterRuns(events, personId)) {
      if (event.localDate >= start && event.localDate <= upper && event.payload.type === "MissionCompleted" && event.payload.won) {
        bossesDefeated += 1;
      }
    }

    for (const event of eventsForPerson(events, personId)) {
      const t = event.payload.type;
      if (t !== "MissionCompleted" && t !== "IdleCollected" && t !== "ChestBought") {
        continue;
      }
      if (event.localDate < start || event.localDate > upper || !envelopeAccepted(event)) {
        continue;
      }
      if (t === "MissionCompleted" && !seenMissionIds.has(event.id)) {
        seenMissionIds.add(event.id);
        const p = event.payload;
        if (p.won && p.missionId !== "welcome" && p.missionId !== "ring-drop" && p.missionId !== WINTER_MISSION_ID && !p.missionId.startsWith("event-")) {
          missionsWon += 1;
          if (p.stage % 10 === 0) {
            bossesDefeated += 1;
          }
        }
      }
      if ("loot" in event.payload && !seenLootIds.has(event.id)) {
        seenLootIds.add(event.id);
        for (const item of event.payload.loot) {
          if (item.uniqueId && !seenUniqueIds.has(item.uniqueId)) {
            seenUniqueIds.add(item.uniqueId);
            uniquesFound += 1;
          }
        }
      }
    }

    // Sicherstellen, dass Ereignisse der eigenen Person auch ohne obige Roster-Prüfung konsistent bleiben
    const personalProj = projectMember(personId, events, berlinDay);
    memberReview.sort((a, b) => b.totalSets - a.totalSets || b.activeDays - a.activeDays || a.name.localeCompare(b.name));

    return {
      year,
      personal: {
        totalsByExercise: personalTotals,
        setsByExercise: personalSets,
        totalSets: personalTotalSets,
        activeDays: personalDaySet.size,
        favoriteExercise,
        missionsWon,
        bossesDefeated,
        familyBossRounds: personalBossRounds,
        uniquesFound,
        level: personalProj.view.level,
      },
      family: {
        totalsByExercise: familyTotals,
        totalSets: familyTotalSets,
        activeDays: familyDaySet.size,
        familyBossRounds,
        members: memberReview,
      },
    };
  });
}
