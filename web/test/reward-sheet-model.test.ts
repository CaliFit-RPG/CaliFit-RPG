import { describe, expect, it } from "vitest";
import { preview, projectPerson, type CharacterView, type Exercise, type GameEvent, type PersonId } from "../src/engine";
import { openPoints, rayCrown, rewardSummary } from "../src/ui/reward-sheet-model";

const DAY = "2026-06-15";
const DEVICE = "00000000000000000000000001";

function logged(id: string, personId: PersonId, exercise: Exercise, amount: number): GameEvent {
  return {
    id,
    personId,
    deviceId: DEVICE,
    createdAt: `${DAY}T12:00:00Z`,
    localDate: DAY,
    schemaVersion: 1,
    payload: { type: "ExerciseLogged", exercise, amount },
  };
}

function withView(base: CharacterView, patch: { level?: number; tenths?: number; str?: number; points?: number }): CharacterView {
  return {
    ...base,
    level: patch.level ?? base.level,
    lifetimeTenths: patch.tenths ?? base.lifetimeTenths,
    attributes: {
      ...base.attributes,
      STR: {
        ...base.attributes.STR,
        total: patch.str ?? base.attributes.STR.total,
        points: patch.points ?? base.attributes.STR.points,
      },
    },
  };
}

describe("reward summary", () => {
  it("matches preview for the same booking", () => {
    const cases: readonly { exercise: Exercise; amount: number; id: string }[] = [
      { exercise: "PUSHUP", amount: 10, id: "00000000000000000000000011" },
      { exercise: "SQUAT", amount: 10, id: "00000000000000000000000012" },
      { exercise: "SITUP", amount: 10, id: "00000000000000000000000013" },
      { exercise: "PLANK", amount: 120, id: "00000000000000000000000014" },
      { exercise: "JOG", amount: 10, id: "00000000000000000000000015" },
    ];
    for (const row of cases) {
      const before = projectPerson("Held1", [], DAY);
      const seen = preview([], "Held1", row.exercise, row.amount, DAY, DAY);
      const after = projectPerson("Held1", [logged(row.id, "Held1", row.exercise, row.amount)], DAY);
      const summary = rewardSummary(before, after);
      expect(summary.xpTenths).toBe(seen.xpTenths);
      expect(summary.xp).toBe(seen.xpTenths / 10);
      expect(summary.levelBefore).toBe(seen.levelBefore);
      expect(summary.levelAfter).toBe(seen.levelAfter);
      expect(summary.attributeDeltas).toEqual(seen.attributeDeltas);
    }
  });

  it("reads Liegestütz 2 as 4 XP without level-up and Liegestütz 10 as 20 XP with level-up", () => {
    const before = projectPerson("Held1", [], DAY);
    const small = projectPerson("Held1", [logged("00000000000000000000000010", "Held1", "PUSHUP", 2)], DAY);
    const smallSummary = rewardSummary(before, small);
    expect(smallSummary.xp).toBe(4);
    expect(smallSummary.levelUp).toBe(false);
    expect(smallSummary.newPoints).toBe(0);
    expect(openPoints(before)).toBe(0);
    expect(openPoints(small)).toBe(0);

    const after = projectPerson("Held1", [logged("00000000000000000000000011", "Held1", "PUSHUP", 10)], DAY);
    const summary = rewardSummary(before, after);
    expect(summary.xp).toBe(20);
    expect(summary.levelUp).toBe(true);
    expect(summary.levelAfter).toBe(2);
    expect(summary.newPoints).toBe(1);
    expect(summary.stats).toEqual([
      { id: "STR", tone: "sta", swatch: "STÄ", valueText: "+1", spoken: "Stärke plus 1" },
    ]);
    expect(summary.label).toBe("Level up. 20 XP, Stärke plus 1, Level 2, ein Punkt.");
    expect(openPoints(after)).toBe(1);
  });

  it("names a multi-level-up and the new points", () => {
    const before = projectPerson("Held1", [], DAY);
    const after = projectPerson("Held1", [logged("00000000000000000000000015", "Held1", "JOG", 10)], DAY);
    const summary = rewardSummary(before, after);
    expect(summary.levelBefore).toBe(1);
    expect(summary.levelAfter).toBe(3);
    expect(summary.levelUp).toBe(true);
    expect(summary.newPoints).toBe(2);
    expect(summary.freeAfter).toBe(2);
    expect(summary.label).toBe("Level up. 60 XP, Ausdauer plus 3, Level 3, 2 Punkte.");
    expect(openPoints(after)).toBe(2);
  });

  it("says Punkte in the plural and keeps a drop as minus", () => {
    const before = projectPerson("Held2", [], DAY);
    const up = rewardSummary(withView(before, { level: 1, tenths: 0, str: 5 }), withView(before, { level: 3, tenths: 2000, str: 5 }));
    expect(up.stats).toEqual([]);
    expect(up.newPoints).toBe(2);
    expect(up.label).toBe("Level up. 200 XP, Level 3, 2 Punkte.");
    const down = rewardSummary(withView(before, { level: 2, tenths: 400, str: 6 }), withView(before, { level: 2, tenths: 500, str: 5 }));
    expect(down.levelUp).toBe(false);
    expect(down.stats).toEqual([
      { id: "STR", tone: "sta", swatch: "STÄ", valueText: "-1", spoken: "Stärke minus 1" },
    ]);
    expect(down.label).toBe("Geschafft. 10 XP, Stärke minus 1.");
    const spent = withView(before, { level: 2, tenths: 400, str: 6, points: 1 });
    expect(openPoints(spent)).toBe(0);
    expect(rewardSummary(before, spent).newPoints).toBe(0);
    expect(rewardSummary(before, spent).label).toContain("0 Punkte");
  });

  it("draws twelve rays", () => {
    expect(rayCrown().match(/<polygon /g)).toHaveLength(12);
  });
});
