import { describe, expect, it } from "vitest";
import { canonicalEventJson, parseEventJson } from "../src/engine/json";
import type { GameEvent, LootItem } from "../src/engine/types";
import { activeBonus, settleGear, wornPieces, type Worn } from "../src/game/worn";
import { compareArrow, compareSlot, compareStats, equipChoices, equipTarget, wornSlotOf } from "../src/ui/gear-screen-model";
import { unseenGearIds } from "../src/ui/gear-seen";
import { itemArt } from "../src/bilderbuch/gear/art";
import { itemEvent, itemUnequipEvent, missionEvent } from "../src/ui/journal";

function sampleLoot(
  itemId: string,
  slot: LootItem["slot"],
  ilvl = 5,
  quality: LootItem["quality"] = 2,
  bonus?: Record<string, number>,
): LootItem {
  return { itemId, slot, ilvl, quality, bonus: bonus ?? (slot === "schild" ? { life: ilvl * 2 } : { dmg: ilvl * 2 }) };
}

function makeWorn(partial: Partial<Worn> = {}): Worn {
  return {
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
    ...partial,
  };
}

describe("Phase 3 gear rules", () => {
  it("ItemUnequipped round-trips through JSON and clears worn slot & bonus", () => {
    const sword = sampleLoot("sw-1", "waffe", 10, 0, { dmg: 18 });
    const drop = missionEvent({
      personId: "Held3",
      deviceId: "d1",
      nowMs: 1_000,
      stage: 5,
      won: true,
      durationS: 20,
      goldDelta: 40,
      keyUsed: true,
      loot: [sword],
    });
    const equip = itemEvent({ personId: "Held3", deviceId: "d1", nowMs: 2_000, itemId: sword.itemId, slot: "waffe" });
    const unequip = itemUnequipEvent({ personId: "Held3", deviceId: "d1", nowMs: 3_000, slot: "waffe" });

    const wire = canonicalEventJson(unequip);
    expect(parseEventJson(wire)).toEqual(unequip);

    const eventsBefore: GameEvent[] = [drop, equip];
    expect(settleGear(eventsBefore, "Held3", 10).worn.waffe?.itemId).toBe(sword.itemId);
    expect(activeBonus({ events: eventsBefore, personId: "Held3", level: 10 }).dmg).toBe(18);

    const eventsAfter: GameEvent[] = [drop, equip, unequip];
    const settled = settleGear(eventsAfter, "Held3", 10);
    expect(settled.worn.waffe).toBeNull();
    expect(activeBonus({ events: eventsAfter, personId: "Held3", level: 10 }).dmg).toBe(0);
    // Item stays in bag after unequipping so it can be re-equipped or sold
    expect(settled.items.some((i) => i.itemId === sword.itemId)).toBe(true);
  });

  it("supports dual-wielding two 1H weapons and choosing which hand or ring to replace", () => {
    const swordA = sampleLoot("sw-a", "waffe", 8, 2, { dmg: 16 });
    const swordB = sampleLoot("sw-b", "waffe", 4, 1, { dmg: 8 });
    const swordC = sampleLoot("sw-c", "waffe", 10, 3, { dmg: 22 });
    const shield = sampleLoot("sh-1", "schild", 6, 2, { life: 14 });
    const twoHand = sampleLoot("th-1", "zweihand", 12, 3, { dmg: 30 });
    const ringA = sampleLoot("r-a", "ring", 5, 2, { dmg: 6 });
    const ringB = sampleLoot("r-b", "ring", 9, 3, { dmg: 12 });
    const ringC = sampleLoot("r-c", "ring", 10, 3, { dmg: 15 });

    // Equip first 1H in main hand, second 1H suggests off-hand (Dual-Wield) while allowing Haupthand swap
    const worn1 = makeWorn({ waffe: swordA });
    expect(equipChoices(swordB, worn1, 15)).toEqual(["nebenhand", "waffe"]);
    expect(equipTarget(swordB, worn1, 15)).toBe("nebenhand");

    // When both hands hold 1H weapons, equipTarget & compareSlot suggest the weaker hand ("nebenhand") so upgrades aren't hidden
    const worn2 = makeWorn({ waffe: swordA, nebenhand: swordB });
    expect(equipChoices(swordC, worn2, 15)).toEqual(["waffe", "nebenhand"]);
    expect(equipTarget(swordC, worn2, 15)).toBe("nebenhand");
    expect(compareSlot(swordC, worn2)).toBe("nebenhand");
    expect(compareSlot(swordC, worn2, "waffe")).toBe("waffe");
    // Already worn in nebenhand -> wornSlotOf detects it and equipTarget is null
    expect(wornSlotOf(swordB, worn2)).toBe("nebenhand");
    expect(equipTarget(swordB, worn2, 15)).toBeNull();

    // Shield vs two-handed weapon compares against the 2H weapon in waffe
    const worn2H = makeWorn({ waffe: twoHand });
    expect(compareSlot(shield, worn2H)).toBe("nebenhand");
    expect(compareStats(shield, worn2H, 15).some((s) => s.key === "dmg" && s.tone === "down")).toBe(true);
    expect(compareArrow(shield, worn2H, 15)).toBeDefined();

    // Two rings worn -> equipChoices offers ring1 and ring2, defaulting to ring1
    const wornRings = makeWorn({ ring1: ringA, ring2: ringB });
    expect(equipChoices(ringC, wornRings, 15)).toEqual(["ring1", "ring2"]);
    expect(equipTarget(ringC, wornRings, 15)).toBe("ring1");
  });

  it("wornPieces preserves explicit off-hand when only nebenhand holds a 1H weapon", () => {
    const sword = sampleLoot("sw-off", "waffe", 6, 2, { dmg: 12 });
    const drop = missionEvent({
      personId: "Held4",
      deviceId: "d1",
      nowMs: 1_000,
      stage: 3,
      won: true,
      durationS: 15,
      goldDelta: 20,
      keyUsed: true,
      loot: [sword],
    });
    const equipOff = itemEvent({ personId: "Held4", deviceId: "d1", nowMs: 2_000, itemId: sword.itemId, slot: "nebenhand" });
    const pieces = wornPieces([drop, equipOff], "Held4", 6);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]?.hand).toBe("off");
  });

  it("tracks unseen backpack drops and excludes worn or seen items", () => {
    const a = sampleLoot("it-a", "umhang", 4, 2, { life: 8 });
    const b = sampleLoot("it-b", "handschuhe", 4, 2, { dmg: 7 });
    const drop = missionEvent({
      personId: "Held2",
      deviceId: "d1",
      nowMs: 1_000,
      stage: 3,
      won: true,
      durationS: 15,
      goldDelta: 20,
      keyUsed: true,
      loot: [a, b],
    });
    const equipA = itemEvent({ personId: "Held2", deviceId: "d1", nowMs: 2_000, itemId: a.itemId, slot: "umhang" });
    const unseen = unseenGearIds([drop, equipA], "Held2", 4, new Set());
    expect(unseen.has(a.itemId)).toBe(false); // worn
    expect(unseen.has(b.itemId)).toBe(true); // in backpack and unseen
    const afterSeen = unseenGearIds([drop, equipA], "Held2", 4, new Set([b.itemId]));
    expect(afterSeen.size).toBe(0);
  });

  it("renders a dedicated recognizable glove tile distinct from the figure fists", () => {
    const gloves = itemArt({ slot: "handschuhe", ilvl: 5, quality: 2 }, "m");
    expect(gloves.kachel).toContain("kachel-rahmen");
    expect(gloves.kachel).not.toContain('cx="32" cy="144"');
  });
});
