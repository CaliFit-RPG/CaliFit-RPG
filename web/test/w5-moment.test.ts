import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseEventJson, projectPerson, today } from "../src/engine";

describe("W5 calendar and correction edges", () => {
  it("Europe/Berlin flips the local day at midnight", () => {
    const before = new Date("2026-01-15T22:30:00.000Z").getTime();
    expect(today({ now: () => before })).toBe("2026-01-15");
    const after = new Date("2026-01-15T23:30:00.000Z").getTime();
    expect(today({ now: () => after })).toBe("2026-01-16");
  });

  it("DST boundaries keep stable local dates", () => {
    const springForward = new Date("2026-03-29T00:30:00.000Z").getTime();
    expect(today({ now: () => springForward })).toBe("2026-03-29");
    const autumn = new Date("2026-10-25T00:30:00.000Z").getTime();
    expect(today({ now: () => autumn })).toBe("2026-10-25");
  });

  it("correction more than seven days old does not change projected points", () => {
    const scenarios = JSON.parse(
      readFileSync(resolve(import.meta.dirname, "../src/engine/vectors/named.json"), "utf8"),
    ) as { name: string; events: string[]; checks: { personId: string; asOf: string; view: { lifetimeTenths: number } }[] }[];
    const scenario = scenarios.find((item) => item.name === "correction-too-old");
    if (!scenario) {
      throw new Error("correction-too-old fehlt");
    }
    const events = scenario.events.map((line) => {
      const event = parseEventJson(line);
      if (event === null) {
        throw new Error("vector");
      }
      return event;
    });
    const check = scenario.checks[0];
    if (!check) {
      throw new Error("check fehlt");
    }
    const view = projectPerson(check.personId, events, check.asOf);
    expect(view.lifetimeTenths).toBe(check.view.lifetimeTenths);
  });
});