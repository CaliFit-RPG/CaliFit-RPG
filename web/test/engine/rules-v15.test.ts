import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ATTRIBUTE_ORDER,
  ATTRIBUTE_WEIGHTS,
  EXERCISE_ORDER,
  board,
  classifyEventJson,
  displayXp,
  preview,
  projectPerson,
  type Exercise,
  type GameEvent,
  type PersonId,
} from "../../src/engine";
import { basisTenths, weightedTenths } from "../../src/engine/mechanics";
import { berlinDate, dayOfWeekValue } from "../../src/engine/time";
import { isUlid } from "../../src/engine/ulid";

const DEVICE = "00000000000000000000000001";

function logged(
  id: string,
  personId: PersonId,
  exercise: Exercise,
  amount: number,
  localDate: string,
  createdAt = `${localDate}T12:00:00Z`,
): GameEvent {
  return {
    id,
    personId,
    deviceId: DEVICE,
    createdAt,
    localDate,
    schemaVersion: 1,
    payload: { type: "ExerciseLogged", exercise, amount },
  };
}

describe("Regeln v1.5", () => {
  it("ordnet die Übungen und die Gewichte", () => {
    expect(EXERCISE_ORDER).toEqual(["PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"]);
    expect(ATTRIBUTE_WEIGHTS.PLANK).toEqual({ STR: 25, DEX: 25, DEF: 25, END: 25 });
    expect(ATTRIBUTE_WEIGHTS.JOG).toEqual({ STR: 0, DEX: 0, DEF: 0, END: 100 });
    expect(isUlid("7ZZZZZZZZZZZZZZZZZZZZZZZZZ")).toBe(true);
    expect(isUlid("7YYYYYYYYYYYYYYYYYYYYYYYYY")).toBe(true);
  });

  it("rechnet die Konsistenz-Tabelle in Zehnteln", () => {
    expect(basisTenths("PUSHUP", 10)).toBe(200);
    expect(basisTenths("PUSHUP", 20)).toBe(400);
    expect(basisTenths("PUSHUP", 50)).toBe(1_000);
    expect(basisTenths("PUSHUP", 100)).toBe(2_000);
    expect(basisTenths("SQUAT", 10)).toBe(150);
    expect(basisTenths("SQUAT", 20)).toBe(300);
    expect(basisTenths("SQUAT", 50)).toBe(750);
    expect(basisTenths("SQUAT", 100)).toBe(1_500);
    expect(basisTenths("SITUP", 10)).toBe(150);
    expect(basisTenths("SITUP", 100)).toBe(1_500);
    expect(basisTenths("PLANK", 60)).toBe(450);
    expect(basisTenths("PLANK", 90)).toBe(675);
    expect(basisTenths("PLANK", 120)).toBe(900);
    expect(basisTenths("PLANK", 400)).toBe(2_076);
    expect(basisTenths("JOG", 10)).toBe(600);
    expect(basisTenths("JOG", 30)).toBe(1_800);
    expect(basisTenths("JOG", 60)).toBe(3_600);
    expect(basisTenths("JOG", 120)).toBe(5_400);
    expect(basisTenths("JOG", 121)).toBe(5_412);
    expect(basisTenths("JOG", 200)).toBe(6_360);
    expect(basisTenths("JOG", 600)).toBe(11_160);
  });

  it("verteilt Plank ganzzahlig auf vier Eigenschaften und Joggen auf Ausdauer", () => {
    for (const attribute of ATTRIBUTE_ORDER) {
      expect(weightedTenths("PLANK", 360, attribute)).toBe(90);
      expect(weightedTenths("PLANK", 1_400, attribute)).toBe(350);
      expect(weightedTenths("PLANK", 1, attribute)).toBe(0);
    }
    const ninety = projectPerson("Held1", [logged("00000000000000000000000011", "Held1", "PLANK", 90, "2026-06-15")], "2026-06-15");
    const sumForm = ATTRIBUTE_ORDER.reduce((sum, attribute) => sum + ninety.attributes[attribute].formStorage, 0);
    expect(sumForm).toBeCloseTo(67.5, 6);
    for (const attribute of ATTRIBUTE_ORDER) {
      expect(ninety.attributes[attribute].formStorage).toBeGreaterThanOrEqual(16.8);
      expect(ninety.attributes[attribute].formStorage).toBeLessThanOrEqual(16.91);
    }
    const jog = projectPerson("Held1", [logged("00000000000000000000000012", "Held1", "JOG", 10, "2026-06-15")], "2026-06-15");
    expect(jog.lifetimeTenths).toBe(600);
    expect(jog.attributes.END.formStorage).toBeCloseTo(60, 6);
    expect(jog.attributes.STR.formStorage).toBe(0);
  });

  it("deckelt einen Joggen-Tag bei 1000 XP (inkl. Attribut-Form)", () => {
    const view = projectPerson(
      "Held2",
      [
        logged("00000000000000000000000013", "Held2", "JOG", 300, "2026-06-15"),
        logged("00000000000000000000000014", "Held2", "JOG", 300, "2026-06-15"),
      ],
      "2026-06-15",
    );
    expect(view.lifetimeTenths).toBe(10_000);
    expect(view.attributes.END.formStorage).toBeLessThanOrEqual(1000.1);
  });

  it("rundet Anzeige-XP kaufmännisch an den Grenzen", () => {
    expect(displayXp(934)).toBe(93);
    expect(displayXp(935)).toBe(94);
    expect(displayXp(0)).toBe(0);
    expect(displayXp(42)).toBe(4);
    expect(displayXp(-934)).toBe(-93);
    expect(displayXp(-935)).toBe(-94);
    expect(() => displayXp(1.5)).toThrow(/Zehntel/u);
  });

  it("trennt Kalenderwoche, Monat und Jahr, auch über die Monatsgrenze", () => {
    const events = [
      logged("00000000000000000000000021", "Held3", "PUSHUP", 10, "2026-02-23"),
      logged("00000000000000000000000022", "Held3", "PUSHUP", 10, "2026-03-01"),
    ];
    const line = board("Held3", events, "2026-03-01");
    expect(dayOfWeekValue("2026-03-01")).toBe(7);
    expect(line.periods).toEqual({ day: 200, week: 400, month: 200, year: 400, all: 400 });
    expect(line.periods.all).toBe(line.lifetimeTenths);
    expect(line.periods.week).toBe(line.weekTenths);
    expect(line.dayTenths).toEqual([200, 0, 0, 0, 0, 0, 200]);
  });

  it("nimmt den Jahreswechsel in die Woche, den Monat aber nur im neuen Jahr", () => {
    const events = [
      logged("00000000000000000000000031", "Held4", "SQUAT", 10, "2026-12-31"),
      logged("00000000000000000000000032", "Held4", "SQUAT", 10, "2027-01-01"),
    ];
    const line = board("Held4", events, "2027-01-01");
    expect(line.periods).toEqual({ day: 150, week: 300, month: 150, year: 150, all: 300 });
    expect(line.dayTenths[3]).toBe(150);
    expect(line.dayTenths[4]).toBe(150);
  });

  it("bleibt an Sommer- und Winterzeit auf dem Berliner Kalendertag", () => {
    expect(berlinDate(Date.parse("2026-03-29T00:30:00Z"))).toBe("2026-03-29");
    expect(berlinDate(Date.parse("2026-03-29T01:30:00Z"))).toBe("2026-03-29");
    expect(berlinDate(Date.parse("2026-10-25T00:30:00Z"))).toBe("2026-10-25");
    expect(berlinDate(Date.parse("2026-10-25T01:30:00Z"))).toBe("2026-10-25");
    const spring = logged(
      "00000000000000000000000041",
      "Held1",
      "JOG",
      10,
      "2026-03-29",
      "2026-03-29T01:30:00Z",
    );
    const autumn = logged(
      "00000000000000000000000042",
      "Held1",
      "JOG",
      10,
      "2026-10-25",
      "2026-10-25T01:30:00Z",
    );
    expect(projectPerson("Held1", [spring], "2026-03-29").lifetimeTenths).toBe(600);
    expect(projectPerson("Held1", [autumn], "2026-10-25").lifetimeTenths).toBe(600);
  });

  it("preview ist die Differenz nach dem Speichern", () => {
    const eventsArb = fc
      .array(
        fc.record({
          offset: fc.integer({ min: 0, max: 12 }),
          exercise: fc.constantFrom(...EXERCISE_ORDER),
          amount: fc.integer({ min: 1, max: 80 }),
        }),
        { minLength: 0, maxLength: 5 },
      )
      .map((rows) =>
        rows.map((row, index) =>
          logged(
            String(index + 1).padStart(26, "0"),
            "Held1",
            row.exercise,
            row.amount,
            `2026-06-${String(1 + row.offset).padStart(2, "0")}`,
          ),
        ),
      );
    fc.assert(
      fc.property(
        eventsArb,
        fc.constantFrom(...EXERCISE_ORDER),
        fc.integer({ min: 1, max: 700 }),
        (events, exercise, amount) => {
          const today = "2026-06-15";
          const seen = preview(events, "Held1", exercise, amount, today, today);
          const extra = logged("00000000000000000000000099", "Held1", exercise, amount, today);
          const before = projectPerson("Held1", events, today);
          const after = projectPerson("Held1", [...events, extra], today);
          expect(seen.xpTenths).toBe(after.lifetimeTenths - before.lifetimeTenths);
          expect(seen.levelBefore).toBe(before.level);
          expect(seen.levelAfter).toBe(after.level);
          for (const attribute of ATTRIBUTE_ORDER) {
            expect(seen.attributeDeltas[attribute]).toBe(after.attributes[attribute].total - before.attributes[attribute].total);
          }
        },
      ),
      { numRuns: 40 },
    );
    expect(preview([], "Held1", "JOG", 601, "2026-06-15", "2026-06-15").xpTenths).toBe(0);
  });

  it("rechnet Perioden nach einem Reset nur aus den verbleibenden Einträgen", () => {
    const earlier = logged("00000000000000000000000021", "Held1", "JOG", 10, "2026-11-23");
    const kept = logged("00000000000000000000000022", "Held1", "JOG", 10, "2026-11-24");
    const today = "2026-11-24";
    const full = board("Held1", [earlier, kept], today);
    const remaining = board("Held1", [kept], today);
    expect(full.periods.all).toBe(1_200);
    expect(full.periods.week).toBe(1_200);
    expect(remaining.periods).toEqual({ day: 600, week: 600, month: 600, year: 600, all: 600 });
    expect(remaining.lifetimeTenths).toBe(600);
    expect(remaining.dayTenths).toEqual([0, 600, 0, 0, 0, 0, 0]);
  });

  it("behält unbekannte Übungen und verwirft Ausschuss", () => {
    const swim = JSON.stringify({
      createdAt: "2026-11-26T08:00:00Z",
      deviceId: DEVICE,
      id: "0000000000000000000000000A",
      localDate: "2026-11-26",
      payload: { amount: 10, exercise: "SWIM" },
      personId: "Held1",
      schemaVersion: 1,
      type: "ExerciseLogged",
    });
    expect(classifyEventJson(swim)).toEqual({ kind: "pending", id: "0000000000000000000000000A" });
    expect(classifyEventJson("{")).toEqual({ kind: "reject" });
  });
});
