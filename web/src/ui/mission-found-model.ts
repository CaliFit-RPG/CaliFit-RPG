import type { GameEvent, LootItem, LootSlot } from "../engine/types";

const SLOT_WORD: { readonly [slot in LootSlot]: string } = {
  waffe: "Waffe",
  zweihand: "Zweihandwaffe",
  schild: "Schild",
  umhang: "Umhang",
  ruestung: "Rüstung",
  beine: "Beine",
  schuhe: "Schuhe",
  handschuhe: "Handschuhe",
  ring: "Ring",
  amulett: "Amulett",
};

const RARITY_WORD = ["gewöhnlich", "ungewöhnlich", "magisch", "selten", "episch", "legendär"] as const;

/** Ids der Missionen dieser Person, bevor der Lauf startet. */
export function runIds(events: readonly GameEvent[], personId: string): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const event of events) {
    if (event.personId === personId && event.payload.type === "MissionCompleted" && event.payload.missionId !== "ring-drop" && event.payload.missionId !== "event-fboss-loot") {
      ids.add(event.id);
    }
  }
  return ids;
}

/**
 * Beute des Laufs, der nach `before` gebucht wurde.
 * Fehlt die Buchung, bleibt die Liste leer. Nie die Beute eines früheren Laufs.
 * Die Trophäe (`uniqueId`) zeigt die Ergebnisansicht getrennt.
 */
export function foundLoot(events: readonly GameEvent[], personId: string, before: ReadonlySet<string>): readonly LootItem[] {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event === undefined || event.personId !== personId || event.payload.type !== "MissionCompleted" || before.has(event.id)) {
      continue;
    }
    const payload = event.payload;
    if (payload.missionId === "welcome" || payload.missionId === "ring-drop" || payload.missionId === "event-fboss-loot") {
      continue;
    }
    if (!payload.won || !payload.keyUsed) {
      return [];
    }
    return payload.loot.filter((item) => item.uniqueId === undefined);
  }
  return [];
}

export function itemWord(item: LootItem): string {
  return `${SLOT_WORD[item.slot]}, ${RARITY_WORD[item.quality]}`;
}

export function foundGroupWord(count: number): string {
  return count === 1 ? "1 Fund" : `${count} Funde`;
}

/** Kachelgröße und Kacheln je Zeile. Ab 11 weitere Zeilen, ohne die Zeile zu überfüllen. */
export function foundGrid(count: number): { tile: number; per: number } {
  if (count <= 4) {
    return { tile: 56, per: Math.max(1, count) };
  }
  if (count <= 8) {
    return { tile: 48, per: 4 };
  }
  if (count <= 10) {
    return { tile: 40, per: 5 };
  }
  return { tile: 40, per: 6 };
}
