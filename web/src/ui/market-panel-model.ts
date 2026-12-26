import type { LookChoice } from "../engine";
import type { LootItem } from "../engine/types";
import type { CompanionAuraBonus } from "../game/companions";
import type { HeroStats } from "../game/hero";
import type { MarketListing } from "../game/market";
import { uniqueById } from "../game/uniques";
import { weaponArchetypeOf } from "../game/weapons";
import type { Worn } from "../game/worn";
import { compareArrow, compareSlot, slotLabel } from "./gear-screen-model";

export type MarketMember = {
  readonly id: string;
  readonly name: string;
  readonly look?: LookChoice | null;
};

export type MarketSellerCount = {
  readonly id: string;
  readonly name: string;
  readonly count: number;
  readonly look: LookChoice | null;
};

export function marketItemTitle(item: LootItem, worn: Worn): string {
  return (
    uniqueById(item.uniqueId)?.name ??
    weaponArchetypeOf(item)?.name ??
    (item.slot === "zweihand"
      ? "Zweihandwaffe"
      : item.slot === "schild"
        ? "Schild"
        : item.slot === "ring"
          ? "Ring"
          : slotLabel(compareSlot(item, worn)))
  );
}

export function buildSellerOrder(
  listings: readonly MarketListing[],
  members: readonly MarketMember[],
): MarketSellerCount[] {
  const counts = new Map<string, number>();
  for (const listing of listings) {
    counts.set(listing.sellerId, (counts.get(listing.sellerId) ?? 0) + 1);
  }
  const ordered: MarketSellerCount[] = [];
  for (const member of members) {
    const count = counts.get(member.id) ?? 0;
    if (count > 0) {
      ordered.push({ id: member.id, name: member.name, count, look: member.look ?? null });
      counts.delete(member.id);
    }
  }
  for (const [id, count] of counts) {
    ordered.push({ id, name: id, count, look: null });
  }
  return ordered;
}

export function sellerFilterAriaLabel(label: string, count: number): string {
  return `${label}: ${count} ${count === 1 ? "Angebot" : "Angebote"}`;
}

/** Sortiert Marktangebote: fremde Verbesserungen (↑) zuerst, danach nach Seltenheit & Stufe, eigene Angebote ganz am Ende. */
export function sortMarketListings(
  listings: readonly MarketListing[],
  viewerPersonId: string,
  worn: Worn,
  level: number,
  baseHero?: HeroStats,
  companionAura?: CompanionAuraBonus | null,
): MarketListing[] {
  const arrowRank = new Map<string, number>();
  for (const listing of listings) {
    if (listing.sellerId === viewerPersonId) {
      arrowRank.set(listing.listingId, -1);
      continue;
    }
    const arrow = compareArrow(listing.item, worn, level, undefined, baseHero, companionAura);
    arrowRank.set(listing.listingId, arrow === "up" ? 3 : arrow === null ? 2 : 1);
  }
  return [...listings].sort((a, b) => {
    const rankDiff = (arrowRank.get(b.listingId) ?? 0) - (arrowRank.get(a.listingId) ?? 0);
    if (rankDiff !== 0) {
      return rankDiff;
    }
    if (b.item.quality !== a.item.quality) {
      return b.item.quality - a.item.quality;
    }
    if (b.item.ilvl !== a.item.ilvl) {
      return b.item.ilvl - a.item.ilvl;
    }
    return b.listingId < a.listingId ? -1 : b.listingId > a.listingId ? 1 : 0;
  });
}
