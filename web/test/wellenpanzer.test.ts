import { describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid, parseEventJson } from "../src/engine";
import { bonusFromGear, inventory, rewardUniques, wornItems } from "../src/game/worn";
import { UNIQUES } from "../src/game/uniques";
import { equipTarget } from "../src/ui/gear-screen-model";
import { itemEvent, missionEvent } from "../src/ui/journal";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const NOW = Date.parse("2026-11-21T08:00:00Z");
const PANZER = "01ARZ3NDEKTSV4RRFFQ69G5FBP";
const PLATE = "01ARZ3NDEKTSV4RRFFQ69G5FBQ";
const BOARD = "01ARZ3NDEKTSV4RRFFQ69G5FBR";

function oldFind() {
  return missionEvent({
    personId: "Held1",
    deviceId: DEVICE,
    nowMs: NOW,
    stage: 40,
    won: true,
    durationS: 20,
    goldDelta: 10,
    keyUsed: true,
    loot: [{ itemId: PANZER, slot: "schild", ilvl: 18, quality: 4, uniqueId: "wellenschild", bonus: { life: 10, magicFind: 8 } }],
  });
}

describe("Wellenpanzer liest alte Stände", () => {
  it("deutet den Besitz als Rüstung und schreibt das Ereignis nicht um", () => {
    const found = oldFind();
    const text = canonicalEventJson(found);
    expect(text).toContain('"slot":"schild"');
    expect(parseEventJson(text)?.payload).toEqual(found.payload);
    const bag = inventory([found], "Held1");
    expect(bag).toHaveLength(1);
    expect(bag[0]?.slot).toBe("ruestung");
    expect(bag[0]?.itemId).toBe(PANZER);
    expect(bag[0]?.bonus).toEqual({ life: 10, magicFind: 8 });
    expect(bag[0]).not.toBe(found.payload.type === "MissionCompleted" ? found.payload.loot[0] : undefined);
    const plain = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 1,
      stage: 2,
      won: true,
      durationS: 10,
      goldDelta: 10,
      keyUsed: false,
      loot: [{ itemId: BOARD, slot: "schild", ilvl: 5, quality: 0, bonus: { life: 8 } }],
    });
    const kept = inventory([plain], "Held1");
    expect(kept[0]).toBe(plain.payload.type === "MissionCompleted" ? plain.payload.loot[0] : undefined);
    expect(kept[0]?.slot).toBe("schild");
  });

  it("legt ein altes Nebenhand-Ereignis auf die Rüstung und lässt ein normales Schild daneben", () => {
    const found = oldFind();
    const held = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 2, itemId: PANZER, slot: "nebenhand" });
    const worn = wornItems([found, held], "Held1", 20);
    expect(worn.ruestung?.uniqueId).toBe("wellenschild");
    expect(worn.nebenhand).toBeNull();
    expect(bonusFromGear([worn.ruestung!], 18)).toMatchObject({ life: 10, magicFind: 8 });
    const again = wornItems([found, held, held], "Held1", 20);
    expect(again.ruestung?.itemId).toBe(PANZER);
    expect(inventory([found, held], "Held1")).toHaveLength(1);

    const board = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 3,
      stage: 3,
      won: true,
      durationS: 10,
      goldDelta: 10,
      keyUsed: false,
      loot: [{ itemId: BOARD, slot: "schild", ilvl: 5, quality: 0, bonus: { life: 8 } }],
    });
    const hand = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 4, itemId: BOARD, slot: "nebenhand" });
    const both = wornItems([found, held, board, hand], "Held1", 20);
    expect(both.ruestung?.uniqueId).toBe("wellenschild");
    expect(both.nebenhand?.itemId).toBe(BOARD);

    const plate = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: NOW + 5,
      stage: 4,
      won: true,
      durationS: 10,
      goldDelta: 10,
      keyUsed: false,
      loot: [{ itemId: PLATE, slot: "ruestung", ilvl: 8, quality: 0, bonus: { life: 12 } }],
    });
    const later = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 6, itemId: PLATE, slot: "ruestung" });
    const replaced = wornItems([found, held, plate, later], "Held1", 20);
    expect(replaced.ruestung?.itemId).toBe(PLATE);
    expect(inventory([found, plate], "Held1").map((item) => item.itemId).sort()).toEqual([PANZER, PLATE].sort());
    const earlier = wornItems([plate, itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 1, itemId: PLATE, slot: "ruestung" }), found, held], "Held1", 20);
    expect(earlier.ruestung?.uniqueId).toBe("wellenschild");

    const bag = inventory([found], "Held1")[0];
    const empty = wornItems([found], "Held1", 20);
    expect(bag).toBeTruthy();
    if (bag) {
      expect(equipTarget(bag, empty, 20)).toBe("ruestung");
      expect(equipTarget(bag, worn, 20)).toBeNull();
    }
  });

  it("hält die drei Trophäen auf ihren aktuellen Werten und lässt einen Stand ohne sie gleich", () => {
    const worn = UNIQUES.map((item) => ({
      itemId: newUlid(NOW + item.ilvl),
      slot: item.slot,
      ilvl: item.ilvl,
      quality: 4 as const,
      uniqueId: item.uniqueId,
      bonus: { ...item.bonus },
    }));
    expect(bonusFromGear(worn, 10)).toMatchObject({ life: 48.9, dmg: 38, dodge: 6, magicFind: 16, critChance: 6, critDmg: 14 });
    const quiet = missionEvent({
      personId: "Held2",
      deviceId: DEVICE,
      nowMs: NOW,
      stage: 1,
      won: true,
      durationS: 10,
      goldDelta: 10,
      keyUsed: false,
      loot: [{ itemId: BOARD, slot: "waffe", ilvl: 1, quality: 0, bonus: { dmg: 4 } }],
    });
    expect(rewardUniques([oldFind()], "Held1", 18)[0]?.slot).toBe("ruestung");
    expect(inventory([quiet], "Held2")[0]?.slot).toBe("waffe");
    expect(wornItems([quiet], "Held2", 5).waffe).toBeNull();
  });
});
