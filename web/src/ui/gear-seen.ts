import type { GameEvent } from "../engine";
import { inventory, wornItems } from "../game/worn";

export function gearSeenKey(person: string): string {
  return `califit-gear-seen-${person}`;
}

export function readGearSeen(person: string): Set<string> {
  try {
    const raw = localStorage.getItem(gearSeenKey(person));
    if (raw === null) {
      return new Set();
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return new Set();
    }
    return new Set(parsed.filter((id): id is string => typeof id === "string"));
  } catch {
    return new Set();
  }
}

export function writeGearSeen(person: string, seen: ReadonlySet<string>): void {
  try {
    localStorage.setItem(gearSeenKey(person), JSON.stringify([...seen]));
  } catch {
    // ignore storage quota / private mode errors
  }
}

/** Ungesehene Gegenstände im Rucksack (nicht angelegt). */
export function unseenGearIds(events: readonly GameEvent[], personId: string, level: number, seen: ReadonlySet<string>): Set<string> {
  const worn = wornItems(events, personId, level);
  const wornIds = new Set(Object.values(worn).flatMap((item) => (item === null ? [] : [item.itemId])));
  const bag = inventory(events, personId, level);
  const out = new Set<string>();
  for (const item of bag) {
    if (!wornIds.has(item.itemId) && !seen.has(item.itemId)) {
      out.add(item.itemId);
    }
  }
  return out;
}
