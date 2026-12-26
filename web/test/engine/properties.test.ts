import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { instantString, plusDays, projectPerson, type GameEvent } from "../../src/engine";
import { ATTRIBUTE_ORDER, EXERCISE_ORDER, EXERCISES, type Exercise } from "../../src/engine/types";

function shuffle<T>(items: readonly T[], seed: number): T[] {
  const copy = [...items];
  let state = seed >>> 0;
  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    const swap = state % (index + 1);
    const current = copy[index];
    copy[index] = copy[swap];
    copy[swap] = current;
  }
  return copy;
}

const eventsArb = fc
  .array(
    fc.record({
      offset: fc.integer({ min: 0, max: 40 }),
      exercise: fc.constantFrom(...EXERCISE_ORDER),
      amount: fc.integer({ min: 1, max: 40 }),
      yesterday: fc.boolean(),
    }),
    { minLength: 0, maxLength: 6 },
  )
  .map((rows) => {
    const events: GameEvent[] = rows.map((row, index) => {
      const local = plusDays("2026-06-01", row.offset);
      const createdDay = row.yesterday ? plusDays(local, 1) : local;
      const exercise = row.exercise;
      const cap = EXERCISES[exercise].hardMax;
      return {
        id: String(index + 1).padStart(26, "0"),
        personId: "Held1",
        deviceId: "pixel",
        createdAt: instantString(Date.parse(`${createdDay}T11:00:00Z`)),
        localDate: local,
        schemaVersion: 1,
        payload: {
          type: "ExerciseLogged" as const,
          exercise,
          amount: Math.min(row.amount, cap),
        },
      };
    });
    const asOf = events.reduce((latest, event) => (event.localDate > latest ? event.localDate : latest), "2026-06-01");
    return { events, asOf };
  });

describe("eigenschaften", () => {
  it("ändert die Reihenfolge und doppelte Ereignisse die Sicht nicht", () => {
    fc.assert(
      fc.property(eventsArb, fc.integer(), (sample, seed) => {
        const original = projectPerson("Held1", sample.events, sample.asOf);
        const shuffled = projectPerson("Held1", shuffle(sample.events, seed), sample.asOf);
        const doubled = projectPerson("Held1", sample.events.concat(sample.events), sample.asOf);
        expect(shuffled).toEqual(original);
        expect(doubled).toEqual(original);
      }),
      { seed: 20261126, numRuns: 100 },
    );
  });

  it("senkt Zeit allein nie XP, Level oder Grundwert", () => {
    fc.assert(
      fc.property(eventsArb, fc.integer({ min: 0, max: 90 }), (sample, extra) => {
        const start = projectPerson("Held1", sample.events, sample.asOf);
        const later = projectPerson("Held1", sample.events, plusDays(sample.asOf, extra));
        expect(later.lifetimeTenths).toBe(start.lifetimeTenths);
        expect(later.level).toBe(start.level);
        for (const exercise of EXERCISE_ORDER) {
          const attribute = EXERCISES[exercise].attribute;
          expect(later.attributes[attribute].base).toBe(start.attributes[attribute].base);
          expect(later.attributes[attribute].form).toBeLessThanOrEqual(start.attributes[attribute].form);
        }
        for (const attribute of ATTRIBUTE_ORDER) {
          expect(later.attributes[attribute].base).toBeGreaterThanOrEqual(5);
        }
      }),
      { seed: 20261126, numRuns: 100 },
    );
  });

  it("lässt fremde Personen Admins Zahlen stehen", () => {
    fc.assert(
      fc.property(eventsArb, (sample) => {
        const held2: GameEvent = {
          id: "00000000000000000000000099",
          personId: "Held2",
          deviceId: "pixel",
          createdAt: "2026-06-01T11:00:00Z",
          localDate: "2026-06-01",
          schemaVersion: 1,
          payload: { type: "ExerciseLogged", exercise: "SQUAT" as Exercise, amount: 30 },
        };
        const alone = projectPerson("Held1", sample.events, sample.asOf);
        const withHeld2 = projectPerson("Held1", [...sample.events, held2], sample.asOf);
        expect(withHeld2).toEqual(alone);
      }),
      { seed: 20261126, numRuns: 40 },
    );
  });
});
