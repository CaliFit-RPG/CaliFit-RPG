import type { PersonId } from "../engine";
import type { LootItem, LootSlot } from "../engine/types";
import { stageForMonster, tierForLevel } from "./areas";
import { BONUS_KEYS, skillIdFromBonusKey, type BonusName } from "./bonus-keys";
import { SLOT_SIDE_POOL, tierSpan } from "./drops";
import { goldWin } from "./hero";
import { uniqueById } from "./uniques";

/** Maximale Anzahl gleichzeitiger Angebote pro Familienmitglied im Markt. */
export const MAX_LISTINGS_PER_PERSON = 10;

export type MarketListing = {
  readonly listingId: string;
  readonly sellerId: PersonId;
  readonly item: LootItem;
  readonly price: number;
  readonly listedAt: string;
};

export type MarketSale = {
  readonly listingId: string;
  readonly sellerId: PersonId;
  readonly buyerId: PersonId;
  readonly item: LootItem;
  readonly price: number;
  readonly boughtAt: string;
};

/** Verkaufsstufe 1..5 für das `ItemSold`-Ereignis (Uniques nutzen Stufe 5). */
export function sellTier(item: { quality: number; uniqueId?: string }): 1 | 2 | 3 | 4 | 5 | null {
  if (item.uniqueId !== undefined) {
    return 5;
  }
  if (item.quality === 0) {
    return 1;
  }
  if (item.quality === 1) {
    return 2;
  }
  if (item.quality === 2) {
    return 3;
  }
  if (item.quality === 3) {
    return 4;
  }
  if (item.quality === 4 || item.quality === 5) {
    return 5;
  }
  return null;
}

const SALE_RATE: Record<1 | 2 | 3 | 4 | 5, number> = {
  1: 0.08,
  2: 0.18,
  3: 0.35,
  4: 0.65,
  5: 1.0,
};

function clampIlvl(ilvl: number): number {
  return Number.isFinite(ilvl) ? Math.max(1, Math.min(99, Math.round(ilvl))) : 1;
}

/** Gold eines regulären Verkaufs: 8 / 18 / 35 / 65 / 100 % des Etappen-Sieggolds (Weiß / Grün / Blau / Gelb / Lila+). */
export function saleGold(stage: number, tier: 1 | 2 | 3 | 4 | 5): number {
  return Math.max(tier, Math.round(goldWin(stage) * SALE_RATE[tier]));
}

/** Regulärer NPC-Verkaufspreis gekoppelt an das eigene Item-Level (keine Hort-Arbitrage über spätere Etappen). */
export function itemSaleGold(ilvl: number, tier: 1 | 2 | 3 | 4 | 5): number {
  return saleGold(stageForMonster(clampIlvl(ilvl)), tier);
}

/** NPC-Verkaufspreis für jeden Gegenstand inkl. Uniques (`1,5×` Sieggold auf Item-Stufe, streng unter Marktpreis). */
export function itemNpcSaleGold(item: Pick<LootItem, "ilvl" | "quality" | "uniqueId">): number | null {
  if (item.uniqueId !== undefined) {
    return Math.max(10, Math.round(goldWin(stageForMonster(clampIlvl(item.ilvl))) * 1.5));
  }
  const tier = sellTier(item);
  return tier === null ? null : itemSaleGold(item.ilvl, tier);
}

/** Im Familienmarkt zugelassen: alle Uniques sowie reguläre Gegenstände aller Seltenheiten (Grau bis Legendär, quality 0..5) mit mindestens einem Bonus. */
export function isMarketEligible(item: Pick<LootItem, "quality" | "uniqueId" | "bonus">): boolean {
  if (item.uniqueId !== undefined) {
    return true;
  }
  return item.quality >= 0 && item.quality <= 5 && Object.keys(item.bonus ?? {}).length > 0;
}

/** Fester 1:1-Marktpreis (Grau 0,2×, Grün 0,45×, Blau 0,8×, Gelb 1,5×, Lila 2,5×, Legendär 3,5×, Unique 5,0× Sieggold auf `ilvl`). */
export function marketPrice(item: Pick<LootItem, "ilvl" | "quality" | "uniqueId" | "bonus">): number | null {
  if (!isMarketEligible(item)) {
    return null;
  }
  const base = goldWin(stageForMonster(clampIlvl(item.ilvl)));
  const mult =
    item.uniqueId !== undefined
      ? 5.0
      : item.quality === 5
        ? 3.5
        : item.quality === 4
          ? 2.5
          : item.quality === 3
            ? 1.5
            : item.quality === 2
              ? 0.8
              : item.quality === 1
                ? 0.45
                : 0.2;
  return Math.max(10, Math.round(base * mult));
}

function slotDouble(slot: LootSlot, value: number): number {
  return slot === "zweihand" ? Math.min(100, Math.round(value * 2.05)) : value;
}

function isMainStatForSlot(slot: LootSlot, key: string): boolean {
  if (slot === "schild") {
    return key === "block";
  }
  if (slot === "waffe" || slot === "zweihand" || slot === "handschuhe" || slot === "ring") {
    return key === "dmg";
  }
  if (slot === "ruestung" || slot === "beine" || slot === "schuhe") {
    return key === "life";
  }
  return key === "dmg" || key === "life";
}

/**
 * Prüft im Fall-B-Fallback (`MarketBought` nach Verkäufer-Reset ohne vorhandenes `MarketListed`),
 * ob der mitgeführte Item-Snapshot dem Katalog bzw. den regulären Roll- & Upgrade-Grenzen entspricht.
 */
export function isPlausibleMarketItem(item: LootItem): boolean {
  if (!Number.isInteger(item.ilvl) || item.ilvl < 1 || item.ilvl > 99 || !isMarketEligible(item)) {
    return false;
  }
  const bonus = item.bonus ?? {};
  const keys = Object.keys(bonus);

  if (item.uniqueId !== undefined) {
    const def = uniqueById(item.uniqueId);
    if (def === undefined) {
      return false;
    }
    const validSlot = item.slot === def.slot || (item.uniqueId === "wellenschild" && item.slot === "schild");
    if (!validSlot || (item.quality !== 4 && item.quality !== 5)) {
      return false;
    }
    const defKeys = Object.keys(def.bonus);
    if (keys.length !== defKeys.length) {
      return false;
    }
    for (const defKey of defKeys) {
      if (!Object.prototype.hasOwnProperty.call(bonus, defKey) || bonus[defKey] !== def.bonus[defKey]) {
        return false;
      }
    }
    return true;
  }

  if (item.quality < 0 || item.quality > 5) {
    return false;
  }
  if (item.quality === 0 && (keys.length < 1 || keys.length > 2)) {
    return false;
  }
  if (item.quality === 1 && (keys.length < 1 || keys.length > 3)) {
    return false;
  }
  if (item.quality === 2 && (keys.length < 2 || keys.length > 4)) {
    return false;
  }
  if (item.quality === 3 && (keys.length < 2 || keys.length > 6)) {
    return false;
  }
  if ((item.quality === 4 || item.quality === 5) && (keys.length < 1 || keys.length > 6)) {
    return false;
  }

  const tier = tierForLevel(item.ilvl);
  const sidePool = new Set<string>(SLOT_SIDE_POOL[item.slot]);
  const maxSkillRoll = tier >= 11 ? 3 : tier >= 4 ? 2 : 1;
  const rarityStep = (tier <= 3 ? 1 : tier <= 9 ? 2 : 3) * (item.slot === "zweihand" ? 2 : 1);
  const raritySlack = Math.min(4, item.quality) * rarityStep;
  let skillAffixes = 0;

  for (const key of keys) {
    const val = bonus[key];
    if (typeof val !== "number" || !Number.isInteger(val) || val < 1 || val > 100) {
      return false;
    }
    if (skillIdFromBonusKey(key) !== null) {
      skillAffixes += 1;
      if (skillAffixes > 1 || val > maxSkillRoll) {
        return false;
      }
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(BONUS_KEYS, key)) {
      return false;
    }
    const isMain = isMainStatForSlot(item.slot, key);
    if (!isMain && !sidePool.has(key)) {
      return false;
    }
    const rawCap = BONUS_KEYS[key as BonusName].cap;
    const upperCap = rawCap !== null && rawCap !== undefined ? Math.min(100, rawCap) : 100;
    const mainMax = slotDouble(item.slot, tierSpan(tier, key, isMain)[1]);
    const extraMax =
      key === "block"
        ? isMain && item.slot === "schild" && item.quality >= 2
          ? item.quality - 1
          : 0
        : slotDouble(item.slot, tierSpan(tier, key, false)[1]);
    const allowedMax = Math.min(upperCap, mainMax + extraMax + (isMain ? raritySlack : 0));
    if (val > allowedMax) {
      return false;
    }
  }
  return true;
}

export type MarketListPlan = {
  readonly item: LootItem;
  readonly price: number;
};

/** Prüft rein funktional, ob ein Gegenstand aus dem Rucksack in den Familienmarkt gestellt werden darf. */
export function planMarketList(input: {
  readonly bag: readonly LootItem[];
  readonly worn: Readonly<Record<string, LootItem | null>>;
  readonly activeListings: readonly MarketListing[];
  readonly personId: PersonId;
  readonly itemId: string;
}): MarketListPlan | null {
  const actual = input.bag.find((entry) => entry.itemId === input.itemId);
  if (!actual) {
    return null;
  }
  const isWorn = Object.values(input.worn).some((entry) => entry?.itemId === actual.itemId);
  if (isWorn || !isMarketEligible(actual)) {
    return null;
  }
  let myCount = 0;
  for (const listing of input.activeListings) {
    if (listing.sellerId === input.personId) {
      myCount += 1;
    }
  }
  if (myCount >= MAX_LISTINGS_PER_PERSON) {
    return null;
  }
  const price = marketPrice(actual);
  return price === null ? null : { item: actual, price };
}

export type MarketUnlistPlan = {
  readonly listingId: string;
};

/** Prüft rein funktional, ob ein eigenes Marktangebot zurückgenommen werden darf. */
export function planMarketUnlist(input: {
  readonly activeListings: readonly MarketListing[];
  readonly personId: PersonId;
  readonly listingId: string;
}): MarketUnlistPlan | null {
  const active = input.activeListings.find((entry) => entry.listingId === input.listingId);
  if (!active || active.sellerId !== input.personId) {
    return null;
  }
  return { listingId: active.listingId };
}

export type MarketBuyPlan = {
  readonly listingId: string;
  readonly sellerId: PersonId;
  readonly item: LootItem;
  readonly price: number;
  readonly listedAtMs: number;
};

/** Prüft rein funktional, ob ein fremdes Marktangebot zum aktuellen Goldstand gekauft werden darf. */
export function planMarketBuy(input: {
  readonly activeListings: readonly MarketListing[];
  readonly personId: PersonId;
  readonly gold: number;
  readonly listingId: string;
}): MarketBuyPlan | null {
  const active = input.activeListings.find((entry) => entry.listingId === input.listingId);
  if (!active || active.sellerId === input.personId || input.gold < active.price) {
    return null;
  }
  const parsed = Date.parse(active.listedAt);
  return {
    listingId: active.listingId,
    sellerId: active.sellerId,
    item: active.item,
    price: active.price,
    listedAtMs: Number.isFinite(parsed) ? parsed : 0,
  };
}
