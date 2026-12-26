import { describe, expect, it } from "vitest";
import { LOOT_SLOTS, type LootItem, type LootSlot } from "../src/engine/types";
import { chestPlan } from "../src/game/drops";
import { mulberry32 } from "../src/game/fight";
import { missionEvent, welcomeEvent } from "../src/ui/journal";
import { foundGrid, foundGroupWord, foundLoot, itemWord, runIds } from "../src/ui/mission-found-model";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const PERSON = "Held1";

function piece(slot: LootSlot, quality: LootItem["quality"], uniqueId?: string): LootItem {
  return { itemId: `${slot}-${quality}${uniqueId ?? ""}`, slot, ilvl: 3, quality, ...(uniqueId === undefined ? {} : { uniqueId }) };
}

function run(nowMs: number, loot: readonly LootItem[], extra?: { won?: boolean; keyUsed?: boolean; missionId?: string }) {
  return missionEvent({
    personId: PERSON,
    deviceId: DEVICE,
    nowMs,
    stage: 4,
    won: extra?.won ?? true,
    durationS: 12,
    goldDelta: 20,
    keyUsed: extra?.keyUsed ?? true,
    loot,
    missionId: extra?.missionId,
  });
}

describe("Beute der Truhe", () => {
  it("nimmt nur das neue Ereignis und nie den vorigen Lauf", () => {
    const first = run(1_000, [piece("waffe", 0)]);
    const before = runIds([], PERSON);
    expect(foundLoot([first], PERSON, before).map((item) => item.slot)).toEqual(["waffe"]);
    const nextBefore = runIds([first], PERSON);
    expect(foundLoot([first], PERSON, nextBefore)).toEqual([]);
    const second = run(2_000, [piece("schild", 2)]);
    expect(foundLoot([first, second], PERSON, nextBefore).map((item) => item.slot)).toEqual(["schild"]);
  });

  it("bleibt leer ohne Buchung, ohne Schlüssel, bei Niederlage und bei der Willkommenstruhe", () => {
    const older = run(1_000, [piece("ring", 1)]);
    const known = runIds([older], PERSON);
    expect(foundLoot([older], PERSON, known)).toEqual([]);
    expect(foundLoot([older, run(2_000, [piece("waffe", 0)], { keyUsed: false })], PERSON, known)).toEqual([]);
    expect(foundLoot([older, run(3_000, [piece("waffe", 0)], { won: false, keyUsed: false })], PERSON, known)).toEqual([]);
    const welcome = welcomeEvent({ personId: PERSON, deviceId: DEVICE, nowMs: 4_000 });
    expect(foundLoot([older, welcome], PERSON, known)).toEqual([]);
  });

  it("filtert die Trophäe heraus und ignoriert fremde Personen", () => {
    const loot = [piece("ruestung", 2), piece("amulett", 4, "krone")];
    const event = run(1_000, loot);
    expect(foundLoot([event], PERSON, new Set()).map((item) => item.itemId)).toEqual([loot[0]?.itemId]);
    const other = missionEvent({
      personId: "Held2",
      deviceId: DEVICE,
      nowMs: 2_000,
      stage: 2,
      won: true,
      durationS: 8,
      goldDelta: 10,
      keyUsed: true,
      loot: [piece("waffe", 3)],
    });
    expect(runIds([event, other], PERSON)).toEqual(new Set([event.id]));
    expect(foundLoot([other], PERSON, new Set())).toEqual([]);
  });

  it("benennt jeden Platz und jede Seltenheit", () => {
    const words = new Set<string>();
    for (const slot of LOOT_SLOTS) {
      for (const quality of [0, 1, 2, 3, 4, 5] as const) {
        words.add(itemWord(piece(slot, quality)));
      }
    }
    expect(words.size).toBe(60);
    expect(itemWord(piece("waffe", 0))).toBe("Waffe, gewöhnlich");
    expect(itemWord(piece("zweihand", 1))).toBe("Zweihandwaffe, ungewöhnlich");
    expect(itemWord(piece("schild", 2))).toBe("Schild, magisch");
    expect(itemWord(piece("umhang", 3))).toBe("Umhang, selten");
    expect(itemWord(piece("amulett", 4))).toBe("Amulett, episch");
    expect(itemWord(piece("amulett", 5))).toBe("Amulett, legendär");
    expect(itemWord(piece("ruestung", 0))).toBe("Rüstung, gewöhnlich");
    expect(itemWord(piece("beine", 0))).toBe("Beine, gewöhnlich");
    expect(itemWord(piece("schuhe", 0))).toBe("Schuhe, gewöhnlich");
    expect(itemWord(piece("handschuhe", 0))).toBe("Handschuhe, gewöhnlich");
    expect(itemWord(piece("ring", 0))).toBe("Ring, gewöhnlich");
  });

  it("sagt 1 Fund und N Funde", () => {
    expect(foundGroupWord(1)).toBe("1 Fund");
    expect(foundGroupWord(2)).toBe("2 Funde");
    expect(foundGroupWord(11)).toBe("11 Funde");
  });

  it("kennt Seeds für 9, 10 und 11 Funde", () => {
    expect(chestPlan(mulberry32(1_185_684), false)).toHaveLength(9);
    expect(chestPlan(mulberry32(29_950_707), false)).toHaveLength(10);
    expect(chestPlan(mulberry32(1_512_494_293), false)).toHaveLength(11);
  });

  it("legt das Raster so, dass es in 412 und in 360 bleibt", () => {
    const expected: Record<number, { tile: number; per: number }> = {
      1: { tile: 56, per: 1 },
      4: { tile: 56, per: 4 },
      5: { tile: 48, per: 4 },
      8: { tile: 48, per: 4 },
      9: { tile: 40, per: 5 },
      10: { tile: 40, per: 5 },
      11: { tile: 40, per: 6 },
      12: { tile: 40, per: 6 },
    };
    for (const [count, grid] of Object.entries(expected)) {
      expect(foundGrid(Number(count))).toEqual(grid);
      const width = grid.tile * grid.per + 6 * (grid.per - 1);
      expect(width).toBeLessThanOrEqual(356);
      expect(width).toBeLessThanOrEqual(296);
    }
  });
});
