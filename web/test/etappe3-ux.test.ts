import { describe, expect, it } from "vitest";
import type { LootItem } from "../src/engine/types";
import type { Worn } from "../src/game/worn";
import { formatCompact, formatMissingGold } from "../src/ui/format";
import { sellableJunk, sortBackpack } from "../src/ui/gear-screen-model";

const EMPTY_WORN: Worn = {
  waffe: null,
  nebenhand: null,
  umhang: null,
  ruestung: null,
  beine: null,
  schuhe: null,
  handschuhe: null,
  ring1: null,
  ring2: null,
  amulett: null,
};

function makeItem(id: string, slot: LootItem["slot"], ilvl: number, quality: 0 | 1 | 2 | 3 | 4, bonus: Record<string, number>, uniqueId?: string): LootItem {
  return { itemId: id, slot, ilvl, quality, bonus, ...(uniqueId ? { uniqueId } : {}) };
}

describe("Etappe 3 (0.17.0) UX-Helfer", () => {
  it("formatiert Zahlen kompakt für enge Mobil-Köpfe ohne Gold zu überhöhen", () => {
    expect(formatCompact(0)).toBe("0");
    expect(formatCompact(999)).toBe("999");
    expect(formatCompact(1_250)).toBe("1.250");
    expect(formatCompact(9_999)).toBe("9.999");
    expect(formatCompact(10_000)).toBe("10k");
    expect(formatCompact(12_450)).toBe("12,4k");
    expect(formatCompact(1_250_000)).toBe("1,2M");
    expect(formatMissingGold(200, 150)).toBe("noch 50");
    expect(formatMissingGold(200, 200)).toBeNull();
  });

  it("sortiert Rucksack nach Upgrade-Stärke, Seltenheit und Stufe", () => {
    const worn: Worn = {
      ...EMPTY_WORN,
      waffe: makeItem("w0", "waffe", 5, 1, { dmg: 4 }),
      nebenhand: makeItem("s0", "schild", 5, 1, { block: 8 }),
    };
    const weak = makeItem("w1", "waffe", 3, 0, { dmg: 1 });
    const upgrade = makeItem("w2", "waffe", 8, 2, { dmg: 10 });
    const epic = makeItem("e1", "ring", 6, 3, { dmg: 4, life: 4, critChance: 3 });

    const sorted = sortBackpack([weak, epic, upgrade], worn, 8);
    expect(sorted[0]?.itemId).toBe("e1");
    expect(sorted[1]?.itemId).toBe("w2");
    expect(sorted[2]?.itemId).toBe("w1");
  });

  it("filtert Sammelverkauf sicher auf schwächere Teile unter Selten ohne Gelb/Lila/Legendär oder Trophäen", () => {
    const worn: Worn = {
      ...EMPTY_WORN,
      waffe: makeItem("w0", "waffe", 10, 2, { dmg: 10, critChance: 5 }),
      nebenhand: makeItem("s0", "schild", 10, 2, { block: 12 }),
    };
    const junkWhite = makeItem("j1", "waffe", 4, 0, { dmg: 2 });
    const junkGreen = makeItem("j2", "waffe", 6, 1, { dmg: 4 });
    const junkBlue = makeItem("j3", "waffe", 6, 2, { dmg: 3 });
    const rareWeak = makeItem("r1", "waffe", 4, 3, { dmg: 2 });
    const epicWeak = makeItem("ep1", "waffe", 4, 4, { dmg: 2 });
    const highLevelJunk = makeItem("lk1", "waffe", 15, 0, { dmg: 1 });
    const upgradeGreen = makeItem("up1", "ruestung", 5, 1, { life: 5 });
    const uniqueItem = makeItem("u1", "waffe", 1, 4, { dmg: 1 }, "laubwacht");

    const junk = sellableJunk([junkWhite, junkGreen, junkBlue, rareWeak, epicWeak, highLevelJunk, upgradeGreen, uniqueItem], worn, 10);
    expect(junk.map((item) => item.itemId)).toEqual(["j1", "j2", "j3", "lk1"]);
  });
});
