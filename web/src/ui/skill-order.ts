import { ACTIVE_SKILLS, PASSIVE_SKILLS, type SkillId } from "../game/skills";

/** Tauscht zwei Plätze. Der eigene Platz und ein ungültiger Index legen nichts ab. */
export function swapSlots(slots: readonly (SkillId | null)[], from: number, to: number): (SkillId | null)[] {
  const next = [...slots];
  if (slots.length !== 4 || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from > 3 || to > 3 || from === to) {
    return next;
  }
  const held = next[from] ?? null;
  next[from] = next[to] ?? null;
  next[to] = held;
  return next;
}

/** Platzierte, gekaufte und nicht gekaufte, in der Reihenfolge der Fähigkeiten. */
export function groupSkills(
  owned: ReadonlySet<SkillId>,
  slots: readonly (SkillId | null)[],
  kind: "active" | "passive" = "active",
): { placed: SkillId[]; open: SkillId[]; locked: SkillId[] } {
  const catalog = kind === "passive" ? PASSIVE_SKILLS : ACTIVE_SKILLS;
  const placedSet = new Set(slots.filter((id): id is SkillId => id !== null));
  const placed: SkillId[] = [];
  const open: SkillId[] = [];
  const locked: SkillId[] = [];
  for (const skill of catalog) {
    if (placedSet.has(skill.id)) {
      placed.push(skill.id);
    } else if (owned.has(skill.id)) {
      open.push(skill.id);
    } else {
      locked.push(skill.id);
    }
  }
  return { placed, open, locked };
}
