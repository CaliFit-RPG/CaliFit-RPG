import { describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid, parseEventJson, projectPerson } from "../src/engine";
import type { LootItem } from "../src/engine/types";
import { goldOf, keysOf, stageOf } from "../src/game/project-game";
import { inventory, itemNpcSaleGold, itemSaleGold, saleGold, sellTier, wornItems } from "../src/game/worn";
import { itemEvent, itemSoldEvent, missionEvent } from "../src/ui/journal";
import { EVENT_TYPES } from "../src/sync/protocol";
import { pullHolds } from "../src/sync/session";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const NOW = Date.parse("2026-11-21T08:00:00Z");
const OLD = new Set(["ExerciseLogged", "EntryVoided", "EntryCorrected", "PointAllocated", "LookChosen", "MissionCompleted", "IdleCollected", "IdleAreaChosen", "ItemEquipped", "SkillUnlocked", "SkillLoadoutChosen"]);

function piece(ms: number, quality: 0 | 1 | 2 | 3 | 4, uniqueId?: string, ilvl = 1): LootItem {
  return { itemId: newUlid(ms), slot: "ring", ilvl, quality, uniqueId, bonus: { life: 2 } };
}

function found(loot: readonly LootItem[], stage = 1) {
  return missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW, stage, won: true, durationS: 10, goldDelta: 10, keyUsed: false, loot });
}

function sold(ms: number, item: LootItem, stage: number, tier = sellTier(item) ?? 1, personId: "Held1" | "Held2" = "Held1") {
  return itemSoldEvent({ personId, deviceId: DEVICE, nowMs: ms, itemId: item.itemId, tier, stage });
}

describe("Gegenstand verkaufen (Formelpreis)", () => {
  it("Preis = 8 / 18 / 35 / 65 % des Etappen-Sieggolds (und itemSaleGold koppelt an ilvl)", () => {
    expect([1, 2, 3, 4].map((tier) => saleGold(1, tier as 1 | 2 | 3 | 4))).toEqual([3, 7, 14, 26]);
    expect([1, 2, 3, 4].map((tier) => saleGold(59, tier as 1 | 2 | 3 | 4))).toEqual([20, 45, 87, 162]);
    expect([1, 2, 3, 4].map((tier) => saleGold(60, tier as 1 | 2 | 3 | 4))).toEqual([20, 46, 89, 166]);
    for (let stage = 1; stage <= 500; stage += 1) {
      const [p1, p2, p3, p4] = ([1, 2, 3, 4] as const).map((tier) => saleGold(stage, tier));
      expect(p2).toBeGreaterThan(p1 ?? 0);
      expect(p3).toBeGreaterThan(p2 ?? 0);
      expect(p4).toBeGreaterThan(p3 ?? 0);
    }
  });

  it("zahlt je Seltenheit und nimmt das Teil aus der Tasche", () => {
    const goods = [piece(NOW + 1, 0), piece(NOW + 2, 1), piece(NOW + 3, 2), piece(NOW + 4, 3)];
    expect(goods.map(sellTier)).toEqual([1, 2, 3, 4]);
    const purse = found(goods);
    const sales = goods.map((item, index) => sold(NOW + 10 + index, item, 1));
    expect(goldOf([purse, ...sales], "Held1")).toBe(10 + 3 + 7 + 14 + 26);
    expect(inventory([purse, ...sales], "Held1")).toEqual([]);
    const parsed = parseEventJson(canonicalEventJson(sales[0]));
    expect(parsed?.payload).toEqual(sales[0].payload);
    expect(canonicalEventJson(sales[0])).toContain('"payload":{"itemId":"' + goods[0].itemId + '","stage":1,"tier":1}');
    const raw = JSON.parse(canonicalEventJson(sales[0])) as Record<string, unknown>;
    for (const bad of [{ tier: 0, stage: 1 }, { tier: 6, stage: 1 }, { tier: 1, stage: 0 }, { tier: 1, stage: 501 }, { tier: 1.5, stage: 1 }, { tier: 1, stage: 1, goldGained: 3 }, { tier: 1 }]) {
      expect(parseEventJson(JSON.stringify({ ...raw, payload: { itemId: goods[0].itemId, ...bad } }))).toBeNull();
    }
    expect(projectPerson("Held1", [purse, ...sales], "2026-11-21")).toBeTruthy();
    expect(keysOf([purse], "Held1")).toBe(keysOf([purse, ...sales], "Held1"));
    expect(stageOf([purse], "Held1")).toBe(stageOf([purse, ...sales], "Held1"));
  });

  it("P1-04: Verkaufspreis richtet sich nach item.ilvl (keine Hort-Arbitrage auf höheren Etappen)", () => {
    const goodsLv25 = [piece(NOW + 1, 0, undefined, 25), piece(NOW + 2, 1, undefined, 25), piece(NOW + 3, 2, undefined, 25), piece(NOW + 4, 3, undefined, 25)];
    const purse = found(goodsLv25, 59);
    expect(stageOf([purse], "Held1")).toBe(60);
    const sales = goodsLv25.map((item, index) => sold(NOW + 10 + index, item, 60));
    const expectedSum = ([1, 2, 3, 4] as const).reduce((acc, tier) => acc + itemSaleGold(25, tier), 0);
    expect(goldOf([purse, ...sales], "Held1")).toBe(10 + expectedSum);
    // Ein ilvl-1-Item verkauft auf Etappe 60 bringt denselben Preis wie auf Etappe 1 (0x Arbitrage)
    const oldTrash = piece(NOW + 5, 0, undefined, 1);
    const trashPurse = found([oldTrash], 59);
    expect(goldOf([trashPurse, sold(NOW + 20, oldTrash, 60)], "Held1")).toBe(10 + itemSaleGold(1, 1));
    const greedy = sold(NOW + 20, goodsLv25[0], 61);
    expect(goldOf([purse, greedy], "Held1")).toBe(10);
    expect(inventory([purse, greedy], "Held1")).toHaveLength(4);
  });

  it("lässt Trophäen an NPCs zu Festpreis verkaufen, schützt getragene Teile und erlaubt Wiedererwerb", () => {
    const plain = piece(NOW + 1, 0);
    const trophy = piece(NOW + 2, 4, "laubwacht");
    const purse = found([plain, trophy]);
    expect(sellTier(trophy)).toBe(5);
    const worn = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 3, itemId: plain.itemId, slot: "ring1" });
    const soldWorn = sold(NOW + 4, plain, 1);
    expect(goldOf([purse, worn, soldWorn], "Held1")).toBe(10);
    expect(wornItems([purse, worn, soldWorn], "Held1", 1).ring1?.itemId).toBe(plain.itemId);
    expect(inventory([purse, worn, soldWorn], "Held1")).toHaveLength(2);
    // Falsche Verkaufsstufe (tier 4 statt 5) wird abgewiesen; tier 5 verkauft Unique an NPC
    expect(goldOf([purse, sold(NOW + 5, trophy, 1, 4)], "Held1")).toBe(10);
    const npcTrophyGold = itemNpcSaleGold(trophy) ?? 0;
    expect(npcTrophyGold).toBe(60);
    const soldTrophy = sold(NOW + 5, trophy, 1, 5);
    expect(goldOf([purse, soldTrophy], "Held1")).toBe(10 + npcTrophyGold);
    expect(inventory([purse, soldTrophy], "Held1")).toHaveLength(1);
    // Nach Verkauf kann dasselbe Unique erneut erworben werden
    const secondTrophy = piece(NOW + 20, 4, "laubwacht");
    const secondDrop = missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 21, stage: 1, won: true, durationS: 10, goldDelta: 0, keyUsed: false, loot: [secondTrophy] });
    expect(inventory([purse, soldTrophy, secondDrop], "Held1").some((i) => i.itemId === secondTrophy.itemId)).toBe(true);
    const pricey = sold(NOW + 6, plain, 1, 4);
    expect(goldOf([purse, pricey], "Held1")).toBe(10);
    expect(inventory([purse, pricey], "Held1")).toHaveLength(2);
    expect(goldOf([purse, sold(NOW + 7, plain, 1), sold(NOW + 8, plain, 2)], "Held1")).toBe(13);
    expect(goldOf([purse, sold(NOW + 9, plain, 1, 1, "Held2")], "Held1")).toBe(10);
    expect(pullHolds(1, "ItemSold", OLD)).toBe(true);
    expect(EVENT_TYPES.has("ItemSold")).toBe(true);
  });

  it("Gültigkeit hängt nicht vom Level ab: Gold und Tasche stimmen immer überein", () => {
    const high = piece(NOW + 1, 1, undefined, 30);
    const purse = found([high]);
    const wear = itemEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 2, itemId: high.itemId, slot: "ring1" });
    const sale = sold(NOW + 3, high, 1);
    const events = [purse, wear, sale];
    // Keine Level-Sperre mehr: Item ist sofort angelegt und daher vor Verkauf geschützt
    expect(wornItems(events, "Held1", 1).ring1?.itemId).toBe(high.itemId);
    expect(goldOf(events, "Held1")).toBe(10);
    expect(inventory(events, "Held1", 1)).toHaveLength(1);
    expect(inventory(events, "Held1", 99)).toHaveLength(1);
  });
});
