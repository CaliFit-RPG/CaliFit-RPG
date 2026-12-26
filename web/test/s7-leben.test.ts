import { describe, expect, it } from "vitest";
import { lifeTotal, plusDays, project } from "../src/engine";
import { exerciseEvent } from "../src/ui/journal";
import { dayChecks, familyRecordRows, familySeriesRows, lifeOriginLabel, recordRanking, shieldFilled, shieldMarks, trainingDayLabel, weekCountLabel } from "../src/ui/sheet-model";

const DEVICE = "7YYYYYYYYYYYYYYYYYYYYYYYYY";

describe("life", () => {
  it("uses ten times level plus endurance", () => {
    expect(lifeTotal(1, 5)).toBe(60);
    expect(lifeTotal(3, 6)).toBe(90);
    expect(lifeTotal(50, 66)).toBe(1160);
    const fresh = project([], "2026-11-28").Held1.view;
    expect(fresh.lifePoints).toBe(lifeTotal(fresh.level, fresh.attributes.END.total));
    expect(fresh.lifePoints).toBe(60);
    expect(lifeOriginLabel(fresh.level, fresh.attributes.END.total, fresh.lifePoints)).toBe(
      "Leben 60. Stufe 1 plus Ausdauer 5, mal 10.",
    );
    const logged = exerciseEvent({
      personId: "Held1",
      deviceId: DEVICE,
      exercise: "PUSHUP",
      amount: 15,
      localDate: "2026-11-28",
      nowMs: Date.parse("2026-11-28T08:00:00.000Z"),
    });
    const risen = project([logged], "2026-11-28").Held1.view;
    expect(risen.level).toBe(2);
    expect(risen.attributes.END.total).toBe(5);
    expect(risen.lifePoints).toBe(70);
    expect(risen.lifePoints).toBe(lifeTotal(risen.level, risen.attributes.END.total));
    expect(lifeOriginLabel(3, 6, lifeTotal(3, 6))).toBe("Leben 90. Stufe 3 plus Ausdauer 6, mal 10.");
  });
});

describe("training days and shields", () => {
  it("checks boxes without turning the count into a streak", () => {
    expect(trainingDayLabel(0)).toBe("0 Tage");
    expect(trainingDayLabel(1)).toBe("1 Tag");
    expect(trainingDayLabel(12)).toBe("12 Tage");
    expect(dayChecks(0)).toEqual([false]);
    expect(dayChecks(1)).toEqual([true]);
    expect(dayChecks(3)).toEqual([true, true, true]);
    expect(dayChecks(9)).toEqual([true, true, true, true]);
    expect(shieldFilled(0)).toBe(0);
    expect(shieldFilled(1)).toBe(1);
    expect(shieldFilled(3)).toBe(3);
    expect(shieldFilled(4)).toBe(4);
    expect(shieldFilled(5)).toBe(1);
    expect(shieldFilled(8)).toBe(4);
    expect(shieldMarks(0)).toEqual([false, false]);
    expect(shieldMarks(1)).toEqual([true, false]);
    expect(shieldMarks(2)).toEqual([true, true]);
    expect(weekCountLabel(1, "Held1", 1)).toBe("Platz 1, Held1, 1 Woche");
    expect(weekCountLabel(3, "Held2", 0)).toBe("Platz 3, Held2, 0 Wochen");
  });
});

describe("family records", () => {
  it("shares a place on a tie and keeps zeros at the bottom", () => {
    const rows = recordRanking({ Held1: 10, Held2: 10, Held3: 20, Held4: 0 });
    expect(rows.map((row) => row.personId)).toEqual(["Held3", "Held1", "Held2", "Held4"]);
    expect(rows.map((row) => row.place)).toEqual([1, 2, 2, 4]);
    expect(rows.map((row) => row.medal)).toEqual(["gold", "silver", "silver", null]);
    expect(rows.map((row) => row.bar)).toEqual([100, 50, 50, 0]);
    const none = recordRanking({ Held1: 0, Held2: 0, Held3: 0, Held4: 0 });
    expect(none.map((row) => row.place)).toEqual([1, 1, 1, 1]);
    expect(none.every((row) => row.medal === null && row.bar === 0)).toBe(true);
    const logged = ["Held3", "Held1", "Held2"].map((personId, index) =>
      exerciseEvent({
        personId,
        deviceId: DEVICE,
        exercise: "PUSHUP",
        amount: personId === "Held3" ? 20 : 10,
        localDate: "2026-11-28",
        nowMs: Date.parse("2026-11-28T08:00:00.000Z") + index,
      }),
    );
    const family = project(logged, "2026-11-28");
    const empty = project([], "2026-11-28").Held1.board.records;
    const records = {
      Held1: family.Held1.board.records,
      Held2: family.Held2.board.records,
      Held3: family.Held3.board.records,
      Held4: empty,
    };
    expect(familyRecordRows(records, "PUSHUP").map((row) => [row.personId, row.amount, row.place])).toEqual([
      ["Held3", 20, 1],
      ["Held1", 10, 2],
      ["Held2", 10, 2],
      ["Held4", 0, 4],
    ]);
  });
});

describe("family series", () => {
  it("keeps the longest run when a shield is spent and shares a place", () => {
    const events = [];
    for (const monday of ["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26"]) {
      for (const day of [monday, plusDays(monday, 2)]) {
        events.push(
          exerciseEvent({
            personId: "Held1",
            deviceId: DEVICE,
            exercise: "PUSHUP",
            amount: 15,
            localDate: day,
            nowMs: Date.parse(`${day}T08:00:00.000Z`),
          }),
        );
      }
    }
    const closed = project(events, "2026-02-02");
    const gap = project(events, "2026-02-09");
    expect(closed.Held1.board.weeksInRow).toBe(4);
    expect(closed.Held1.board.longestWeeks).toBe(4);
    expect(closed.Held1.view.series.shields).toBe(1);
    expect(gap.Held1.board.weeksInRow).toBe(0);
    expect(gap.Held1.board.longestWeeks).toBe(4);
    expect(gap.Held1.view.series.shields).toBe(0);
    expect(gap.Held1.view.lifetimeTenths).toBe(closed.Held1.view.lifetimeTenths);
    expect(gap.Held1.view.lifePoints).toBe(closed.Held1.view.lifePoints);
    const rows = familySeriesRows(
      {
        Held1: { weeksInRow: 6, longestWeeks: 6 },
        Held2: { weeksInRow: 6, longestWeeks: 6 },
        Held3: { weeksInRow: 2, longestWeeks: 4 },
        Held4: { weeksInRow: 0, longestWeeks: 0 },
      },
      "longestWeeks",
    );
    expect(rows.map((row) => [row.personId, row.amount, row.place, row.medal])).toEqual([
      ["Held1", 6, 1, "gold"],
      ["Held2", 6, 1, "gold"],
      ["Held3", 4, 3, "bronze"],
      ["Held4", 0, 4, null],
    ]);
  });
});
