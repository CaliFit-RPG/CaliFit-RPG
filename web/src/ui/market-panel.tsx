import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Portrait } from "../bilderbuch/figure";
import { rarityInk } from "../bilderbuch/gear/art";
import type { PersonId } from "../engine";
import type { BonusName } from "../game/bonus-keys";
import type { CompanionAuraBonus } from "../game/companions";
import type { HeroStats } from "../game/hero";
import type { MarketListing, MarketSale } from "../game/market";
import type { SkillId } from "../game/skills";
import type { Worn } from "../game/worn";
import { Coin } from "./coin-flight";
import { DetailCard } from "./detail-card";
import { formatCompact, formatMissingGold } from "./format";
import { ArrowBadge, ItemBody, Tile } from "./gear-screen";
import { compareArrow, equipTarget } from "./gear-screen-model";
import { buildSellerOrder, marketItemTitle, sellerFilterAriaLabel, sortMarketListings, type MarketMember } from "./market-panel-model";
import { isMarketSaleSeen, type MarketSalesWatermark } from "./market-seen";
import { sheetDoll } from "./sheet-model";

export type { MarketMember } from "./market-panel-model";

export function MarketPanel(props: {
  person: PersonId;
  sex: "m" | "w";
  level: number;
  day: string;
  gold: number;
  worn: Worn;
  rawBonus: Readonly<Record<BonusName, number>>;
  baseHero: HeroStats;
  currentDps: number;
  companionAura: CompanionAuraBonus | null;
  skillSlots: readonly (SkillId | null)[];
  effSkillLevels: Readonly<Partial<Record<SkillId, number>>>;
  ringCharges?: number;
  listings: readonly MarketListing[];
  sales: readonly MarketSale[];
  members: readonly MarketMember[];
  seenSales: MarketSalesWatermark;
  onDismissSales: (sales: readonly MarketSale[]) => void;
  onBuy?: (listing: MarketListing) => Promise<boolean> | void;
  onUnlist?: (listingId: string) => Promise<boolean> | void;
  onDetailOpenChange?: (open: boolean) => void;
  onError: (message: string) => void;
}) {
  const [sellerFilter, setSellerFilter] = useState<string>("all");
  const [openListingId, setOpenListingId] = useState<string | null>(null);
  const [confirmBuyId, setConfirmBuyId] = useState<string | null>(null);
  const [confirmUnlistId, setConfirmUnlistId] = useState<string | null>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const busyRef = useRef(false);
  const personRef = useRef(props.person);
  personRef.current = props.person;

  useEffect(() => {
    setSellerFilter("all");
    setOpenListingId(null);
    setConfirmBuyId(null);
    setConfirmUnlistId(null);
  }, [props.person]);

  const memberById = useMemo(() => {
    const map = new Map<string, MarketMember>();
    for (const member of props.members) {
      map.set(member.id, member);
    }
    return map;
  }, [props.members]);

  const sellerOrder = useMemo(
    () => buildSellerOrder(props.listings, props.members),
    [props.listings, props.members],
  );

  useEffect(() => {
    if (sellerFilter !== "all" && !sellerOrder.some((entry) => entry.id === sellerFilter)) {
      setSellerFilter("all");
    }
  }, [sellerFilter, sellerOrder]);

  const sortedListings = useMemo(
    () => sortMarketListings(props.listings, props.person, props.worn, props.level, props.baseHero, props.companionAura),
    [props.listings, props.person, props.worn, props.level, props.baseHero, props.companionAura],
  );

  const visibleListings = useMemo(
    () => (sellerFilter === "all" ? sortedListings : sortedListings.filter((entry) => entry.sellerId === sellerFilter)),
    [sortedListings, sellerFilter],
  );

  const arrowByListing = useMemo(() => {
    const map = new Map<string, "up" | "down" | null>();
    for (const listing of visibleListings) {
      map.set(
        listing.listingId,
        listing.sellerId === props.person
          ? null
          : compareArrow(listing.item, props.worn, props.level, undefined, props.baseHero, props.companionAura),
      );
    }
    return map;
  }, [visibleListings, props.person, props.worn, props.level, props.baseHero, props.companionAura]);

  const selectedListing = useMemo(
    () => (openListingId === null ? null : (props.listings.find((entry) => entry.listingId === openListingId) ?? null)),
    [openListingId, props.listings],
  );

  useEffect(() => {
    props.onDetailOpenChange?.(selectedListing !== null);
    return () => props.onDetailOpenChange?.(false);
  }, [selectedListing]);

  const unseenSales = useMemo(
    () => props.sales.filter((sale) => !isMarketSaleSeen(sale, props.seenSales)),
    [props.sales, props.seenSales],
  );

  const runBuy = (listing: MarketListing) => {
    if (!props.onBuy || listing.sellerId === props.person || props.gold < listing.price || busyRef.current) {
      return;
    }
    if (confirmBuyId !== listing.listingId) {
      setConfirmBuyId(listing.listingId);
      return;
    }
    busyRef.current = true;
    const opPerson = props.person;
    setConfirmBuyId(null);
    setOpenListingId(null);
    void Promise.resolve(props.onBuy(listing))
      .then((saved) => {
        if (saved === false && opPerson === personRef.current) {
          props.onError("Gegenstand konnte nicht gekauft werden.");
        }
      })
      .finally(() => {
        busyRef.current = false;
      });
  };

  const runUnlist = (listing: MarketListing) => {
    if (!props.onUnlist || listing.sellerId !== props.person || busyRef.current) {
      return;
    }
    if (confirmUnlistId !== listing.listingId) {
      setConfirmUnlistId(listing.listingId);
      return;
    }
    busyRef.current = true;
    const opPerson = props.person;
    setConfirmUnlistId(null);
    setOpenListingId(null);
    void Promise.resolve(props.onUnlist(listing.listingId))
      .then((saved) => {
        if (saved === false && opPerson === personRef.current) {
          props.onError("Angebot konnte nicht zurückgenommen werden.");
        }
      })
      .finally(() => {
        busyRef.current = false;
      });
  };

  const selectedIsMine = selectedListing !== null && selectedListing.sellerId === props.person;
  const selectedTarget =
    selectedListing === null || selectedIsMine
      ? null
      : equipTarget(selectedListing.item, props.worn, props.level, props.baseHero, props.companionAura);
  const selectedSellerName =
    selectedListing === null ? "" : (memberById.get(selectedListing.sellerId)?.name ?? selectedListing.sellerId);
  const selectedAffordable = selectedListing !== null && props.gold >= selectedListing.price;

  return (
    <div class="market-panel" data-testid="market-panel">
      {unseenSales.length > 0 ? (
        <div class="market-sale-banner" data-testid="market-sales-banner" role="status">
          <div class="market-sale-copy">
            <Coin />
            <span>
              {unseenSales.length === 1 && unseenSales[0] !== undefined
                ? `${memberById.get(unseenSales[0].buyerId)?.name ?? unseenSales[0].buyerId} hat ${marketItemTitle(unseenSales[0].item, props.worn)} gekauft (+${formatCompact(unseenSales[0].price)} Gold)`
                : `${unseenSales.length} Verkäufe (+${formatCompact(unseenSales.reduce((sum, s) => sum + s.price, 0))} Gold)`}
            </span>
          </div>
          <button
            type="button"
            class="market-sale-dismiss"
            data-testid="market-sales-dismiss"
            aria-label="Verkaufshinweis schließen"
            onClick={() => props.onDismissSales(unseenSales)}
          >
            ×
          </button>
        </div>
      ) : null}

      {sellerOrder.length > 0 ? (
        <div class="market-filters" role="group" aria-label="Anbieter filtern" data-testid="market-filters">
          <button
            type="button"
            class={sellerFilter === "all" ? "market-filter-chip on" : "market-filter-chip"}
            data-testid="market-filter-all"
            aria-pressed={sellerFilter === "all"}
            onClick={() => setSellerFilter("all")}
          >
            <span>Alle</span>
            <b>{props.listings.length}</b>
          </button>
          {sellerOrder.map((seller) => {
            const label = seller.id === props.person ? "Du" : seller.name;
            return (
              <button
                key={seller.id}
                type="button"
                class={sellerFilter === seller.id ? "market-filter-chip on" : "market-filter-chip"}
                data-testid={`market-filter-${seller.id}`}
                aria-pressed={sellerFilter === seller.id}
                aria-label={sellerFilterAriaLabel(label, seller.count)}
                onClick={() => setSellerFilter((cur) => (cur === seller.id ? "all" : seller.id))}
              >
                <span class="market-filter-portrait" aria-hidden="true">
                  <Portrait person={seller.id} look={sheetDoll(seller.id, seller.look)} level={1} frame="who" />
                </span>
                <span>{label}</span>
                <b>{seller.count}</b>
              </button>
            );
          })}
        </div>
      ) : null}

      {visibleListings.length === 0 ? (
        <p class="market-empty" data-testid="market-empty">
          Noch keine Angebote im Familienmarkt.
        </p>
      ) : (
        <div class="gear-bag-grid market-grid" data-testid="market-grid">
          {visibleListings.map((listing) => {
            const { item } = listing;
            const isMine = listing.sellerId === props.person;
            const isUnique = item.uniqueId !== undefined || item.quality === 5;
            const arrow = arrowByListing.get(listing.listingId) ?? null;
            const affordable = props.gold >= listing.price;
            const sellerMember = memberById.get(listing.sellerId);
            const sellerLabel = isMine ? "Dein Angebot" : `Von ${sellerMember?.name ?? listing.sellerId}`;
            const itemTitle = marketItemTitle(item, props.worn);
            return (
              <button
                key={listing.listingId}
                type="button"
                class={`gear-tile market-tile${isUnique ? " is-unique" : ""}${arrow === "up" ? " is-better" : ""}${isMine ? " is-mine" : ""}`}
                data-testid={`market-listing-${listing.listingId}`}
                aria-label={`${itemTitle}, Stufe ${item.ilvl}, ${sellerLabel}, ${listing.price} Gold`}
                style={{ "--selten": rarityInk(item.quality) }}
                onClick={(event) => {
                  anchorRef.current = event.currentTarget;
                  setConfirmBuyId(null);
                  setConfirmUnlistId(null);
                  setOpenListingId((cur) => (cur === listing.listingId ? null : listing.listingId));
                }}
              >
                <span class="market-tile-visual">
                  <Tile item={item} sex={props.sex} />
                  <span class={`market-tile-seller${isUnique ? " is-low" : ""}`} aria-hidden="true">
                    <Portrait person={listing.sellerId} look={sheetDoll(listing.sellerId, sellerMember?.look ?? null)} level={1} frame="who" />
                  </span>
                  {isMine ? (
                    <span class={`market-tile-mine${isUnique ? " is-low" : ""}`}>Deins</span>
                  ) : arrow === "up" ? (
                    <ArrowBadge dir="up" size="tile" />
                  ) : arrow === "down" ? (
                    <ArrowBadge dir="down" size="tile" />
                  ) : null}
                </span>
                <span class={`gear-chest-foot market-tile-price${!isMine && !affordable ? " is-poor" : ""}`}>
                  <Coin />
                  <b>{formatCompact(listing.price)}</b>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {selectedListing === null ? null : (
        <DetailCard
          anchor={anchorRef.current}
          label={marketItemTitle(selectedListing.item, props.worn)}
          className={selectedListing.item.uniqueId !== undefined || selectedListing.item.quality === 5 ? "is-unique" : undefined}
          onClose={() => {
            setOpenListingId(null);
            setConfirmBuyId(null);
            setConfirmUnlistId(null);
          }}
          footer={
            selectedIsMine ? (
              <>
                <span class="gear-chest-cost">
                  <Coin />
                  <b>{formatCompact(selectedListing.price)}</b>
                </span>
                {confirmUnlistId === selectedListing.listingId ? (
                  <>
                    <button
                      type="button"
                      class="detail-unequip market-confirm-back"
                      data-testid="market-unlist-no"
                      onClick={() => setConfirmUnlistId(null)}
                    >
                      Zurück
                    </button>
                    <button
                      type="button"
                      class="detail-check is-upgrade"
                      data-testid="market-unlist-yes"
                      aria-label="Rücknahme bestätigen"
                      onClick={() => runUnlist(selectedListing)}
                    >
                      ✓
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    class="detail-unequip market-unlist-btn"
                    data-testid="market-unlist-btn"
                    onClick={() => runUnlist(selectedListing)}
                  >
                    Zurücknehmen
                  </button>
                )}
              </>
            ) : (
              <>
                <span class={selectedAffordable ? "gear-chest-cost" : "gear-chest-cost is-poor"}>
                  <Coin />
                  <b>{formatCompact(selectedListing.price)}</b>
                </span>
                {confirmBuyId === selectedListing.listingId ? (
                  <>
                    <button
                      type="button"
                      class="detail-unequip market-confirm-back"
                      data-testid="market-buy-no"
                      onClick={() => setConfirmBuyId(null)}
                    >
                      Zurück
                    </button>
                    <button
                      type="button"
                      class="detail-check is-upgrade"
                      data-testid="market-buy-yes"
                      disabled={!selectedAffordable}
                      aria-label={`Für ${selectedListing.price} Gold kaufen bestätigen`}
                      onClick={() => runBuy(selectedListing)}
                    >
                      ✓
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    class={selectedAffordable ? "detail-market-buy" : "detail-market-buy is-poor"}
                    data-testid="market-buy-btn"
                    disabled={!selectedAffordable}
                    onClick={() => runBuy(selectedListing)}
                  >
                    {selectedAffordable ? "Kaufen" : formatMissingGold(selectedListing.price, props.gold) ?? "Zu teuer"}
                  </button>
                )}
              </>
            )
          }
        >
          <div class="market-detail-seller" data-testid="market-detail-seller">
            <span class="market-detail-avatar" aria-hidden="true">
              <Portrait
                person={selectedListing.sellerId}
                look={sheetDoll(selectedListing.sellerId, memberById.get(selectedListing.sellerId)?.look ?? null)}
                level={1}
                frame="who"
              />
            </span>
            <span>{selectedIsMine ? "Dein Angebot im Familienmarkt" : `Angebot von ${selectedSellerName}`}</span>
          </div>
          {!selectedIsMine ? (
            <p class={selectedAffordable ? "gear-chest-remaining market-buy-balance" : "gear-chest-remaining is-poor market-buy-balance"}>
              {selectedAffordable
                ? `Danach: ${formatCompact(props.gold - selectedListing.price)} Gold`
                : `Noch ${formatCompact(Math.max(0, selectedListing.price - props.gold))} Gold nötig`}
            </p>
          ) : null}
          <ItemBody
            item={selectedListing.item}
            worn={props.worn}
            level={props.level}
            day={props.day}
            sex={props.sex}
            preferredSlot={selectedTarget}
            ringCharges={props.ringCharges}
            rawBonus={props.rawBonus}
            baseHero={props.baseHero}
            currentDps={props.currentDps}
            companionAura={props.companionAura}
            skillSlots={props.skillSlots}
            effSkillLevels={props.effSkillLevels}
          />
        </DetailCard>
      )}
    </div>
  );
}
