import type { MarketListing, MarketSale } from "../game/market";

export type MarketSalesWatermark = {
  readonly lastSeenAt: string;
  readonly idsAtWatermark: readonly string[];
};

const EMPTY_WATERMARK: MarketSalesWatermark = { lastSeenAt: "", idsAtWatermark: [] };
const MAX_WATERMARK_IDS = 50;
const MAX_LISTING_IDS = 200;

export function marketSalesSeenKey(person: string): string {
  return `califit-market-sales-seen-${person}`;
}

export function marketListingsSeenKey(person: string): string {
  return `califit-market-listings-seen-${person}`;
}

function readSeenSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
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

export function readSeenMarketSales(person: string): MarketSalesWatermark {
  try {
    const raw = localStorage.getItem(marketSalesSeenKey(person));
    if (raw === null) {
      return EMPTY_WATERMARK;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return {
        lastSeenAt: "",
        idsAtWatermark: parsed.filter((id): id is string => typeof id === "string").slice(-MAX_WATERMARK_IDS),
      };
    }
    if (typeof parsed === "object" && parsed !== null) {
      const rec = parsed as Record<string, unknown>;
      const lastSeenAt = typeof rec.lastSeenAt === "string" ? rec.lastSeenAt : "";
      const idsAtWatermark = Array.isArray(rec.idsAtWatermark)
        ? rec.idsAtWatermark.filter((id): id is string => typeof id === "string").slice(-MAX_WATERMARK_IDS)
        : [];
      return { lastSeenAt, idsAtWatermark };
    }
    return EMPTY_WATERMARK;
  } catch {
    return EMPTY_WATERMARK;
  }
}

export function writeSeenMarketSales(person: string, state: MarketSalesWatermark): void {
  try {
    localStorage.setItem(
      marketSalesSeenKey(person),
      JSON.stringify({
        lastSeenAt: state.lastSeenAt,
        idsAtWatermark: state.idsAtWatermark.slice(-MAX_WATERMARK_IDS),
      }),
    );
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function isMarketSaleSeen(
  sale: Pick<MarketSale, "listingId" | "boughtAt">,
  state: MarketSalesWatermark,
): boolean {
  if (state.lastSeenAt.length === 0) {
    return state.idsAtWatermark.includes(sale.listingId);
  }
  const saleMs = Date.parse(sale.boughtAt);
  const markMs = Date.parse(state.lastSeenAt);
  if (Number.isFinite(saleMs) && Number.isFinite(markMs)) {
    if (saleMs < markMs) {
      return true;
    }
    if (saleMs > markMs) {
      return false;
    }
    return state.idsAtWatermark.includes(sale.listingId);
  }
  if (sale.boughtAt !== state.lastSeenAt) {
    return sale.boughtAt < state.lastSeenAt;
  }
  return state.idsAtWatermark.includes(sale.listingId);
}

export function advanceSeenMarketSales(
  state: MarketSalesWatermark,
  dismissed: readonly Pick<MarketSale, "listingId" | "boughtAt">[],
): MarketSalesWatermark {
  if (dismissed.length === 0) {
    return state;
  }
  let bestAt = state.lastSeenAt;
  let bestMs = state.lastSeenAt.length > 0 ? Date.parse(state.lastSeenAt) : Number.NEGATIVE_INFINITY;
  if (!Number.isFinite(bestMs)) {
    bestMs = Number.NEGATIVE_INFINITY;
  }
  for (const sale of dismissed) {
    const ms = Date.parse(sale.boughtAt);
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms;
      bestAt = sale.boughtAt;
    }
  }
  if (bestAt.length === 0) {
    const combined = new Set([...state.idsAtWatermark, ...dismissed.map((s) => s.listingId)]);
    return { lastSeenAt: "", idsAtWatermark: [...combined].slice(-MAX_WATERMARK_IDS) };
  }
  const sameWatermark = bestAt === state.lastSeenAt;
  const ids = new Set<string>(sameWatermark ? state.idsAtWatermark : []);
  for (const sale of dismissed) {
    const ms = Date.parse(sale.boughtAt);
    if ((Number.isFinite(ms) && ms === bestMs) || sale.boughtAt === bestAt) {
      ids.add(sale.listingId);
    }
  }
  return {
    lastSeenAt: bestAt,
    idsAtWatermark: [...ids].slice(-MAX_WATERMARK_IDS),
  };
}

export function readSeenMarketListings(person: string): Set<string> {
  return readSeenSet(marketListingsSeenKey(person));
}

export function writeSeenMarketListings(
  person: string,
  seen: ReadonlySet<string>,
  activeForeignIds?: ReadonlySet<string>,
): void {
  try {
    const pruned = activeForeignIds
      ? [...seen].filter((id) => activeForeignIds.has(id))
      : [...seen].slice(-MAX_LISTING_IDS);
    localStorage.setItem(marketListingsSeenKey(person), JSON.stringify(pruned));
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function hasMarketNotice(input: {
  readonly person: string;
  readonly listings: readonly MarketListing[];
  readonly sales: readonly MarketSale[];
  readonly seenListings: ReadonlySet<string>;
  readonly seenSales: MarketSalesWatermark;
}): boolean {
  for (const listing of input.listings) {
    if (listing.sellerId !== input.person && !input.seenListings.has(listing.listingId)) {
      return true;
    }
  }
  for (const sale of input.sales) {
    if (!isMarketSaleSeen(sale, input.seenSales)) {
      return true;
    }
  }
  return false;
}
