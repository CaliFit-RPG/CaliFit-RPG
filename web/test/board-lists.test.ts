import { describe, expect, it } from "vitest";
import { board, sportTotals, type Exercise, type GameEvent, type PersonId } from "../src/engine";
import { epochDay as epochDayOf } from "../src/engine/time";
import { goldOf } from "../src/game/project-game";
import { goldFound } from "../src/game/project-game";
import { correctEvent, exerciseEvent, missionEvent, skillUnlockEvent, voidEvent } from "../src/ui/journal";
import { formatBoardValue, missionRankValue, PERIODS, rankMetric, shownPeriod } from "../src/ui/board-model";
import { formatBoardJog, formatBoardPlank, formatCount } from "../src/ui/board-format";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const SPACE = "\u00a0";

function at(day: string, hour = 10): number {
  return Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
}

function logged(person: PersonId, exercise: Exercise, amount: number, day: string, hour = 10): GameEvent {
  return exerciseEvent({ personId: person, deviceId: DEVICE, exercise, amount, localDate: day, nowMs: at(day, hour) });
}

describe("Zahlenformat", () => {
  const counts: readonly [number, string][] = [
    [0, "0"],
    [999, "999"],
    [9999, "9999"],
    [10000, "10k"],
    [10099, "10k"],
    [10100, "10,1k"],
    [12345, "12,3k"],
    [99999, "99,9k"],
    [100000, "100k"],
    [123456, "123k"],
    [999999, "999k"],
    [1000000, `1${SPACE}Mio`],
    [1234567, `1,2${SPACE}Mio`],
    [9999999, `9,9${SPACE}Mio`],
    [10000000, `10${SPACE}Mio`],
  ];

  it("schneidet ab 10 000 ab und rundet nicht", () => {
    for (const [value, text] of counts) {
      expect(formatCount(value), String(value)).toBe(text);
    }
    expect(formatCount(-1)).toBe("0");
    expect(formatCount(Number.NaN)).toBe("0");
    expect(formatCount(10.9)).toBe("10");
    expect(formatCount(10001.9)).toBe("10k");
  });

  it("formatiert Plank und Joggen", () => {
    const plank: readonly [number, string][] = [
      [0, "0:00"],
      [59, "0:59"],
      [3599, "59:59"],
      [5999, "99:59"],
      [6000, "1:40h"],
      [45000, "12:30h"],
      [360000, "100h"],
    ];
    for (const [value, text] of plank) {
      expect(formatBoardPlank(value), String(value)).toBe(text);
    }
    const jog: readonly [number, string][] = [
      [0, "0m"],
      [45, "45m"],
      [99, "99m"],
      [100, "1:40h"],
      [760, "12:40h"],
      [6000, "100h"],
    ];
    for (const [value, text] of jog) {
      expect(formatBoardJog(value), String(value)).toBe(text);
    }
    expect(formatBoardPlank(-3)).toBe("0:00");
    expect(formatBoardJog(Number.NaN)).toBe("0m");
    expect(formatBoardPlank(59.9)).toBe("0:59");
  });
});

describe("Sport-Summen", () => {
  it("zählt angenommene Sätze und lässt die XP-Zeile unberührt", () => {
    const events = [logged("Held1", "PUSHUP", 12, "2026-06-15"), logged("Held1", "JOG", 40, "2026-06-15"), logged("Held2", "SQUAT", 8, "2026-06-15")];
    const mine = sportTotals("Held1", events, "2026-06-15");
    expect(mine.PUSHUP.all).toBe(12);
    expect(mine.JOG.all).toBe(40);
    expect(mine.SQUAT.all).toBe(0);
    expect(sportTotals("Held2", events, "2026-06-15").SQUAT.all).toBe(8);
    expect(board("Held1", events, "2026-06-15").periods.all).toBeGreaterThan(0);
    const summed = (["PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"] as const).reduce((sum, exercise) => sum + mine[exercise].all, 0);
    expect(summed).toBe(52);
  });

  it("streicht eine Rücknahme und nimmt die letzte Korrektur in sieben Tagen", () => {
    const set = logged("Held1", "PUSHUP", 20, "2026-06-15");
    const undone = voidEvent({ personId: "Held1", deviceId: DEVICE, targetId: set.id, nowMs: at("2026-06-15", 12) });
    expect(sportTotals("Held1", [set, undone], "2026-06-15").PUSHUP.all).toBe(0);
    const late = voidEvent({ personId: "Held1", deviceId: DEVICE, targetId: set.id, nowMs: at("2026-06-23", 12) });
    expect(sportTotals("Held1", [set, late], "2026-06-23").PUSHUP.all).toBe(20);
    const fixed = correctEvent({ personId: "Held1", deviceId: DEVICE, targetId: set.id, amount: 35, nowMs: at("2026-06-16", 12) });
    expect(sportTotals("Held1", [set, fixed], "2026-06-16").PUSHUP.all).toBe(35);
    const stale = correctEvent({ personId: "Held1", deviceId: DEVICE, targetId: set.id, amount: 35, nowMs: at("2026-06-23", 12) });
    expect(sportTotals("Held1", [set, stale], "2026-06-23").PUSHUP.all).toBe(20);
  });

  it("lässt Alter 2 und ein Zukunftsdatum aus, Alter 0 und 1 zählen", () => {
    const same = logged("Held1", "SITUP", 5, "2026-06-15");
    const next = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "SITUP", amount: 7, localDate: "2026-06-15", nowMs: at("2026-06-16") });
    const old = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise: "SITUP", amount: 9, localDate: "2026-06-15", nowMs: at("2026-06-17") });
    const later = logged("Held1", "SITUP", 11, "2026-06-20");
    expect(sportTotals("Held1", [same, next], "2026-06-16").SITUP.all).toBe(12);
    expect(sportTotals("Held1", [old], "2026-06-17").SITUP.all).toBe(0);
    expect(sportTotals("Held1", [later], "2026-06-15").SITUP.all).toBe(0);
  });

  it("schneidet Woche, Monat und Jahr an Montag, Monatserstem und Neujahr", () => {
    const sunday = logged("Held1", "PLANK", 30, "2026-03-22");
    const monday = logged("Held1", "PLANK", 40, "2026-03-23");
    const dst = logged("Held1", "PLANK", 50, "2026-03-29");
    expect(epochDayOf("2026-03-29") - epochDayOf("2026-03-28")).toBe(1);
    expect(sportTotals("Held1", [sunday, monday, dst], "2026-03-29").PLANK.week).toBe(90);
    expect(sportTotals("Held1", [sunday, monday], "2026-03-23").PLANK.week).toBe(40);
    const february = logged("Held1", "JOG", 15, "2026-02-28");
    const march = logged("Held1", "JOG", 25, "2026-03-01");
    expect(sportTotals("Held1", [february, march], "2026-03-01").JOG.month).toBe(25);
    expect(sportTotals("Held1", [february, march], "2026-03-01").JOG.year).toBe(40);
    const oldYear = logged("Held1", "JOG", 8, "2025-12-31");
    const newYear = logged("Held1", "JOG", 9, "2026-01-01");
    expect(sportTotals("Held1", [oldYear, newYear], "2026-01-02").JOG.year).toBe(9);
    expect(sportTotals("Held1", [oldYear, newYear], "2026-01-02").JOG.all).toBe(17);
  });
});

describe("Gold und Mission", () => {
  it("behält die Idle-Überlappung und die Gold-Invariante", () => {
    const events = [
      missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: at("2026-11-20", 18), stage: 2, won: true, durationS: 40, goldDelta: 40, keyUsed: false }),
      idle("01ARZ3NDEKTSV4RRFFQ69G5FC1", "2026-11-20T00:00:00Z", "2026-11-20T10:00:00Z", 100),
      idle("01ARZ3NDEKTSV4RRFFQ69G5FC2", "2026-11-20T05:00:00Z", "2026-11-20T15:00:00Z", 100),
      idle("01ARZ3NDEKTSV4RRFFQ69G5FC3", "2026-11-21T00:00:00Z", "2026-11-21T01:00:00Z", 10),
    ];
    const found = goldFound(events, "Held1", "2026-11-21");
    expect(found.all).toBe(200);
    expect(found.week).toBe(200);
    expect(found.month).toBe(200);
    const spent = skillUnlockEvent({ personId: "Held1", deviceId: DEVICE, nowMs: at("2026-11-21", 19), skillId: "spurt", goldSpent: 400 });
    const rich = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: at("2026-11-21", 18), stage: 3, won: true, durationS: 40, goldDelta: 1000, keyUsed: false });
    expect(Math.max(0, goldFound([rich, spent], "Held1", "2026-11-21").all - 400)).toBe(goldOf([rich, spent], "Held1"));
    expect(Math.max(0, goldFound([spent], "Held1", "2026-11-21").all - 400)).toBe(goldOf([spent], "Held1"));
  });

  it("zählt verlorenes Gold, die Begrüßung aber nicht als Level", () => {
    const lost = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: at("2026-11-20", 18), stage: 4, won: false, durationS: 20, goldDelta: 4, keyUsed: false });
    const hello = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: at("2026-11-20", 8), stage: 1, won: true, durationS: 1, goldDelta: 9, keyUsed: false, missionId: "welcome" });
    expect(goldFound([lost, hello], "Held1", "2026-11-20").all).toBe(13);
    expect(missionRankValue([lost, hello], "Held1")).toBe(0);
    const high = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: at("2026-11-20", 18), stage: 100, won: true, durationS: 40, goldDelta: 1, keyUsed: true });
    expect(missionRankValue([high], "Held1")).toBe(100);
    expect(missionRankValue([hello], "Held1")).toBe(0);
  });
});

describe("Rang", () => {
  it("teilt den Rang und sortiert den Namen, nicht den Anzeigetext", () => {
    const tied = rankMetric([
      { personId: "Held1", value: 0 },
      { personId: "Held2", value: 0 },
      { personId: "Held3", value: 0 },
      { personId: "Held4", value: 0 },
    ]);
    expect(tied.map((row) => row.rank)).toEqual([1, 1, 1, 1]);
    const close = rankMetric([
      { personId: "Held1", value: 10001 },
      { personId: "Held2", value: 10049 },
    ]);
    expect(formatCount(close[0]?.value ?? 0)).toBe("10k");
    expect(formatCount(close[1]?.value ?? 0)).toBe("10k");
    expect(close.map((row) => row.personId)).toEqual(["Held2", "Held1"]);
    expect(close.map((row) => row.rank)).toEqual([1, 2]);
    const same = rankMetric([
      { personId: "Held1", value: 10 },
      { personId: "Held2", value: 10 },
    ]);
    expect(same.map((row) => [row.personId, row.rank])).toEqual([
      ["Held1", 1],
      ["Held2", 1],
    ]);
  });
});

describe("Reiter", () => {
  it("lässt den Zeitraum bei der Mission stehen, enthält Tag-Filter und zählt Tageswerte exakt", () => {
    expect(PERIODS.map((p) => p.id)).toEqual(["day", "week", "month", "year", "all"]);
    expect(shownPeriod("mission", "day")).toBe("all");
    expect(shownPeriod("gold", "day")).toBe("day");
    expect(shownPeriod("gold", "week")).toBe("week");
    expect(formatBoardValue("gold", 10001)).toBe("10k");
    expect(formatBoardValue("mission", 60)).toBe("60");
    expect(formatBoardValue("PLANK", 90)).toBe("1:30");
    expect(formatBoardValue("JOG", 45)).toBe("45m");

    const events = [
      logged("Held1", "PUSHUP", 25, "2026-06-14"),
      logged("Held1", "PUSHUP", 15, "2026-06-15"),
      missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: at("2026-06-14", 18), stage: 2, won: true, durationS: 20, goldDelta: 120, keyUsed: false }),
      missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: at("2026-06-15", 18), stage: 2, won: true, durationS: 20, goldDelta: 45, keyUsed: false }),
    ];
    expect(sportTotals("Held1", events, "2026-06-15").PUSHUP.day).toBe(15);
    expect(sportTotals("Held1", events, "2026-06-15").PUSHUP.week).toBe(15);
    expect(goldFound(events, "Held1", "2026-06-15").day).toBe(45);
    const b = board("Held1", events, "2026-06-15");
    expect(b.activeDays.day).toBe(1);
    expect(b.periods.day).toBeGreaterThan(0);
    expect(b.periods.month).toBeGreaterThan(b.periods.day);
  });
});

function idle(id: string, from: string, to: string, gold: number): GameEvent {
  return {
    id,
    personId: "Held1",
    deviceId: DEVICE,
    createdAt: to,
    localDate: to.slice(0, 10),
    schemaVersion: 1,
    payload: { type: "IdleCollected", fromTs: from, toTs: to, rulesVersion: 1, goldDelta: gold, materials: {} },
  };
}
