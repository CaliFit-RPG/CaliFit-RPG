import { describe, expect, it } from "vitest";
import { plusDays, project, today } from "../src/engine";
import { dayOfWeekValue } from "../src/engine/time";
import { exerciseEvent } from "../src/ui/journal";
import { attributeTotal, levelXpText } from "../src/ui/sheet-model";

describe("character glance", () => {
  it("reads the visible numbers straight from the engine", () => {
    const nowMs = Date.parse("2026-11-26T08:00:00.000Z");
    const day = today({ now: () => nowMs });
    const fresh = project([], day).Held1;
    const trained = project(
      [
        exerciseEvent({
          personId: "Held3",
          deviceId: "geraet",
          exercise: "PUSHUP",
          amount: 15,
          localDate: day,
          nowMs,
        }),
      ],
      day,
    ).Held3;
    const glance = (line: typeof fresh) => ({
      armor: line.view.armor,
      attack: line.view.attack,
      damage: line.view.damage,
      str: attributeTotal(line.view.attributes.STR),
      dex: attributeTotal(line.view.attributes.DEX),
      def: attributeTotal(line.view.attributes.DEF),
      end: attributeTotal(line.view.attributes.END),
      xp: levelXpText(line.view.level, line.view.lifetimeTenths),
      pushupDay: line.board.records.PUSHUP.bestDay,
      pushupWeek: line.board.records.PUSHUP.bestWeek,
    });
    expect(glance(fresh)).toEqual({
      armor: fresh.view.armor,
      attack: fresh.view.attack,
      damage: fresh.view.damage,
      str: fresh.view.attributes.STR.base + fresh.view.attributes.STR.form + fresh.view.attributes.STR.points,
      dex: fresh.view.attributes.DEX.base + fresh.view.attributes.DEX.form + fresh.view.attributes.DEX.points,
      def: fresh.view.attributes.DEF.base + fresh.view.attributes.DEF.form + fresh.view.attributes.DEF.points,
      end: fresh.view.attributes.END.base + fresh.view.attributes.END.form + fresh.view.attributes.END.points,
      xp: "0 / 7 XP",
      pushupDay: 0,
      pushupWeek: 0,
    });
    expect(glance(trained)).toMatchInlineSnapshot(`
      {
        "armor": 5,
        "attack": 7,
        "damage": 1,
        "def": 5,
        "dex": 5,
        "end": 5,
        "pushupDay": 15,
        "pushupWeek": 15,
        "str": 7,
        "xp": "23 / 25 XP",
      }
    `);
  });

  it("fills one shield every four fulfilled weeks, up to two", () => {
    const nowMs = Date.parse("2026-11-28T08:00:00.000Z");
    const asOf = today({ now: () => nowMs });
    const monday = plusDays(asOf, -(dayOfWeekValue(asOf) - 1));
    const weeks = (count: number) => {
      const events = [];
      for (let week = count; week >= 1; week -= 1) {
        const start = plusDays(monday, -7 * week);
        for (const day of [start, plusDays(start, 2)]) {
          events.push(
            exerciseEvent({
              personId: "Held1" as const,
              deviceId: "geraet",
              exercise: "PUSHUP",
              amount: 15,
              localDate: day,
              nowMs: Date.parse(`${day}T08:00:00.000Z`),
            }),
          );
        }
      }
      return project(events, asOf).Held1.view.series;
    };
    expect(weeks(4)).toMatchObject({ weeksInRow: 4, shields: 1 });
    expect(weeks(8)).toMatchObject({ weeksInRow: 8, shields: 2 });
  });
});
