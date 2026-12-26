import { describe, expect, it } from "vitest";
import { ACTIVE_SKILLS, PASSIVE_SKILLS, SKILLS, loadoutOf, type SkillId } from "../src/game/skills";
import { skillLoadoutEvent, skillUnlockEvent } from "../src/ui/journal";
import { groupSkills, swapSlots } from "../src/ui/skill-order";

describe("Fähigkeiten-Gruppen", () => {
  it("reiht gekaufte vor nicht gekauften und lässt Platzierte aus", () => {
    const owned = new Set<SkillId>(["charge", "breath", "wirbel", "kraftader", "eisenhaut"]);
    const groups = groupSkills(owned, ["charge", "breath", null, null]);
    expect(groups.placed).toEqual(["charge", "breath"]);
    expect(groups.open).toEqual(["wirbel"]);
    expect(groups.locked).not.toContain("charge");
    expect(groups.locked).not.toContain("wirbel");
    expect(groups.placed.length + groups.open.length + groups.locked.length).toBe(ACTIVE_SKILLS.length);
    const order = SKILLS.map((skill) => skill.id);
    expect(groups.open.every((id, index, list) => index === 0 || order.indexOf(list[index - 1]) < order.indexOf(id))).toBe(true);
    expect(groups.locked.every((id, index, list) => index === 0 || order.indexOf(list[index - 1]) < order.indexOf(id))).toBe(true);

    const passiveGroups = groupSkills(owned, ["eisenhaut", null], "passive");
    expect(passiveGroups.placed).toEqual(["eisenhaut"]);
    expect(passiveGroups.open).toEqual(["kraftader"]);
    expect(passiveGroups.placed.length + passiveGroups.open.length + passiveGroups.locked.length).toBe(PASSIVE_SKILLS.length);
  });
});

describe("Plätze tauschen", () => {
  const slots: (SkillId | null)[] = ["charge", "breath", "wirbel", null];

  it("ist für alle 16 Paare eine Permutation und legt nichts ab", () => {
    for (let from = 0; from < 4; from += 1) {
      for (let to = 0; to < 4; to += 1) {
        const next = swapSlots(slots, from, to);
        expect(next).toHaveLength(4);
        expect(tally(next)).toEqual(tally(slots));
        expect(swapSlots(next, to, from)).toEqual(slots);
        if (from === to) {
          expect(next).toEqual(slots);
          expect(next[from]).toBe(slots[from]);
        } else {
          expect(next[to]).toBe(slots[from]);
          expect(next[from]).toBe(slots[to]);
        }
      }
    }
    expect(swapSlots(slots, -1, 0)).toEqual(slots);
    expect(swapSlots(slots, 0, 4)).toEqual(slots);
    expect(swapSlots(slots, 1.5, 2)).toEqual(slots);
  });

  it("lässt das letzte gültige Loadout stehen", () => {
    const who = { personId: "Held1" as const, deviceId: "01ADMNADMNADMNADMNADMNADMN" };
    const swapped = skillLoadoutEvent({ ...who, nowMs: 2, slots: swapSlots(["charge", "breath", null, null], 0, 1) });
    expect(loadoutOf([swapped], "Held1")).toEqual(["breath", "charge", null, null]);
    const ignored = skillLoadoutEvent({ ...who, nowMs: 3, slots: ["wirbel", "breath", null, null] });
    expect(loadoutOf([swapped, ignored], "Held1")).toEqual(["breath", "charge", null, null]);
    const unlocked = skillUnlockEvent({ ...who, nowMs: 4, skillId: "wirbel", goldSpent: 500 });
    const after = skillLoadoutEvent({ ...who, nowMs: 5, slots: ["charge", null, null, "wirbel"] });
    expect(loadoutOf([unlocked, after], "Held1")).toEqual(["charge", null, null, "wirbel"]);
    expect(loadoutOf([], "Held1")).toEqual(["charge", "breath", null, null]);
  });
});

function tally(slots: readonly (SkillId | null)[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of slots) {
    const key = id ?? "";
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}