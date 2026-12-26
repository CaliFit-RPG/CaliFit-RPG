import "fake-indexeddb/auto";
import { existsSync, readFileSync } from "node:fs";
import { findKotlinProtocolPath } from "./kotlin-protocol-path";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalEventJson, newUlid, parseEventJson, parseStrictEventJson, type GameEvent } from "../src/engine";
import type { LootItem } from "../src/engine/types";
import { EVENT_TYPES as RELAY_EVENT_TYPES } from "../../relay-worker/src/constants";
import { EVENT_TYPES as WEB_EVENT_TYPES } from "../src/sync/protocol";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import {
  MAX_LISTINGS_PER_PERSON,
  isMarketEligible,
  isPlausibleMarketItem,
  itemNpcSaleGold,
  marketPrice,
  planMarketBuy,
  planMarketList,
  planMarketUnlist,
  sellTier,
} from "../src/game/market";
import { goldOf } from "../src/game/project-game";
import { NORDSTERN_ITEM, WINTER_MISSION_ID, ownsNordsternCap } from "../src/game/events";
import { effectiveRingCharges, formatRingChargesMeta, ringChargesFromEvents } from "../src/game/ring-charges";
import {
  activeMarketListings,
  bossTrophy,
  inventory,
  marketSalesForSeller,
  planLevelUpgrade,
  settlementEventsForBuyerReset,
  wornItems,
} from "../src/game/worn";
import { openFamilyStore } from "../src/store";
import {
  bossAttackedEvent,
  goalClaimedEvent,
  idleEvent,
  itemEvent,
  itemSoldEvent,
  itemUpgradedEvent,
  marketBoughtEvent,
  marketListedEvent,
  marketSettledEvent,
  marketUnlistedEvent,
  missionEvent,
  skillUnlockEvent,
} from "../src/ui/journal";
import { compareStats, sellableJunk } from "../src/ui/gear-screen-model";
import { marketItemTitle, sortMarketListings } from "../src/ui/market-panel-model";
import {
  advanceSeenMarketSales,
  isMarketSaleSeen,
  marketListingsSeenKey,
  marketSalesSeenKey,
  readSeenMarketListings,
  readSeenMarketSales,
  writeSeenMarketListings,
  writeSeenMarketSales,
} from "../src/ui/market-seen";

const DEV_HELD1 = "01ADMNADMNADMNADMNADMNADMN";
const DEV_HELD3 = "01JAK0BJAK0BJAK0BJAK0BJAK0";
const DEV_HELD4 = "01J0NATHANJ0NATHANJ0NATHAN";
const NOW = Date.parse("2026-12-10T10:00:00Z");

function makeLoot(
  ms: number,
  quality: 0 | 1 | 2 | 3 | 4 | 5,
  opts?: { slot?: LootItem["slot"]; ilvl?: number; uniqueId?: string; bonus?: Record<string, number> },
): LootItem {
  const defaultBonus: Record<string, number> = quality >= 2 ? { dmg: 6, critChance: 3 } : { dmg: 6 };
  return {
    itemId: newUlid(ms),
    slot: opts?.slot ?? "waffe",
    ilvl: opts?.ilvl ?? 10,
    quality,
    ...(opts?.uniqueId ? { uniqueId: opts.uniqueId } : {}),
    bonus: opts?.bonus ?? defaultBonus,
  };
}

function dropWithGold(personId: string, deviceId: string, ms: number, goldDelta: number, loot: readonly LootItem[] = []) {
  return missionEvent({
    personId,
    deviceId,
    nowMs: ms,
    stage: 1,
    won: true,
    durationS: 20,
    goldDelta,
    keyUsed: loot.length > 0,
    loot,
  });
}

describe("Familien-Marktplatz & Unique-Verkauf", () => {
  it("berechnet Festpreise sauber von Grau bis Legendär & Uniques und hält Marktpreis strikt über NPC-Preis", () => {
    // Reguläre Items ohne Bonus bleiben unverkäuflich auf dem Markt
    expect(isMarketEligible(makeLoot(NOW, 0, { bonus: {} }))).toBe(false);
    expect(isMarketEligible(makeLoot(NOW, 1, { bonus: {} }))).toBe(false);
    expect(isMarketEligible(makeLoot(NOW, 0))).toBe(true);
    expect(isMarketEligible(makeLoot(NOW, 1))).toBe(true);
    expect(marketPrice(makeLoot(NOW, 0, { bonus: {} }))).toBeNull();

    for (const ilvl of [1, 10, 18, 25, 50, 99]) {
      for (const q of [0, 1, 2, 3, 4, 5] as const) {
        const regular = makeLoot(NOW + q, q, { ilvl });
        const mp = marketPrice(regular);
        const npc = itemNpcSaleGold(regular);
        expect(mp).not.toBeNull();
        expect(npc).not.toBeNull();
        expect(mp!).toBeGreaterThanOrEqual(10);
        expect(mp!).toBeGreaterThan(npc!);
      }
      const unique = makeLoot(NOW + 9, 5, { ilvl, uniqueId: "donnerkeil" });
      const uniqueMp = marketPrice(unique)!;
      const uniqueNpc = itemNpcSaleGold(unique)!;
      expect(uniqueMp).toBeGreaterThan(uniqueNpc);
    }

    for (const ilvl of [1, 10]) {
      const grey = makeLoot(NOW + 10, 0, { ilvl });
      const green = makeLoot(NOW + 11, 1, { ilvl });
      const blue = makeLoot(NOW + 12, 2, { ilvl });
      const yellow = makeLoot(NOW + 13, 3, { ilvl });
      const epic = makeLoot(NOW + 14, 4, { ilvl });
      const leg = makeLoot(NOW + 15, 5, { ilvl });
      const unique = makeLoot(NOW + 16, 5, { ilvl, uniqueId: "donnerkeil" });
      expect(marketPrice(green)!).toBeGreaterThan(marketPrice(grey)!);
      expect(marketPrice(blue)!).toBeGreaterThan(marketPrice(green)!);
      expect(marketPrice(yellow)!).toBeGreaterThan(marketPrice(blue)!);
      expect(marketPrice(epic)!).toBeGreaterThan(marketPrice(yellow)!);
      expect(marketPrice(leg)!).toBeGreaterThan(marketPrice(epic)!);
      expect(marketPrice(unique)!).toBeGreaterThan(marketPrice(leg)!);
    }
  });

  it("lässt Grau & Grün listen, zählt sie ins 10er-Limit und erlaubt Rücknahme + gewohnten NPC-Verkauf", () => {
    const greyBoots = makeLoot(NOW + 1, 0, { slot: "schuhe", ilvl: 10, bonus: { life: 4 } });
    const greenRing = makeLoot(NOW + 2, 1, { slot: "ring", ilvl: 10, bonus: { dmg: 5, critChance: 2 } });
    const greyPrice = marketPrice(greyBoots)!;
    const greenPrice = marketPrice(greenRing)!;
    const lGrey = newUlid(NOW + 100);
    const lGreen = newUlid(NOW + 101);
    const lGreen2 = newUlid(NOW + 102);

    const dropEv = dropWithGold("Held1", DEV_HELD1, NOW + 10, 100, [greyBoots, greenRing]);
    const held3Gold = dropWithGold("Held3", DEV_HELD3, NOW + 11, 200);
    const listGrey = marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 20, listingId: lGrey, item: greyBoots, price: greyPrice });
    const listGreen = marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 21, listingId: lGreen, item: greenRing, price: greenPrice });

    expect(activeMarketListings([dropEv, listGrey, listGreen])).toHaveLength(2);
    expect(inventory([dropEv, listGrey, listGreen], "Held1")).toEqual([]);

    // Rücknahme des grauen Items -> wieder im Rucksack -> gewohnter NPC-Verkauf (ItemSold)
    const unlistGrey = marketUnlistedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 30, listingId: lGrey });
    const afterUnlist = [dropEv, listGrey, listGreen, unlistGrey];
    expect(activeMarketListings(afterUnlist).map((l) => l.listingId)).toEqual([lGreen]);
    expect(inventory(afterUnlist, "Held1").map((i) => i.itemId)).toEqual([greyBoots.itemId]);

    const sellGrey = itemSoldEvent({
      personId: "Held1",
      deviceId: DEV_HELD1,
      nowMs: NOW + 40,
      itemId: greyBoots.itemId,
      tier: sellTier(greyBoots)!,
      stage: 1,
    });
    const afterNpcSell = [...afterUnlist, sellGrey];
    expect(inventory(afterNpcSell, "Held1")).toEqual([]);
    expect(goldOf(afterNpcSell, "Held1")).toBe(100 + itemNpcSaleGold(greyBoots)!);

    // Grünes Item wird von Held3 gekauft und kann anschließend auch von Held3 regulär ans Spiel verkauft werden
    const buyGreen = marketBoughtEvent({
      personId: "Held3",
      deviceId: DEV_HELD3,
      nowMs: NOW + 50,
      listingId: lGreen,
      sellerId: "Held1",
      item: greenRing,
      price: greenPrice,
    });
    const afterHeld3Buy = [...afterNpcSell, held3Gold, buyGreen];
    expect(inventory(afterHeld3Buy, "Held3").map((i) => i.itemId)).toEqual([greenRing.itemId]);
    expect(goldOf(afterHeld3Buy, "Held1")).toBe(100 + itemNpcSaleGold(greyBoots)! + greenPrice);
    expect(goldOf(afterHeld3Buy, "Held3")).toBe(200 - greenPrice);

    const held3SellsGreen = itemSoldEvent({
      personId: "Held3",
      deviceId: DEV_HELD3,
      nowMs: NOW + 60,
      itemId: greenRing.itemId,
      tier: sellTier(greenRing)!,
      stage: 1,
    });
    const afterHeld3NpcSell = [...afterHeld3Buy, held3SellsGreen];
    expect(inventory(afterHeld3NpcSell, "Held3")).toEqual([]);
    expect(goldOf(afterHeld3NpcSell, "Held3")).toBe(200 - greenPrice + itemNpcSaleGold(greenRing)!);

    // Plausibilitätsprüfung akzeptiert Grau/Grün mit passenden Affixen, lehnt 0er/6er-Unfug ab
    expect(isPlausibleMarketItem(greyBoots)).toBe(true);
    expect(isPlausibleMarketItem(greenRing)).toBe(true);
    expect(isPlausibleMarketItem(makeLoot(NOW + 3, 0, { bonus: {} }))).toBe(false);
    expect(marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 70, listingId: lGreen2, item: greenRing, price: greenPrice }).payload.type).toBe("MarketListed");
  });

  it("beherrscht Einstellen → Zurücknehmen → Kaufen (1:1 Gold) → Aufwerten → Durchreichen", () => {
    const sword = makeLoot(NOW + 1, 2, { ilvl: 10, bonus: { dmg: 5, critChance: 3 } });
    const price = marketPrice(sword)!;
    const listing1 = newUlid(NOW + 100);
    const listing2 = newUlid(NOW + 200);
    const listing3 = newUlid(NOW + 300);

    const held1Drop = dropWithGold("Held1", DEV_HELD1, NOW + 10, 50, [sword]);
    const held3Gold = dropWithGold("Held3", DEV_HELD3, NOW + 11, 300);
    const listed1 = marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 20, listingId: listing1, item: sword, price });
    const unlisted1 = marketUnlistedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 30, listingId: listing1 });

    // Nach Zurücknehmen wieder in Admins Rucksack & kein aktives Angebot
    expect(activeMarketListings([held1Drop, listed1, unlisted1])).toEqual([]);
    expect(inventory([held1Drop, listed1, unlisted1], "Held1").map((i) => i.itemId)).toEqual([sword.itemId]);

    // Erneut einstellen und Held3 kauft
    const listed2 = marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 40, listingId: listing2, item: sword, price });
    const bought = marketBoughtEvent({
      personId: "Held3",
      deviceId: DEV_HELD3,
      nowMs: NOW + 50,
      listingId: listing2,
      sellerId: "Held1",
      item: sword,
      price,
    });
    const eventsAfterBuy = [held1Drop, held3Gold, listed1, unlisted1, listed2, bought];
    expect(activeMarketListings(eventsAfterBuy)).toEqual([]);
    expect(inventory(eventsAfterBuy, "Held1")).toEqual([]);
    expect(inventory(eventsAfterBuy, "Held3").map((i) => i.itemId)).toEqual([sword.itemId]);
    // Exakt 1:1 Gold-Transfer
    expect(goldOf(eventsAfterBuy, "Held1")).toBe(50 + price);
    expect(goldOf(eventsAfterBuy, "Held3")).toBe(300 - price);
    expect(marketSalesForSeller(eventsAfterBuy, "Held1")).toHaveLength(1);
    expect(marketSalesForSeller(eventsAfterBuy, "Held1")[0]?.buyerId).toBe("Held3");

    // Held3 legt an, wertet auf, legt ab und reicht an Held4 weiter (inkl. Upgradepreis)
    const upgradePlan = planLevelUpgrade(sword, 12, 10)!;
    const held3Equip = itemEvent({ personId: "Held3", deviceId: DEV_HELD3, nowMs: NOW + 60, itemId: sword.itemId, slot: "waffe" });
    const held3Upgrade = itemUpgradedEvent({
      personId: "Held3",
      deviceId: DEV_HELD3,
      nowMs: NOW + 70,
      itemId: sword.itemId,
      kind: "level",
      ilvl: upgradePlan.ilvl,
      quality: sword.quality,
      bonus: upgradePlan.bonus,
      goldSpent: upgradePlan.goldSpent,
    });
    // Kann angelegtes Item nicht einstellen, bevor es abgelegt wird
    const upgradedSword: LootItem = { ...sword, ilvl: upgradePlan.ilvl };
    const upgradedPrice = marketPrice(upgradedSword)!;
    const blockedList = marketListedEvent({
      personId: "Held3",
      deviceId: DEV_HELD3,
      nowMs: NOW + 75,
      listingId: listing3,
      item: upgradedSword,
      price: upgradedPrice,
    });
    expect(activeMarketListings([...eventsAfterBuy, held3Equip, held3Upgrade, blockedList])).toEqual([]);

    // Held3 legt ab und reicht an Held4 (A -> B -> C) und zurück an Held1 (A) durch
    const held3Unequip = {
      id: newUlid(NOW + 76),
      personId: "Held3",
      deviceId: DEV_HELD3,
      createdAt: new Date(NOW + 76).toISOString(),
      localDate: "2026-12-10",
      schemaVersion: 1,
      payload: { type: "ItemUnequipped" as const, slot: "waffe" as const },
    };
    const listed3 = marketListedEvent({
      personId: "Held3",
      deviceId: DEV_HELD3,
      nowMs: NOW + 80,
      listingId: listing3,
      item: upgradedSword,
      price: upgradedPrice,
    });
    const jonGold = dropWithGold("Held4", DEV_HELD4, NOW + 81, 500);
    const bought3 = marketBoughtEvent({
      personId: "Held4",
      deviceId: DEV_HELD4,
      nowMs: NOW + 90,
      listingId: listing3,
      sellerId: "Held3",
      item: upgradedSword,
      price: upgradedPrice,
    });
    const listing4 = newUlid(NOW + 310);
    const listed4 = marketListedEvent({
      personId: "Held4",
      deviceId: DEV_HELD4,
      nowMs: NOW + 100,
      listingId: listing4,
      item: upgradedSword,
      price: upgradedPrice,
    });
    const boughtBackByHeld1 = marketBoughtEvent({
      personId: "Held1",
      deviceId: DEV_HELD1,
      nowMs: NOW + 110,
      listingId: listing4,
      sellerId: "Held4",
      item: upgradedSword,
      price: upgradedPrice,
    });
    const chainEvents = [
      ...eventsAfterBuy,
      held3Equip,
      held3Upgrade,
      held3Unequip,
      listed3,
      jonGold,
      bought3,
      listed4,
      boughtBackByHeld1,
    ];
    expect(inventory(chainEvents, "Held1").map((i) => i.itemId)).toEqual([sword.itemId]);
    expect(inventory(chainEvents, "Held3")).toEqual([]);
    expect(inventory(chainEvents, "Held4")).toEqual([]);
    expect(goldOf(chainEvents, "Held3")).toBe(300 - price - upgradePlan.goldSpent + upgradedPrice);
    expect(goldOf(chainEvents, "Held4")).toBe(500);
    expect(goldOf(chainEvents, "Held1")).toBe(50 + price - upgradedPrice);
  });

  it("schützt bei Offline-Race-Conditions (Doppelkauf, Unlist vs Buy, knappes Gold)", () => {
    const relic = makeLoot(NOW + 1, 3, { ilvl: 10 });
    const price = marketPrice(relic)!;
    const listingId = newUlid(NOW + 50);
    const held1Drop = dropWithGold("Held1", DEV_HELD1, NOW + 10, 0, [relic]);
    const listed = marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 20, listingId, item: relic, price });
    const held3Gold = dropWithGold("Held3", DEV_HELD3, NOW + 11, 500);
    const jonGold = dropWithGold("Held4", DEV_HELD4, NOW + 12, 500);

    // Held3 & Held4 kaufen offline gleichzeitig: früherer Zeitstempel (Held3) gewinnt
    const buyHeld3 = marketBoughtEvent({ personId: "Held3", deviceId: DEV_HELD3, nowMs: NOW + 30, listingId, sellerId: "Held1", item: relic, price });
    const buyJon = marketBoughtEvent({ personId: "Held4", deviceId: DEV_HELD4, nowMs: NOW + 35, listingId, sellerId: "Held1", item: relic, price });
    const raceEvents = [held1Drop, held3Gold, jonGold, listed, buyHeld3, buyJon];

    expect(inventory(raceEvents, "Held3").map((i) => i.itemId)).toEqual([relic.itemId]);
    expect(inventory(raceEvents, "Held4")).toEqual([]);
    expect(goldOf(raceEvents, "Held1")).toBe(price);
    expect(goldOf(raceEvents, "Held3")).toBe(500 - price);
    expect(goldOf(raceEvents, "Held4")).toBe(500);

    // Unlist vor Buy: Kauf wird ignoriert, Verkäufer behält Item
    const unlistBefore = marketUnlistedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 25, listingId });
    const unlistRace = [held1Drop, held3Gold, listed, unlistBefore, buyHeld3];
    expect(inventory(unlistRace, "Held1").map((i) => i.itemId)).toEqual([relic.itemId]);
    expect(inventory(unlistRace, "Held3")).toEqual([]);
    expect(goldOf(unlistRace, "Held1")).toBe(0);
    expect(goldOf(unlistRace, "Held3")).toBe(500);

    // Knappes Gold: 2 Angebote, Gold reicht nur für 1 -> zweiter Kauf verpufft
    const relic2 = makeLoot(NOW + 2, 3, { ilvl: 10 });
    const listingId2 = newUlid(NOW + 51);
    const held1Drop2 = dropWithGold("Held1", DEV_HELD1, NOW + 13, 0, [relic2]);
    const listed2 = marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 21, listingId: listingId2, item: relic2, price });
    const tightHeld3Gold = dropWithGold("Held3", DEV_HELD3, NOW + 14, price);
    const buy2 = marketBoughtEvent({ personId: "Held3", deviceId: DEV_HELD3, nowMs: NOW + 40, listingId: listingId2, sellerId: "Held1", item: relic2, price });
    const tightEvents = [held1Drop, held1Drop2, tightHeld3Gold, listed, listed2, buyHeld3, buy2];
    expect(inventory(tightEvents, "Held3")).toHaveLength(1);
    expect(goldOf(tightEvents, "Held3")).toBe(0);
    expect(goldOf(tightEvents, "Held1")).toBe(price);
  });

  it("erzwingt Max-10-Limit, Qualitäts-/Preis-Guards, Selbstkauf-Sperre & Einzel-Reset-Schutz", () => {
    const white = makeLoot(NOW + 1, 0);
    const green = makeLoot(NOW + 2, 1);
    const wornBlue = makeLoot(NOW + 3, 2);
    const extras = Array.from({ length: 11 }, (_, idx) => makeLoot(NOW + 10 + idx, 2));
    const setup = [
      dropWithGold("Held1", DEV_HELD1, NOW + 5, 0, [white, green, wornBlue, ...extras]),
      itemEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 6, itemId: wornBlue.itemId, slot: "waffe" }),
      dropWithGold("Held3", DEV_HELD3, NOW + 7, 1000),
    ];

    const badListings = [
      marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 20, item: white, price: 20 }),
      marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 21, item: green, price: 20 }),
      marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 22, item: wornBlue, price: marketPrice(wornBlue)! }),
      marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 23, item: extras[0], price: 9999 }),
    ];
    expect(activeMarketListings([...setup, ...badListings])).toEqual([]);

    const valid11 = extras.map((item, idx) =>
      marketListedEvent({
        personId: "Held1",
        deviceId: DEV_HELD1,
        nowMs: NOW + 40 + idx,
        listingId: newUlid(NOW + 100 + idx),
        item,
        price: marketPrice(item)!,
      }),
    );
    const active = activeMarketListings([...setup, ...valid11]);
    expect(active).toHaveLength(MAX_LISTINGS_PER_PERSON);
    expect(inventory([...setup, ...valid11], "Held1")).toHaveLength(4); // white + green + wornBlue + 11. Extra

    // Selbstkauf wird blockiert (sowohl Parser als auch Projektion)
    const firstListing = active[0];
    const selfBuy = marketBoughtEvent({
      personId: "Held1",
      deviceId: DEV_HELD1,
      nowMs: NOW + 80,
      listingId: firstListing.listingId,
      sellerId: "Held1",
      item: firstListing.item,
      price: firstListing.price,
    });
    expect(parseEventJson(canonicalEventJson(selfBuy))).toBeNull();

    // Einzel-Reset-Schutz (Fall B): Verkäufer wurde resettet (nur MarketBought im Log), Käufer behält Item
    const buyAfterSellerReset = marketBoughtEvent({
      personId: "Held3",
      deviceId: DEV_HELD3,
      nowMs: NOW + 90,
      listingId: newUlid(NOW + 999),
      sellerId: "Held1",
      item: extras[0],
      price: marketPrice(extras[0])!,
    });
    const postResetEvents = [dropWithGold("Held3", DEV_HELD3, NOW + 7, 1000), buyAfterSellerReset];
    expect(inventory(postResetEvents, "Held3").map((i) => i.itemId)).toEqual([extras[0].itemId]);
    expect(goldOf(postResetEvents, "Held3")).toBe(1000 - marketPrice(extras[0])!);
  });

  it("schützt Uniques als Handelsschatz inkl. Nordstern, verhindert Doppel-Tragen und schließt Junk aus", () => {
    const nordstern = makeLoot(NOW + 1, 5, { slot: "umhang", ilvl: NORDSTERN_ITEM.ilvl, uniqueId: "nordstern", bonus: { ...NORDSTERN_ITEM.bonus } });
    const ring1 = makeLoot(NOW + 2, 5, { slot: "ring", ilvl: 10, uniqueId: "seelenfinder", bonus: { magicFind: 10 } });
    const ring2 = makeLoot(NOW + 3, 5, { slot: "ring", ilvl: 10, uniqueId: "seelenfinder", bonus: { magicFind: 10 } });

    expect(isMarketEligible(nordstern)).toBe(true);
    expect(isMarketEligible(ring1)).toBe(true);
    expect(sellableJunk([nordstern, ring1], { waffe: null, nebenhand: null, umhang: null, ruestung: null, beine: null, schuhe: null, handschuhe: null, ring1: null, ring2: null, amulett: null }, 20)).toEqual([]);

    // Zweiten identischen Unique-Ring über Markt erwerben -> wearItem ersetzt den anderen Slot
    const listingRing = newUlid(NOW + 40);
    const events = [
      dropWithGold("Held1", DEV_HELD1, NOW + 10, 500, [ring1, nordstern]),
      dropWithGold("Held2", DEV_HELD3, NOW + 11, 500, [ring2]),
      marketListedEvent({ personId: "Held2", deviceId: DEV_HELD3, nowMs: NOW + 20, listingId: listingRing, item: ring2, price: marketPrice(ring2)! }),
      marketBoughtEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 30, listingId: listingRing, sellerId: "Held2", item: ring2, price: marketPrice(ring2)! }),
      itemEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 40, itemId: ring1.itemId, slot: "ring1" }),
      itemEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 50, itemId: ring2.itemId, slot: "ring2" }),
    ];
    const held1Worn = wornItems(events, "Held1", 20);
    expect(held1Worn.ring2?.itemId).toBe(ring2.itemId);
    expect(held1Worn.ring1).toBeNull();
  });

  it("blockt Cross-Person-Uhrzeitdrift (B-01), Fall-B-God-Mode-Items (B-02) & Legacy-v1-Items (M-02)", () => {
    // [B-01] Käufer-Uhr geht 3s nach -> MarketBought.createdAt < MarketListed.createdAt
    const donnerkeil = makeLoot(NOW + 1, 5, {
      slot: "waffe",
      ilvl: 15,
      uniqueId: "donnerkeil",
      bonus: { dmg: 10, critChance: 6, hit: 6 },
    });
    const dkPrice = marketPrice(donnerkeil)!;
    const listingId = newUlid(NOW + 200);
    const held1Drop = dropWithGold("Held1", DEV_HELD1, NOW + 10, 0, [donnerkeil]);
    const held3Gold = dropWithGold("Held3", DEV_HELD3, NOW + 11, dkPrice + 500);
    const listedAt5 = marketListedEvent({
      personId: "Held1",
      deviceId: DEV_HELD1,
      nowMs: NOW + 50_000,
      listingId,
      item: donnerkeil,
      price: dkPrice,
    });
    const skewedBuyAt2 = marketBoughtEvent({
      personId: "Held3",
      deviceId: DEV_HELD3,
      nowMs: NOW + 47_000, // 3 s vor MarketListed!
      listingId,
      sellerId: "Held1",
      item: donnerkeil,
      price: dkPrice,
    });
    // Held1 versucht zusätzlich Unlist nachher: darf kein Duplikat und kein Zombie-Angebot geben
    const unlistAfter = marketUnlistedEvent({
      personId: "Held1",
      deviceId: DEV_HELD1,
      nowMs: NOW + 55_000,
      listingId,
    });
    const skewEvents = [held1Drop, held3Gold, listedAt5, skewedBuyAt2, unlistAfter];
    expect(inventory(skewEvents, "Held1")).toEqual([]);
    expect(inventory(skewEvents, "Held3").map((i) => i.itemId)).toEqual([donnerkeil.itemId]);
    expect(activeMarketListings(skewEvents)).toEqual([]);
    expect(goldOf(skewEvents, "Held1")).toBe(dkPrice);
    expect(goldOf(skewEvents, "Held3")).toBe(500);

    // Buy-vor-Unlist Race: Käufer behält Item, Verkäufer erhält Gold, Unlist verpufft
    const buyBeforeUnlist = [held1Drop, held3Gold, listedAt5, marketBoughtEvent({ personId: "Held3", deviceId: DEV_HELD3, nowMs: NOW + 51_000, listingId, sellerId: "Held1", item: donnerkeil, price: dkPrice }), unlistAfter];
    expect(inventory(buyBeforeUnlist, "Held1")).toEqual([]);
    expect(inventory(buyBeforeUnlist, "Held3")).toHaveLength(1);
    expect(goldOf(buyBeforeUnlist, "Held1")).toBe(dkPrice);

    // [B-02] Fall-B-God-Mode-Items werden verworfen, plausible Fall-B-Items akzeptiert
    const hackedUnique: LootItem = {
      itemId: newUlid(NOW + 2),
      slot: "waffe",
      ilvl: 1,
      quality: 5,
      uniqueId: "donnerkeil",
      bonus: { dmg: 100, life: 100, critChance: 100, critDmg: 100, armor: 100, cdr: 100 },
    };
    const hackedRegular: LootItem = {
      itemId: newUlid(NOW + 3),
      slot: "waffe",
      ilvl: 1,
      quality: 2,
      bonus: { dmg: 100, critChance: 100 },
    };
    const plausibleRegular = makeLoot(NOW + 4, 2, { ilvl: 1, slot: "waffe", bonus: { dmg: 4, critChance: 3 } });
    expect(isPlausibleMarketItem(hackedUnique)).toBe(false);
    expect(isPlausibleMarketItem(hackedRegular)).toBe(false);
    expect(isPlausibleMarketItem(plausibleRegular)).toBe(true);
    expect(isPlausibleMarketItem(donnerkeil)).toBe(true);
    expect(
      isPlausibleMarketItem(
        makeLoot(NOW + 5, 5, { slot: "ring", ilvl: 12, uniqueId: "seelenfinder", bonus: {} }),
      ),
    ).toBe(true);

    const fallBReject = [
      held3Gold,
      marketBoughtEvent({
        personId: "Held3",
        deviceId: DEV_HELD3,
        nowMs: NOW + 50,
        listingId: newUlid(NOW + 301),
        sellerId: "Held1",
        item: hackedUnique,
        price: marketPrice(hackedUnique)!,
      }),
      marketBoughtEvent({
        personId: "Held3",
        deviceId: DEV_HELD3,
        nowMs: NOW + 51,
        listingId: newUlid(NOW + 302),
        sellerId: "Held1",
        item: hackedRegular,
        price: marketPrice(hackedRegular)!,
      }),
    ];
    expect(inventory(fallBReject, "Held3")).toEqual([]);
    expect(goldOf(fallBReject, "Held3")).toBe(dkPrice + 500);

    // ilvl 100 auf Markt wird im Strict Parser abgelehnt
    const highIlvlEv = marketListedEvent({
      personId: "Held1",
      deviceId: DEV_HELD1,
      nowMs: NOW + 60,
      item: { ...plausibleRegular, ilvl: 100 },
      price: 500,
    });
    expect(parseStrictEventJson(canonicalEventJson(highIlvlEv))).toBeNull();

    // [M-02] Legacy-rulesVersion: 1 Item ohne bonus ist nicht markt-handelbar
    const legacyBlue: LootItem = { itemId: newUlid(NOW + 70), slot: "waffe", ilvl: 10, quality: 2 };
    expect(isMarketEligible(legacyBlue)).toBe(false);
    expect(marketPrice(legacyBlue)).toBeNull();
  });

  it("wahrt Winterwacht-Kills (H-01), runningGold-vs-goldOf-Parität (H-02) & Einzel-Reset-Schutz (H-03)", () => {
    // [H-01] Winterwacht-Läufe zählen für Seelenfinder auch mit aktiven Markt-Events
    const seelenfinder = makeLoot(NOW + 1, 5, { slot: "ring", ilvl: 12, uniqueId: "seelenfinder", bonus: {} });
    const ringBonusItem = makeLoot(NOW + 2, 2, { ilvl: 10, bonus: { dmg: 4, hit: 2 } });
    const held2Sword = makeLoot(NOW + 3, 2, { ilvl: 10, bonus: { dmg: 5, critChance: 3 } });
    const winterRuns = Array.from({ length: 20 }, (_, i) => {
      const day = `2026-12-${String(1 + Math.floor(i / 2)).padStart(2, "0")}`;
      const ts = Date.parse(`${day}T10:00:00Z`) + (i % 2) * 1000;
      return {
        ...missionEvent({
          personId: "Held1",
          deviceId: DEV_HELD1,
          nowMs: ts,
          stage: 1,
          won: true,
          durationS: 10,
          goldDelta: 20,
          keyUsed: false,
          missionId: WINTER_MISSION_ID,
          loot: [],
        }),
        localDate: day,
      };
    });
    const ringDropEv = missionEvent({
      personId: "Held1",
      deviceId: DEV_HELD1,
      nowMs: Date.parse("2026-12-12T10:00:00Z"),
      stage: 1,
      won: true,
      durationS: 1,
      goldDelta: 0,
      keyUsed: false,
      missionId: "ring-drop",
      loot: [ringBonusItem],
    });
    const baseWinter = [
      dropWithGold("Held1", DEV_HELD1, Date.parse("2026-11-30T10:00:00Z"), 0, [seelenfinder]),
      itemEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: Date.parse("2026-11-30T10:01:00Z"), itemId: seelenfinder.itemId, slot: "ring1" }),
      ...winterRuns,
      ringDropEv,
      dropWithGold("Held2", DEV_HELD3, Date.parse("2026-11-30T10:02:00Z"), 0, [held2Sword]),
      marketListedEvent({
        personId: "Held2",
        deviceId: DEV_HELD3,
        nowMs: Date.parse("2026-12-13T10:00:00Z"),
        item: held2Sword,
        price: marketPrice(held2Sword)!,
      }),
    ];
    expect(inventory(baseWinter, "Held1").some((i) => i.itemId === ringBonusItem.itemId)).toBe(true);

    // [H-02] SkillUnlocked mit gedriftetem localDate vs createdAt (envelopeAccepted=false): runningGold == goldOf
    const driftedSkill = {
      ...skillUnlockEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 15, skillId: "wirbel", goldSpent: 200 }),
      localDate: "2026-12-01", // weit weg von createdAt
    };
    const itemToBuy = makeLoot(NOW + 4, 2, { ilvl: 10, bonus: { dmg: 5, critChance: 3 } });
    const itemPrice = marketPrice(itemToBuy)!;
    const lId = newUlid(NOW + 500);
    const parityEvents: GameEvent[] = [
      dropWithGold("Held1", DEV_HELD1, NOW + 10, 200),
      driftedSkill,
      idleEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 20, fromMs: NOW, goldDelta: 10, loot: [] }),
      goalClaimedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 21, goalId: "daily-pushup", periodKey: "2026-12-10", goldDelta: 15, keyDelta: 0 }),
      bossAttackedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 22, bossId: "borkengolem", weekKey: "2026-W50", damage: 100, durationS: 10, goldDelta: 20 }),
      dropWithGold("Held2", DEV_HELD3, NOW + 11, 0, [itemToBuy]),
      marketListedEvent({ personId: "Held2", deviceId: DEV_HELD3, nowMs: NOW + 25, listingId: lId, item: itemToBuy, price: itemPrice }),
      marketBoughtEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 30, listingId: lId, sellerId: "Held2", item: itemToBuy, price: itemPrice }),
    ];
    // Gold-Quellen 245 minus Skill 200 = 45 < itemPrice -> weder goldOf noch runningGold darf Kauf zulassen
    expect(goldOf(parityEvents, "Held1")).toBe(45);
    expect(inventory(parityEvents, "Held1")).toEqual([]);
    expect(goldOf(parityEvents, "Held2")).toBe(0);

    // [H-03] Einzel-Reset des Käufers schützt Verkäufer (Held1) und Kaskade zu Drittem (Held2) per MarketSettled
    const held2Relic = makeLoot(NOW + 5, 3, { ilvl: 10, bonus: { dmg: 7, critChance: 4, hit: 4 } });
    const held2Price = marketPrice(held2Relic)!;
    const held1Sword = makeLoot(NOW + 6, 3, { ilvl: 10, bonus: { dmg: 7, critChance: 4, hit: 4 } });
    const held1Price = marketPrice(held1Sword)!;
    const lHeld1 = newUlid(NOW + 601);
    const lHeld2 = newUlid(NOW + 602);
    const preReset: GameEvent[] = [
      dropWithGold("Held1", DEV_HELD1, NOW + 10, 0, [held1Sword]),
      dropWithGold("Held2", DEV_HELD4, NOW + 11, 0, [held2Relic]),
      dropWithGold("Held3", DEV_HELD3, NOW + 12, 500),
      marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 20, listingId: lHeld1, item: held1Sword, price: held1Price }),
      marketListedEvent({ personId: "Held2", deviceId: DEV_HELD4, nowMs: NOW + 21, listingId: lHeld2, item: held2Relic, price: held2Price }),
      marketBoughtEvent({ personId: "Held3", deviceId: DEV_HELD3, nowMs: NOW + 30, listingId: lHeld1, sellerId: "Held1", item: held1Sword, price: held1Price }),
      marketBoughtEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 40, listingId: lHeld2, sellerId: "Held2", item: held2Relic, price: held2Price }),
    ];
    const settlements = settlementEventsForBuyerReset(preReset, "Held3", DEV_HELD1);
    expect(settlements).toHaveLength(1);
    expect(settlements[0]?.payload.type).toBe("MarketSettled");

    // Nach Held3s Reset: ohne Held3 im Log behalten Held1 sein Geld/Held2-Item und Held2 ihr Gold; kein Zombie-Listing!
    const withoutHeld3 = [...preReset.filter((ev) => ev.personId !== "Held3"), ...settlements];
    expect(activeMarketListings(withoutHeld3)).toEqual([]);
    expect(inventory(withoutHeld3, "Held1").map((i) => i.itemId)).toEqual([held2Relic.itemId]);
    expect(goldOf(withoutHeld3, "Held1")).toBe(held1Price - held2Price);
    expect(goldOf(withoutHeld3, "Held2")).toBe(held2Price);

    // Kommutativität & Idempotenz: [listed, bought, settled] === [listed, settled, bought] ohne Doppel-Gutschrift
    const settledBeforeBuy = marketSettledEvent({
      personId: "Held1",
      deviceId: DEV_HELD1,
      nowMs: NOW + 25,
      listingId: lHeld1,
      buyerId: "Held3",
      price: held1Price,
    });
    const orderSettledFirst = [...preReset, settledBeforeBuy];
    expect(goldOf(orderSettledFirst, "Held1")).toBe(held1Price - held2Price);
    expect(goldOf(orderSettledFirst, "Held3")).toBe(500 - held1Price);
    expect(inventory(orderSettledFirst, "Held3").map((i) => i.itemId)).toEqual([held1Sword.itemId]);
  });

  it("unterstützt Unique-NPC-Verkauf, Re-Drop nach Verkauf, Nordstern/Seelenfinder-Sync, Planer & Seen-Hygiene", async () => {
    // 1. Unique-NPC-Verkauf tier 5 & Re-Drop-Fähigkeit + Markt-Park-Schutz (M-08)
    const donnerkeil = makeLoot(NOW + 1, 5, {
      slot: "waffe",
      ilvl: 15,
      uniqueId: "donnerkeil",
      bonus: { dmg: 10, critChance: 6, hit: 6 },
    });
    const dkSold = itemSoldEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 20, itemId: donnerkeil.itemId, tier: 5, stage: 1 });
    const afterNpcSell = [dropWithGold("Held1", DEV_HELD1, NOW + 10, 0, [donnerkeil]), dkSold];
    expect(inventory(afterNpcSell, "Held1")).toEqual([]);
    expect(goldOf(afterNpcSell, "Held1")).toBe(itemNpcSaleGold(donnerkeil));

    // Während Unique auf dem Markt geparkt ist, darf bossTrophy dasselbe Unique nicht erneut würfeln
    const parkedEvents = [
      dropWithGold("Held1", DEV_HELD1, NOW + 10, 0, [donnerkeil]),
      marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 20, item: donnerkeil, price: marketPrice(donnerkeil)! }),
    ];
    let parkedDupFound = false;
    let redropSeedFound = false;
    for (let seed = 1; seed <= 5000; seed += 1) {
      if (bossTrophy({ events: parkedEvents, personId: "Held1", stage: 15, won: true, keyed: true, seed })?.uniqueId === "donnerkeil") {
        parkedDupFound = true;
      }
      if (bossTrophy({ events: afterNpcSell, personId: "Held1", stage: 15, won: true, keyed: true, seed })?.uniqueId === "donnerkeil") {
        redropSeedFound = true;
      }
    }
    expect(parkedDupFound).toBe(false);
    expect(redropSeedFound).toBe(true);

    // 2. ownsNordsternCap über aktiven Besitz + Markt (M-06)
    const nord = { ...NORDSTERN_ITEM, itemId: newUlid(NOW + 30) };
    const nordListingId = newUlid(NOW + 31);
    const evNordDrop = [dropWithGold("Held1", DEV_HELD1, NOW + 10, 500, [nord])];
    expect(ownsNordsternCap(evNordDrop, "Held1")).toBe(true);
    expect(ownsNordsternCap(evNordDrop, "Held3")).toBe(false);
    const evNordTraded = [
      ...evNordDrop,
      dropWithGold("Held3", DEV_HELD3, NOW + 15, marketPrice(nord)! + 100),
      marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 20, listingId: nordListingId, item: nord, price: marketPrice(nord)! }),
      marketBoughtEvent({ personId: "Held3", deviceId: DEV_HELD3, nowMs: NOW + 30, listingId: nordListingId, sellerId: "Held1", item: nord, price: marketPrice(nord)! }),
    ];
    expect(ownsNordsternCap(evNordTraded, "Held1")).toBe(false);
    expect(ownsNordsternCap(evNordTraded, "Held3")).toBe(true);

    // 3. Seelenfinder-Ladungen bei Verkauf & neuem itemId (M-06)
    const sf1 = makeLoot(NOW + 40, 5, { slot: "ring", ilvl: 12, uniqueId: "seelenfinder", bonus: {} });
    const sf2 = makeLoot(NOW + 41, 5, { slot: "ring", ilvl: 12, uniqueId: "seelenfinder", bonus: {} });
    const lSf = newUlid(NOW + 42);
    const sfEvents = [
      dropWithGold("Held1", DEV_HELD1, NOW + 10, 500, [sf1]),
      itemEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 11, itemId: sf1.itemId, slot: "ring1" }),
      dropWithGold("Held1", DEV_HELD1, NOW + 12, 10),
      {
        id: newUlid(NOW + 13),
        personId: "Held1",
        deviceId: DEV_HELD1,
        createdAt: new Date(NOW + 13).toISOString(),
        localDate: "2026-12-10",
        schemaVersion: 1,
        payload: { type: "ItemUnequipped" as const, slot: "ring1" as const },
      },
      itemSoldEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 14, itemId: sf1.itemId, tier: 5, stage: 1 }),
      marketBoughtEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 20, listingId: lSf, sellerId: "Held2", item: sf2, price: marketPrice(sf2)! }),
    ];
    expect(ringChargesFromEvents(sfEvents, "Held1")).toBe(0);
    // Meta für altes sf1.itemId darf auf neues sf2.itemId nicht durchschlagen
    const staleMeta = formatRingChargesMeta(88, null, sf1.itemId);
    expect(effectiveRingCharges(sfEvents, "Held1", staleMeta)).toBe(0);

    // 4. Reine Planer (planMarketList / planMarketUnlist / planMarketBuy) & UI-Helfer
    const emptyWorn = { waffe: null, nebenhand: null, umhang: null, ruestung: null, beine: null, schuhe: null, handschuhe: null, ring1: null, ring2: null, amulett: null };
    const blueRing = makeLoot(NOW + 50, 2, { slot: "ring", ilvl: 10, bonus: { dmg: 4, critChance: 3 } });
    expect(marketItemTitle(blueRing, emptyWorn)).toBe("Ring");
    expect(planMarketList({ bag: [blueRing], worn: emptyWorn, activeListings: [], personId: "Held1", itemId: blueRing.itemId })?.price).toBe(marketPrice(blueRing));
    const activeL = [{ listingId: lSf, sellerId: "Held1", item: blueRing, price: marketPrice(blueRing)!, listedAt: "2026-12-10T10:00:00Z" }];
    expect(planMarketUnlist({ activeListings: activeL, personId: "Held3", listingId: lSf })).toBeNull();
    expect(planMarketUnlist({ activeListings: activeL, personId: "Held1", listingId: lSf })?.listingId).toBe(lSf);
    expect(planMarketBuy({ activeListings: activeL, personId: "Held3", gold: 9999, listingId: lSf })?.price).toBe(marketPrice(blueRing));

    // compareStats bei Verdrängung eines zweiten gleichen Uniques auf ring2
    const wornWithSf1 = { ...emptyWorn, ring1: { ...sf1, bonus: { magicFind: 10 } } };
    const sfCompare = compareStats({ ...sf2, bonus: { magicFind: 15 } }, wornWithSf1, 12, "ring2");
    expect(sfCompare.find((c) => c.key === "magicFind")?.delta).toBe(5);

    // 5. market-seen Watermark + Listing-Pruning + clearSeenLocalStorage
    const prevStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const mem = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        get length() {
          return mem.size;
        },
        key(index: number) {
          return [...mem.keys()][index] ?? null;
        },
        getItem(k: string) {
          return mem.get(k) ?? null;
        },
        setItem(k: string, v: string) {
          mem.set(k, v);
        },
        removeItem(k: string) {
          mem.delete(k);
        },
      },
    });
    const store = openFamilyStore({ name: `market-seen-store-${newUlid()}`, lock: async (_n, fn) => fn() });
    try {
      const s1 = { listingId: lSf, sellerId: "Held1", buyerId: "Held3", item: blueRing, price: 60, boughtAt: "2026-12-10T10:00:00Z" };
      const s2 = { listingId: nordListingId, sellerId: "Held1", buyerId: "Held2", item: blueRing, price: 60, boughtAt: "2026-12-10T10:05:00Z" };
      const wm = advanceSeenMarketSales(readSeenMarketSales("Held1"), [s1]);
      writeSeenMarketSales("Held1", wm);
      expect(isMarketSaleSeen(s1, readSeenMarketSales("Held1"))).toBe(true);
      expect(isMarketSaleSeen(s2, readSeenMarketSales("Held1"))).toBe(false);

      writeSeenMarketListings("Held1", new Set(["stale-id", lSf]), new Set([lSf]));
      expect([...readSeenMarketListings("Held1")]).toEqual([lSf]);

      await store.forgetEvents("Held1");
      expect(localStorage.getItem(marketSalesSeenKey("Held1"))).toBeNull();
      expect(localStorage.getItem(marketListingsSeenKey("Held1"))).toBeNull();
    } finally {
      store.close();
      if (prevStorage) {
        Object.defineProperty(globalThis, "localStorage", prevStorage);
      }
    }
  });

  it("sortiert im Marktplatz fremde Upgrades zuerst und eigene Angebote zuletzt", () => {
    const emptyWorn = { waffe: null, nebenhand: null, umhang: null, ruestung: null, beine: null, schuhe: null, handschuhe: null, ring1: null, ring2: null, amulett: null };
    const own = { listingId: newUlid(NOW + 1), sellerId: "Held1", item: makeLoot(NOW + 1, 4, { ilvl: 20 }), price: 200, listedAt: "2026-12-10T10:00:00Z" };
    const foreign = { listingId: newUlid(NOW + 2), sellerId: "Held2", item: makeLoot(NOW + 2, 2, { ilvl: 10 }), price: 60, listedAt: "2026-12-10T10:00:00Z" };
    const sorted = sortMarketListings([own, foreign], "Held1", emptyWorn, 10);
    expect(sorted.map((entry) => entry.listingId)).toEqual([foreign.listingId, own.listingId]);
  });

  it("hält EVENT_TYPES-Parität (Web ↔ Relay ↔ Kotlin) und FakeRelay-/Relay-Vertrag ein", () => {
    expect([...WEB_EVENT_TYPES].sort()).toEqual([...RELAY_EVENT_TYPES].sort());
    const ktPath = findKotlinProtocolPath(resolve(__dirname, "../.."));
    const ktText = ktPath && existsSync(ktPath) ? readFileSync(ktPath, "utf8") : null;
    for (const type of ["MarketListed", "MarketUnlisted", "MarketBought", "MarketSettled"]) {
      expect(WEB_EVENT_TYPES.has(type)).toBe(true);
      if (ktText !== null) expect(ktText.includes(`"${type}"`)).toBe(true);
    }

    const relay = new FakeRelay("admin-fixture", sha256Hex("family-fixture"));
    relay.handle("POST", "/v1/join", "family-fixture", JSON.stringify({ deviceId: DEV_HELD1, personId: "Held1" }));
    relay.handle("POST", "/v1/join", "family-fixture", JSON.stringify({ deviceId: DEV_HELD3, personId: "Held3" }));

    const item = makeLoot(NOW + 1, 2, { ilvl: 10 });
    const listedEv = JSON.parse(
      canonicalEventJson(marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 10, item, price: marketPrice(item)! })),
    ) as Record<string, unknown>;
    const unlistEv = JSON.parse(
      canonicalEventJson(marketUnlistedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 11, listingId: (listedEv.payload as { listingId: string }).listingId })),
    ) as Record<string, unknown>;
    const buyEv = JSON.parse(
      canonicalEventJson(
        marketBoughtEvent({
          personId: "Held3",
          deviceId: DEV_HELD3,
          nowMs: NOW + 12,
          listingId: (listedEv.payload as { listingId: string }).listingId,
          sellerId: "Held1",
          item,
          price: marketPrice(item)!,
        }),
      ),
    ) as Record<string, unknown>;

    const post = (ev: Record<string, unknown>) =>
      relay.handle("POST", "/v1/events", "family-fixture", JSON.stringify({ events: [ev] }), { "CaliFit-App": "1.4.1" }).status;

    const greyItem = makeLoot(NOW + 2, 0, { ilvl: 10 });
    const greenItem = makeLoot(NOW + 3, 1, { ilvl: 10 });
    const listedGrey = JSON.parse(
      canonicalEventJson(marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 13, item: greyItem, price: marketPrice(greyItem)! })),
    ) as Record<string, unknown>;
    const listedGreen = JSON.parse(
      canonicalEventJson(marketListedEvent({ personId: "Held1", deviceId: DEV_HELD1, nowMs: NOW + 14, item: greenItem, price: marketPrice(greenItem)! })),
    ) as Record<string, unknown>;
    const boughtGreen = JSON.parse(
      canonicalEventJson(
        marketBoughtEvent({
          personId: "Held3",
          deviceId: DEV_HELD3,
          nowMs: NOW + 15,
          listingId: (listedGreen.payload as { listingId: string }).listingId,
          sellerId: "Held1",
          item: greenItem,
          price: marketPrice(greenItem)!,
        }),
      ),
    ) as Record<string, unknown>;

    expect(post(listedEv)).toBe(200);
    expect(post(listedGrey)).toBe(200);
    expect(post(listedGreen)).toBe(200);
    expect(post(boughtGreen)).toBe(200);
    expect(post(unlistEv)).toBe(200);
    expect(post(buyEv)).toBe(200);
    expect(parseStrictEventJson(JSON.stringify(buyEv))?.payload.type).toBe("MarketBought");
    expect(parseStrictEventJson(JSON.stringify(listedGrey))?.payload.type).toBe("MarketListed");
    expect(parseStrictEventJson(JSON.stringify(boughtGreen))?.payload.type).toBe("MarketBought");

    // Ungültige Payloads werden abgelehnt
    expect(post({ ...buyEv, id: newUlid(NOW + 99), personId: "Held1", deviceId: DEV_HELD1 })).toBe(400);
    expect(post({ ...listedEv, id: newUlid(NOW + 100), payload: { ...(listedEv.payload as object), item: { ...item, quality: 6 } } })).toBe(400);
    expect(post({ ...listedEv, id: newUlid(NOW + 101), payload: { ...(listedEv.payload as object), item: makeLoot(NOW + 1, 0, { bonus: {} }) } })).toBe(400);
  });
});
