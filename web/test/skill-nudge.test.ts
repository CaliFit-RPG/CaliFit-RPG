import { describe, expect, it } from "vitest";
import { skillNudge } from "../src/game/project-game";
import { missionEvent, skillLoadoutEvent, skillUnlockEvent } from "../src/ui/journal";

const person = "Held1" as const;
const device = "geraet";

function gold(amount: number, who: "Held1" | "Held2" = person, nowMs = 1_000) {
  return missionEvent({
    personId: who,
    deviceId: device,
    nowMs,
    stage: 1,
    won: true,
    durationS: 10,
    goldDelta: amount,
    keyUsed: false,
  });
}

describe("Fähigkeiten-Punkt", () => {
  it("bleibt aus, bis das Gold für Spurt reicht", () => {
    expect(skillNudge([], person)).toBe(false);
    expect(skillNudge([gold(349)], person)).toBe(false);
    expect(skillNudge([gold(350)], person)).toBe(true);
  });

  it("geht aus, wenn alle vier Plätze voll sind", () => {
    const events = [
      gold(5_000),
      skillUnlockEvent({ personId: person, deviceId: device, nowMs: 2_000, skillId: "spurt", goldSpent: 400 }),
      skillUnlockEvent({ personId: person, deviceId: device, nowMs: 3_000, skillId: "standfest", goldSpent: 500 }),
      skillLoadoutEvent({
        personId: person,
        deviceId: device,
        nowMs: 4_000,
        slots: ["charge", "breath", "spurt", "standfest"],
      }),
    ];
    expect(skillNudge(events, person)).toBe(false);
  });

  it("leuchtet für Gekauftes, das noch nicht liegt, auch ohne Gold", () => {
    const bought = skillUnlockEvent({ personId: person, deviceId: device, nowMs: 2_000, skillId: "spurt", goldSpent: 400 });
    expect(skillNudge([bought], person)).toBe(true);
    const slotted = skillLoadoutEvent({
      personId: person,
      deviceId: device,
      nowMs: 3_000,
      slots: ["charge", "breath", "spurt", null],
    });
    expect(skillNudge([bought, slotted], person)).toBe(false);
    expect(skillNudge([slotted, bought], person)).toBe(false);
  });

  it("lässt eine gesehene Fähigkeit dunkel und eine neu bezahlbare nicht", () => {
    const seen = new Set(["spurt"]);
    expect(skillNudge([gold(350)], person, new Set())).toBe(true);
    expect(skillNudge([gold(350)], person, seen)).toBe(false);
    expect(skillNudge([gold(450)], person, seen)).toBe(true);
    const bought = skillUnlockEvent({ personId: person, deviceId: device, nowMs: 2_000, skillId: "spurt", goldSpent: 350 });
    expect(skillNudge([bought], person, seen)).toBe(true);
  });

  it("ignoriert eine andere Person", () => {
    expect(skillNudge([gold(5_000, "Held2")], person)).toBe(false);
    expect(skillNudge([gold(5_000, "Held2"), gold(0)], person)).toBe(false);
  });
});
