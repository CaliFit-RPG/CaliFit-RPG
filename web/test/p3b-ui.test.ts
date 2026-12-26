import { describe, expect, it } from "vitest";
import { EXERCISES, board, preview, projectPerson, type Exercise, type GameEvent, type PersonId } from "../src/engine";
import { rankBoard } from "../src/ui/board-model";
import { addAmount, addLabel, canAdd, canSubtract, formatQuick, resetAmount, stepAmount } from "../src/ui/sport-amount";

const DAY = "2026-06-15";
const DEVICE = "00000000000000000000000001";

function logged(id: string, personId: PersonId, exercise: Exercise, amount: number, localDate = DAY): GameEvent {
  return {
    id,
    personId,
    deviceId: DEVICE,
    createdAt: `${localDate}T12:00:00Z`,
    localDate,
    schemaVersion: 1,
    payload: { type: "ExerciseLogged", exercise, amount },
  };
}

describe("preview matches the saved gain", () => {
  const cases: readonly { exercise: Exercise; amount: number; id: string }[] = [
    { exercise: "PUSHUP", amount: 10, id: "00000000000000000000000011" },
    { exercise: "SQUAT", amount: 10, id: "00000000000000000000000012" },
    { exercise: "SITUP", amount: 10, id: "00000000000000000000000013" },
    { exercise: "PLANK", amount: 90, id: "00000000000000000000000014" },
    { exercise: "JOG", amount: 10, id: "00000000000000000000000015" },
    { exercise: "PUSHUP", amount: EXERCISES.PUSHUP.fullUnits + 1, id: "00000000000000000000000021" },
    { exercise: "SQUAT", amount: EXERCISES.SQUAT.fullUnits + 1, id: "00000000000000000000000022" },
    { exercise: "SITUP", amount: EXERCISES.SITUP.fullUnits + 1, id: "00000000000000000000000023" },
    { exercise: "PLANK", amount: EXERCISES.PLANK.fullUnits + 1, id: "00000000000000000000000024" },
    { exercise: "JOG", amount: EXERCISES.JOG.fullUnits + 1, id: "00000000000000000000000025" },
  ];

  it("equals the projection delta for every exercise, including the diminishing step", () => {
    for (const row of cases) {
      const before = projectPerson("Held1", [], DAY);
      const seen = preview([], "Held1", row.exercise, row.amount, DAY, DAY);
      const after = projectPerson("Held1", [logged(row.id, "Held1", row.exercise, row.amount)], DAY);
      expect(seen.xpTenths).toBe(after.lifetimeTenths - before.lifetimeTenths);
      expect(seen.levelBefore).toBe(before.level);
      expect(seen.levelAfter).toBe(after.level);
      for (const attribute of ["STR", "DEX", "DEF", "END"] as const) {
        expect(seen.attributeDeltas[attribute]).toBe(after.attributes[attribute].total - before.attributes[attribute].total);
      }
    }
  });

  it("matches the saved gain on the second jog yield step", () => {
    const amount = EXERCISES.JOG.fullUnits + EXERCISES.JOG.halfUnits + 1;
    expect(amount).toBe(121);
    const before = projectPerson("Held1", [], DAY);
    const seen = preview([], "Held1", "JOG", amount, DAY, DAY);
    const after = projectPerson("Held1", [logged("00000000000000000000000026", "Held1", "JOG", amount)], DAY);
    expect(seen.xpTenths).toBe(5_412);
    expect(seen.xpTenths).toBe(after.lifetimeTenths - before.lifetimeTenths);
    expect(seen.attributeDeltas.END).toBe(after.attributes.END.total - before.attributes.END.total);
  });
});

describe("sport amount", () => {
  it("adds a step, caps at the hard maximum, and resets to zero", () => {
    expect(addAmount("PUSHUP", "35", 20)).toBe("55");
    expect(addAmount("PLANK", "1:40", 60)).toBe("2:40");
    expect(addAmount("PUSHUP", "290", 20)).toBe("300");
    expect(addAmount("PUSHUP", "300", 5)).toBe("300");
    expect(addAmount("JOG", "290", 15)).toBe("300m");
    expect(addAmount("JOG", "10m", 5)).toBe("15m");
    expect(addAmount("PLANK", "0:03", -5)).toBe("0:00");
    expect(resetAmount("PUSHUP")).toBe("0");
    expect(resetAmount("PLANK")).toBe("0:00");
    expect(addLabel("PLANK", 10)).toBe("+10s");
    expect(addLabel("PLANK", 60)).toBe("+1m");
    expect(addLabel("JOG", 5)).toBe("+5m");
    expect(addLabel("JOG", 10)).toBe("+10m");
    expect(addLabel("JOG", 15)).toBe("+15m");
    expect(canAdd("PUSHUP", "300")).toBe(false);
    expect(canAdd("PUSHUP", "299")).toBe(true);
    expect(canSubtract("PUSHUP", "0")).toBe(false);
    expect(canSubtract("PUSHUP", "")).toBe(false);
    expect(stepAmount("PLANK", "1:00", 1)).toBe("1:01");
    expect(stepAmount("PLANK", "1:00", -1)).toBe("0:59");
    expect(stepAmount("PLANK", "0:00", -1)).toBe("0:00");
    expect(stepAmount("JOG", "10m", 1)).toBe("11m");
    expect(stepAmount("PUSHUP", "300", 1)).toBe("300");
    expect(formatQuick("PLANK", 30)).toBe("0:30");
    expect(formatQuick("JOG", 10)).toBe("10m");
    expect(formatQuick("JOG", 0)).toBe("0m");
  });
});

describe("board ranks", () => {
  it("shares a rank on a tie and then orders by name", () => {
    const rows = [
      { personId: "Held1" as const, line: board("Held1", [logged("00000000000000000000000031", "Held1", "PUSHUP", 10)], DAY) },
      { personId: "Held2" as const, line: board("Held2", [logged("00000000000000000000000032", "Held2", "PUSHUP", 10)], DAY) },
      { personId: "Held3" as const, line: board("Held3", [logged("00000000000000000000000033", "Held3", "SQUAT", 10)], DAY) },
      { personId: "Held4" as const, line: board("Held4", [], DAY) },
    ];
    const ranked = rankBoard(rows, "all");
    expect(ranked.map((row) => row.personId)).toEqual(["Held1", "Held2", "Held3", "Held4"]);
    expect(ranked.map((row) => row.rank)).toEqual([1, 1, 3, 4]);
    expect(ranked[0]?.xp).toBe(ranked[1]?.xp);
    expect(ranked[2]?.xp).toBeLessThan(ranked[0]?.xp ?? 0);
    expect(ranked[3]?.xp).toBe(0);
  });
});
