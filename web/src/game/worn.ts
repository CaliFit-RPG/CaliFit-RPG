import type { GearPiece } from "../bilderbuch/gear/art";
import { envelopeAccepted, newUlid, projectPerson, type GameEvent, type PersonId } from "../engine";
import { eventsForPerson, memoFrozen } from "../engine/memo";
import { berlinDate, isoWeekKey } from "../engine/time";
import { decodeUlidTime } from "../engine/ulid";
import { EQUIP_SLOTS, type EquipSlot, type LootItem, type LootSlot } from "../engine/types";
import { isAreaBoss, monsterLevel, stageForMonster, tierForLevel } from "./areas";
import { MAX_COMPANION_SKILL_LEVEL, activeCompanionCombat, companionSkillById, companionSkillCost } from "./companions";
import { activeCharmCombat } from "./charms";
import { acceptedBossAttacks } from "./family-boss-rules";
import { goldWin, heroStats } from "./hero";
import { capBonus, skillIdFromBonusKey, type BonusName, type BonusTotals } from "./bonus-keys";
import { rollBoughtChest, rollChest, rollIdle, rollTierStat, slotSidePool } from "./drops";
import { mulberry32 } from "./fight";
import { MAX_LISTINGS_PER_PERSON, isMarketEligible, isPlausibleMarketItem, itemNpcSaleGold, marketPrice, sellTier, type MarketListing, type MarketSale } from "./market";
import { MAX_SKILL_LEVEL, effectiveSkillLevels, passiveLoadoutOf, skillById, totalMagicFindBonus, type SkillId } from "./skills";
import { ALL_STANDARD_UNIQUES, uniqueForStage, type AnyUniqueItem } from "./uniques";
import { NORDSTERN_ITEM, NORDSTERN_UNIQUE_ID, SILVESTER_ROCKET_MISSION_ID, WINTER_GIFT_MISSION_ID, WINTER_MISSION_ID, acceptedWinterRuns } from "./events-constants";
import { acceptedSilvesterRuns } from "./silvester-event";
import { weaponArchetypeOf, weaponDamageRange, type WeaponArchetype } from "./weapons";

export { MAX_LISTINGS_PER_PERSON, isMarketEligible, isPlausibleMarketItem, itemNpcSaleGold, itemSaleGold, marketPrice, planMarketBuy, planMarketList, planMarketUnlist, saleGold, sellTier, type MarketListing, type MarketSale } from "./market";

/** Höchstens so viele Funde je Mission. Das Relay lehnt mehr ab. */
export const LOOT_CAP = 11;

export type Worn = { [Slot in EquipSlot]: LootItem | null };

const BODY: readonly EquipSlot[] = ["umhang", "ruestung", "beine", "schuhe", "handschuhe"];

export function hasWelcome(events: readonly GameEvent[], personId: string): boolean {
  return events.some(
    (event) => event.personId === personId && event.payload.type === "MissionCompleted" && event.payload.missionId === "welcome",
  );
}

export function inventory(events: readonly GameEvent[], personId: string, level = Number.POSITIVE_INFINITY): LootItem[] {
  return settleGear(events, personId, level).items;
}

/**
 * Lesend: alte Ereignisse bleiben `slot: "schild"` und alte Boss-Uniques `quality: 4`.
 * Ein Client hebt sie kompatibel auf `slot: "ruestung"` bzw. `quality: 5` (Legendär/Unique).
 */
function presentUnique<T extends { uniqueId?: string; slot: string; quality?: number }>(item: T): T {
  let out = item;
  if (out.uniqueId === "wellenschild" && out.slot === "schild") {
    out = { ...out, slot: "ruestung" };
  }
  if (out.uniqueId !== undefined && out.quality === 4 && ALL_STANDARD_UNIQUES.some((u) => u.uniqueId === out.uniqueId)) {
    out = { ...out, quality: 5 };
  }
  return out;
}

function equippedSlot(uniqueId: string | undefined, slot: EquipSlot): EquipSlot {
  if (uniqueId === "wellenschild" && slot === "nebenhand") {
    return "ruestung";
  }
  return slot;
}

/** Anlegen in Ereignisreihenfolge. Ungültige Ereignisse bleiben im Log und ändern nichts. */
export function wornItems(events: readonly GameEvent[], personId: string, level: number): Worn {
  return settleGear(events, personId, level).worn;
}

function sortEventsByTime(events: readonly GameEvent[]): GameEvent[] {
  const decorated = events.map((ev) => ({ ev, ms: Date.parse(ev.createdAt) }));
  decorated.sort((left, right) => {
    if (Number.isFinite(left.ms) && Number.isFinite(right.ms) && left.ms !== right.ms) {
      return left.ms - right.ms;
    }
    if (left.ev.createdAt !== right.ev.createdAt) {
      return left.ev.createdAt < right.ev.createdAt ? -1 : 1;
    }
    return left.ev.id < right.ev.id ? -1 : left.ev.id > right.ev.id ? 1 : 0;
  });
  return decorated.map((entry) => entry.ev);
}

type IdleWindowAllowance = {
  readonly cap: number;
  readonly fromMs: number;
  readonly startMs: number;
  readonly toMs: number;
  readonly rolledHours: number;
};

/**
 * Berechnet je IdleCollected-Event das unabgedeckte Zeitfenster `[startMs, toMs)`, den unterstündigen Übertrag (`carryMs`)
 * und die zulässige Beute-Anzahl anhand derselben Intervall-Deduplizierung wie `idleGold`.
 */
function allowedIdleLootByEvent(personEvents: readonly GameEvent[]): Map<string, IdleWindowAllowance> {
  const spans: { from: number; to: number; id: string; count: number }[] = [];
  for (const event of personEvents) {
    if (event.payload.type !== "IdleCollected" || event.payload.rulesVersion !== 2) {
      continue;
    }
    const from = Date.parse(event.payload.fromTs);
    const to = Date.parse(event.payload.toTs);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
      continue;
    }
    spans.push({ from, to, id: event.id, count: event.payload.loot.length });
  }
  spans.sort((left, right) => left.from - right.from || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  let covered = Number.NEGATIVE_INFINITY;
  let carryMs = 0;
  const allowed = new Map<string, IdleWindowAllowance>();
  for (const span of spans) {
    if (covered > Number.NEGATIVE_INFINITY && span.from > covered + 1_000) {
      carryMs = 0;
    }
    const start = Math.max(span.from, covered);
    const totalMs = span.to - span.from;
    const uncoveredMs = Math.max(0, span.to - start);
    let cap = 0;
    let rolledHours = 0;
    if (uncoveredMs > 0 && totalMs > 0) {
      const combinedMs = carryMs + uncoveredMs;
      rolledHours = Math.floor(combinedMs / 3_600_000);
      carryMs = combinedMs % 3_600_000;
      cap =
        uncoveredMs >= totalMs
          ? Math.min(span.count, Math.max(rolledHours, Math.floor(uncoveredMs / 3_600_000)))
          : Math.min(span.count, rolledHours);
    }
    allowed.set(span.id, { cap, fromMs: span.from, startMs: start, toMs: span.to, rolledHours });
    if (span.to > covered) {
      covered = span.to;
    }
  }
  return allowed;
}

type SettledGearSnapshot = {
  readonly items: readonly LootItem[];
  readonly worn: Readonly<Worn>;
  readonly gold: number;
  readonly spent: number;
  readonly marketEarned: number;
  readonly marketSpent: number;
};

type FamilyMarketSnapshot = {
  readonly byPerson: ReadonlyMap<string, SettledGearSnapshot>;
  readonly activeListings: readonly MarketListing[];
  readonly completedSales: readonly MarketSale[];
  readonly salesBySeller: ReadonlyMap<string, readonly MarketSale[]>;
};

type MarketFlags = { readonly any: boolean; readonly bought: boolean; readonly hasPointsReset: boolean };

const settledGearCache = new WeakMap<readonly GameEvent[], Map<string, SettledGearSnapshot>>();
const familyGearCache = new WeakMap<readonly GameEvent[], Map<string, FamilyMarketSnapshot>>();
const hasMarketCache = new WeakMap<readonly GameEvent[], MarketFlags>();

function marketFlags(events: readonly GameEvent[]): MarketFlags {
  if (Object.isFrozen(events)) {
    const cached = hasMarketCache.get(events);
    if (cached !== undefined) {
      return cached;
    }
  }
  let any = false;
  let bought = false;
  let hasPointsReset = false;
  for (const ev of events) {
    const t = ev.payload.type;
    if (t === "MarketListed" || t === "MarketUnlisted") {
      any = true;
    } else if (t === "MarketBought" || t === "MarketSettled") {
      any = true;
      bought = true;
    } else if (t === "PointsReset") {
      hasPointsReset = true;
    }
    if (bought && hasPointsReset) {
      break;
    }
  }
  const out = { any, bought, hasPointsReset };
  if (Object.isFrozen(events)) {
    hasMarketCache.set(events, out);
  }
  return out;
}

function hasOwnedUniqueId(items: ReadonlyMap<string, LootItem>, uniqueId: string): boolean {
  for (const item of items.values()) {
    if (item.uniqueId === uniqueId) {
      return true;
    }
  }
  return false;
}

function isItemBound(worn: Worn, itemId: string): boolean {
  for (const key of EQUIP_SLOTS) {
    if (worn[key]?.itemId === itemId) {
      return true;
    }
  }
  return false;
}

function countSellerListings(activeListings: ReadonlyMap<string, MarketListing>, sellerId: string): number {
  let count = 0;
  for (const listing of activeListings.values()) {
    if (listing.sellerId === sellerId) {
      count += 1;
    }
  }
  return count;
}

function idleGoldByEvent(personEvents: readonly GameEvent[]): Map<string, number> {
  const spans: { from: number; to: number; gold: number; id: string }[] = [];
  for (const event of personEvents) {
    if (event.payload.type !== "IdleCollected") {
      continue;
    }
    const from = Date.parse(event.payload.fromTs);
    const to = Date.parse(event.payload.toTs);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
      continue;
    }
    spans.push({ from, to, gold: event.payload.goldDelta, id: event.id });
  }
  spans.sort((left, right) => left.from - right.from || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  let covered = Number.NEGATIVE_INFINITY;
  const goldMap = new Map<string, number>();
  for (const span of spans) {
    const start = Math.max(span.from, covered);
    const length = span.to - span.from;
    if (start < span.to && length > 0) {
      goldMap.set(span.id, Math.round((span.gold * (span.to - start)) / length));
    }
    if (span.to > covered) {
      covered = span.to;
    }
  }
  return goldMap;
}

const GEAR_ONLY_TYPES = new Set([
  "MissionCompleted",
  "IdleCollected",
  "ChestBought",
  "ItemEquipped",
  "ItemUnequipped",
  "ItemSold",
  "ItemUpgraded",
]);

const FAMILY_MARKET_TYPES = new Set([
  "MissionCompleted",
  "IdleCollected",
  "ChestBought",
  "ItemEquipped",
  "ItemUnequipped",
  "ItemSold",
  "ItemUpgraded",
  "MarketListed",
  "MarketUnlisted",
  "MarketBought",
  "MarketSettled",
  "BossAttacked",
  "GoalClaimed",
  "SkillUnlocked",
  "SkillUpgraded",
  "CompanionSkillUpgraded",
  "PointAllocated",
  "PointsReset",
]);

function settleSinglePersonGear(events: readonly GameEvent[], personId: string): SettledGearSnapshot {
  return memoFrozen(settledGearCache, events, personId, () => {
    const seenEventIds = new Set<string>();
    const rawPersonEvents: GameEvent[] = [];
    for (const event of eventsForPerson(events, personId)) {
      if (event.schemaVersion !== 1 || !GEAR_ONLY_TYPES.has(event.payload.type) || seenEventIds.has(event.id)) {
        continue;
      }
      seenEventIds.add(event.id);
      rawPersonEvents.push(event);
    }
    const personEvents = sortEventsByTime(rawPersonEvents);
    const idleLootCap = allowedIdleLootByEvent(personEvents);
    let maxReached = 1;
    for (const ev of personEvents) {
      if (
        ev.payload.type === "MissionCompleted" &&
        ev.payload.won &&
        ev.payload.missionId !== "welcome" &&
        ev.payload.missionId !== "ring-drop" &&
        !ev.payload.missionId.startsWith("event-") &&
        ev.payload.stage + 1 > maxReached
      ) {
        maxReached = Math.min(500, ev.payload.stage + 1);
      }
    }
    const items = new Map<string, LootItem>();
    const soldIds = new Set<string>();
    const worn = blank();
    const bound = blank();
    let gold = 0;
    let spent = 0;
    let welcomeClaimed = false;
    const seenFbossLootWeeks = new Set<string>();
    let seelenfinderKillBudget = 0;

    const isWearingSeelenfinder = (): boolean =>
      worn.ring1?.uniqueId === "seelenfinder" || worn.ring2?.uniqueId === "seelenfinder";

    const insertLootItem = (rawItem: LootItem) => {
      const item = presentUnique(rawItem);
      if (soldIds.has(item.itemId) || items.has(item.itemId)) {
        return;
      }
      if (item.uniqueId !== undefined && hasOwnedUniqueId(items, item.uniqueId)) {
        return;
      }
      items.set(item.itemId, item);
    };

    for (const event of personEvents) {
      const payload = event.payload;
      if (payload.type === "MissionCompleted") {
        if (payload.missionId === SILVESTER_ROCKET_MISSION_ID) {
          continue;
        }
        if (payload.missionId === "welcome") {
          if (welcomeClaimed) {
            continue;
          }
          welcomeClaimed = true;
        } else if (payload.missionId === "event-fboss-loot") {
          const weekKey = /^\d{4}-\d{2}-\d{2}$/u.test(event.localDate) ? isoWeekKey(event.localDate) : event.localDate;
          if (seenFbossLootWeeks.has(weekKey)) {
            continue;
          }
          seenFbossLootWeeks.add(weekKey);
        } else if (payload.missionId === "ring-drop") {
          if (!isWearingSeelenfinder() || seelenfinderKillBudget < 91) {
            continue;
          }
          seelenfinderKillBudget = Math.max(0, seelenfinderKillBudget - 100);
        } else if (payload.missionId !== "event-winter-gabe") {
          if (isWearingSeelenfinder()) {
            seelenfinderKillBudget += payload.missionId.startsWith("event-")
              ? payload.won
                ? 5
                : 4
              : payload.won
                ? 9
                : 8;
          }
        }
        for (const item of payload.loot) {
          insertLootItem(item);
        }
        continue;
      }
      if (payload.type === "IdleCollected" && payload.rulesVersion === 2) {
        const allowance = idleLootCap.get(event.id);
        if (!allowance || allowance.cap <= 0) {
          continue;
        }
        if (allowance.startMs <= allowance.fromMs) {
          for (let i = 0; i < allowance.cap && i < payload.loot.length; i += 1) {
            const item = payload.loot[i];
            if (item !== undefined) {
              insertLootItem(item);
            }
          }
        } else {
          // Überlappendes Multi-Geräte-Fenster: Nur Items aus den neuen, noch nicht abgedeckten Stunden übernehmen!
          let taken = 0;
          const startHourMs = Math.floor(allowance.startMs / 3_600_000) * 3_600_000;
          const hasTimestampedIds = payload.loot.some((it) => {
            const t = decodeUlidTime(it.itemId);
            return Number.isFinite(t) && t >= allowance.fromMs - 2 * 3_600_000 && t <= allowance.toMs + 3_600_000;
          });
          const candidates = hasTimestampedIds
            ? payload.loot.filter((it) => {
                const t = decodeUlidTime(it.itemId);
                return Number.isFinite(t) && t >= startHourMs && t <= allowance.toMs;
              })
            : payload.loot.slice(Math.max(0, payload.loot.length - allowance.cap));
          for (const item of candidates) {
            if (taken >= allowance.cap) {
              break;
            }
            insertLootItem(item);
            taken += 1;
          }
        }
        continue;
      }
      if (payload.type === "ChestBought") {
        if (payload.goldSpent > 0) {
          spent += payload.goldSpent;
        }
        for (const item of payload.loot) {
          insertLootItem(item);
        }
        continue;
      }
      if (payload.type === "ItemEquipped") {
        wearItem(items, worn, payload.itemId, payload.slot);
        wearItem(items, bound, payload.itemId, payload.slot);
        continue;
      }
      if (payload.type === "ItemUnequipped") {
        worn[payload.slot] = null;
        bound[payload.slot] = null;
        continue;
      }
      if (payload.type === "ItemSold") {
        const gained = sellItem(items, bound, payload.itemId, payload.tier, payload.stage, maxReached);
        if (gained > 0) {
          soldIds.add(payload.itemId);
          gold += gained;
        }
        continue;
      }
      if (payload.type === "ItemUpgraded") {
        if (applyUpgrade(items, worn, bound, payload) && payload.goldSpent > 0) {
          spent += payload.goldSpent;
        }
      }
    }
    return {
      items: Object.freeze([...items.values()]),
      worn: Object.freeze({ ...worn }),
      gold,
      spent,
      marketEarned: 0,
      marketSpent: 0,
    };
  });
}

type MutablePersonState = {
  readonly items: Map<string, LootItem>;
  readonly soldIds: Set<string>;
  readonly worn: Worn;
  readonly bound: Worn;
  gold: number;
  spent: number;
  marketEarned: number;
  marketSpent: number;
  runningGold: number;
  welcomeClaimed: boolean;
  readonly seenFbossLootWeeks: Set<string>;
  seelenfinderKillBudget: number;
  maxReached: number;
  readonly seenGoals: Set<string>;
  readonly seenSkillUnlock: Set<string>;
  readonly skillLevels: Record<string, number>;
  readonly compLevels: Record<string, number>;
  seenResetAfterLastPoint: boolean;
};

/** Gemeinsame chronologische Projektion von Ausrüstung & Familien-Marktplatz über alle Personen. */
export function settleFamilyGearAndMarket(events: readonly GameEvent[]): FamilyMarketSnapshot {
  return memoFrozen(familyGearCache, events, "__all__", () => {
    const flags = marketFlags(events);
    const seenIds = new Set<string>();
    const rawStream: GameEvent[] = [];
    const personIds = new Set<string>();
    const pEventsByPerson = new Map<string, GameEvent[]>();
    const allListedIds = new Set<string>();
    for (const event of events) {
      if (event.schemaVersion !== 1 || seenIds.has(event.id)) {
        continue;
      }
      const type = event.payload.type;
      if (flags.bought ? !FAMILY_MARKET_TYPES.has(type) : !GEAR_ONLY_TYPES.has(type) && type !== "MarketListed" && type !== "MarketUnlisted") {
        continue;
      }
      if (type === "PointAllocated" && !flags.hasPointsReset) {
        continue;
      }
      if (
        flags.bought &&
        (type === "PointAllocated" ||
          type === "PointsReset" ||
          type === "CompanionSkillUpgraded") &&
        !envelopeAccepted(event)
      ) {
        continue;
      }
      seenIds.add(event.id);
      rawStream.push(event);
      personIds.add(event.personId);
      if (type === "IdleCollected" || type === "MissionCompleted") {
        let list = pEventsByPerson.get(event.personId);
        if (!list) {
          list = [];
          pEventsByPerson.set(event.personId, list);
        }
        list.push(event);
      }
      if (event.payload.type === "MarketListed") {
        allListedIds.add(event.payload.listingId);
      }
    }
    const stream = sortEventsByTime(rawStream);

    const idleLootCaps = new Map<string, Map<string, IdleWindowAllowance>>();
    const idleGoldMaps = new Map<string, Map<string, number>>();
    const winterAcceptedByPerson = new Map<string, Set<string>>();
    const silvesterAcceptedByPerson = new Map<string, Set<string>>();
    let bossAcceptedIds: Set<string> | null = null;
    const states = new Map<string, MutablePersonState>();

    const personState = (personId: string): MutablePersonState => {
      let existing = states.get(personId);
      if (!existing) {
        existing = {
          items: new Map(),
          soldIds: new Set(),
          worn: blank(),
          bound: blank(),
          gold: 0,
          spent: 0,
          marketEarned: 0,
          marketSpent: 0,
          runningGold: 0,
          welcomeClaimed: false,
          seenFbossLootWeeks: new Set(),
          seelenfinderKillBudget: 0,
          maxReached: 1,
          seenGoals: new Set(),
          seenSkillUnlock: new Set(),
          skillLevels: {},
          compLevels: {},
          seenResetAfterLastPoint: false,
        };
        states.set(personId, existing);
      }
      return existing;
    };

    for (const pid of personIds) {
      const pEvents = pEventsByPerson.get(pid) ?? [];
      idleLootCaps.set(pid, allowedIdleLootByEvent(pEvents));
      if (flags.bought) {
        idleGoldMaps.set(pid, idleGoldByEvent(pEvents));
      }
    }
    for (const ev of stream) {
      if (
        ev.payload.type === "MissionCompleted" &&
        ev.payload.won &&
        ev.payload.missionId !== "welcome" &&
        ev.payload.missionId !== "ring-drop" &&
        !ev.payload.missionId.startsWith("event-")
      ) {
        const st = personState(ev.personId);
        if (ev.payload.stage + 1 > st.maxReached) {
          st.maxReached = Math.min(500, ev.payload.stage + 1);
        }
      }
    }

    const activeListings = new Map<string, MarketListing>();
    const everListedIds = new Set<string>();
    const consumedListings = new Set<string>();
    const consumedByBuy = new Set<string>();
    const settledFallback = new Map<
      string,
      { readonly sellerId: string; readonly buyerId: string; readonly item: LootItem; readonly price: number }
    >();
    const deferredBuys = new Map<string, GameEvent[]>();
    const completedSales: MarketSale[] = [];
    const salesBySellerMap = new Map<string, MarketSale[]>();

    const recordSale = (sale: MarketSale) => {
      completedSales.push(sale);
      let list = salesBySellerMap.get(sale.sellerId);
      if (!list) {
        list = [];
        salesBySellerMap.set(sale.sellerId, list);
      }
      list.push(sale);
    };

    const insertDropLoot = (state: MutablePersonState, rawItem: LootItem) => {
      const item = presentUnique(rawItem);
      if (state.soldIds.has(item.itemId) || state.items.has(item.itemId)) {
        return;
      }
      if (item.uniqueId !== undefined && hasOwnedUniqueId(state.items, item.uniqueId)) {
        return;
      }
      state.items.set(item.itemId, item);
    };

    const deferMarketAction = (listingId: string, event: GameEvent) => {
      let queue = deferredBuys.get(listingId);
      if (!queue) {
        queue = [];
        deferredBuys.set(listingId, queue);
      }
      queue.push(event);
    };

    const handleMarketBought = (event: GameEvent) => {
      const payload = event.payload;
      if (payload.type !== "MarketBought" || consumedByBuy.has(payload.listingId)) {
        return;
      }
      const state = personState(event.personId);
      const active = activeListings.get(payload.listingId);
      if (active !== undefined) {
        if (
          event.personId === active.sellerId ||
          payload.sellerId !== active.sellerId ||
          payload.price !== active.price ||
          state.runningGold < active.price
        ) {
          return;
        }
        activeListings.delete(active.listingId);
        consumedListings.add(active.listingId);
        consumedByBuy.add(active.listingId);
        state.runningGold -= active.price;
        state.marketSpent += active.price;
        const sellerState = personState(active.sellerId);
        sellerState.runningGold += active.price;
        sellerState.marketEarned += active.price;
        const purchased = presentUnique(active.item);
        if (!state.soldIds.has(purchased.itemId) && !state.items.has(purchased.itemId)) {
          state.items.set(purchased.itemId, purchased);
        }
        recordSale({
          listingId: active.listingId,
          sellerId: active.sellerId,
          buyerId: event.personId,
          item: purchased,
          price: active.price,
          boughtAt: event.createdAt,
        });
        return;
      }
      const priorSettled = settledFallback.get(payload.listingId);
      if (priorSettled !== undefined) {
        if (
          event.personId === priorSettled.buyerId &&
          event.personId !== priorSettled.sellerId &&
          payload.sellerId === priorSettled.sellerId &&
          payload.price === priorSettled.price &&
          state.runningGold >= priorSettled.price
        ) {
          consumedByBuy.add(payload.listingId);
          state.runningGold -= priorSettled.price;
          state.marketSpent += priorSettled.price;
          const purchased = presentUnique(priorSettled.item);
          if (!state.soldIds.has(purchased.itemId) && !state.items.has(purchased.itemId)) {
            state.items.set(purchased.itemId, purchased);
          }
        }
        return;
      }
      if (allListedIds.has(payload.listingId)) {
        if (!everListedIds.has(payload.listingId) && !consumedListings.has(payload.listingId)) {
          deferMarketAction(payload.listingId, event);
        }
        return;
      }
      if (!everListedIds.has(payload.listingId) && !consumedListings.has(payload.listingId)) {
        const candidate = presentUnique(payload.item);
        const expectedPrice = marketPrice(candidate);
        if (
          event.personId !== payload.sellerId &&
          isPlausibleMarketItem(candidate) &&
          expectedPrice !== null &&
          payload.price === expectedPrice &&
          state.runningGold >= payload.price
        ) {
          consumedListings.add(payload.listingId);
          consumedByBuy.add(payload.listingId);
          state.runningGold -= payload.price;
          state.marketSpent += payload.price;
          if (!state.soldIds.has(candidate.itemId) && !state.items.has(candidate.itemId)) {
            state.items.set(candidate.itemId, candidate);
          }
        }
      }
    };

    const handleMarketSettled = (event: GameEvent) => {
      const payload = event.payload;
      if (payload.type !== "MarketSettled" || consumedListings.has(payload.listingId)) {
        return;
      }
      const active = activeListings.get(payload.listingId);
      if (active !== undefined) {
        if (
          active.sellerId !== event.personId ||
          payload.buyerId === event.personId ||
          payload.price !== active.price
        ) {
          return;
        }
        activeListings.delete(active.listingId);
        consumedListings.add(active.listingId);
        const settledItem = presentUnique(active.item);
        settledFallback.set(active.listingId, {
          sellerId: active.sellerId,
          buyerId: payload.buyerId,
          item: settledItem,
          price: active.price,
        });
        const sellerState = personState(active.sellerId);
        sellerState.runningGold += active.price;
        sellerState.marketEarned += active.price;
        recordSale({
          listingId: active.listingId,
          sellerId: active.sellerId,
          buyerId: payload.buyerId,
          item: settledItem,
          price: active.price,
          boughtAt: event.createdAt,
        });
        return;
      }
      if (allListedIds.has(payload.listingId) && !everListedIds.has(payload.listingId)) {
        deferMarketAction(payload.listingId, event);
      }
    };

    for (const event of stream) {
      const payload = event.payload;
      const state = personState(event.personId);
      const isWearingSeelenfinder =
        state.worn.ring1?.uniqueId === "seelenfinder" || state.worn.ring2?.uniqueId === "seelenfinder";

      if (payload.type === "MissionCompleted") {
        if (payload.missionId === SILVESTER_ROCKET_MISSION_ID) {
          if (flags.bought && payload.goldDelta > 0) {
            let acc = silvesterAcceptedByPerson.get(event.personId);
            if (!acc) {
              acc = new Set(acceptedSilvesterRuns(pEventsByPerson.get(event.personId) ?? [], event.personId).map((ev) => ev.id));
              silvesterAcceptedByPerson.set(event.personId, acc);
            }
            if (acc.has(event.id)) {
              state.runningGold += payload.goldDelta;
            }
          }
          continue;
        }
        if (payload.missionId === "welcome") {
          if (state.welcomeClaimed) {
            continue;
          }
          state.welcomeClaimed = true;
        } else if (payload.missionId === "event-fboss-loot") {
          const weekKey = /^\d{4}-\d{2}-\d{2}$/u.test(event.localDate) ? isoWeekKey(event.localDate) : event.localDate;
          if (state.seenFbossLootWeeks.has(weekKey)) {
            continue;
          }
          state.seenFbossLootWeeks.add(weekKey);
        } else if (payload.missionId === "ring-drop") {
          if (!isWearingSeelenfinder || state.seelenfinderKillBudget < 91) {
            continue;
          }
          state.seelenfinderKillBudget = Math.max(0, state.seelenfinderKillBudget - 100);
        } else if (payload.missionId !== "event-winter-gabe") {
          if (isWearingSeelenfinder) {
            state.seelenfinderKillBudget += payload.missionId.startsWith("event-")
              ? payload.won
                ? 5
                : 4
              : payload.won
                ? 9
                : 8;
          }
        }
        if (flags.bought) {
          if (payload.missionId === WINTER_MISSION_ID) {
            if (payload.goldDelta > 0) {
              let acc = winterAcceptedByPerson.get(event.personId);
              if (!acc) {
                acc = new Set(acceptedWinterRuns(pEventsByPerson.get(event.personId) ?? [], event.personId).map((ev) => ev.id));
                winterAcceptedByPerson.set(event.personId, acc);
              }
              if (acc.has(event.id)) {
                state.runningGold += payload.goldDelta;
              }
            }
          } else {
            state.runningGold += payload.goldDelta;
          }
        }
        for (const item of payload.loot) {
          insertDropLoot(state, item);
        }
        continue;
      }

      if (payload.type === "IdleCollected") {
        if (flags.bought) {
          state.runningGold += idleGoldMaps.get(event.personId)?.get(event.id) ?? 0;
        }
        if (payload.rulesVersion === 2) {
          const allowance = idleLootCaps.get(event.personId)?.get(event.id);
          if (!allowance || allowance.cap <= 0) {
            continue;
          }
          if (allowance.startMs <= allowance.fromMs) {
            for (let i = 0; i < allowance.cap && i < payload.loot.length; i += 1) {
              const item = payload.loot[i];
              if (item !== undefined) {
                insertDropLoot(state, item);
              }
            }
          } else {
            let taken = 0;
            const startHourMs = Math.floor(allowance.startMs / 3_600_000) * 3_600_000;
            const hasTimestampedIds = payload.loot.some((it) => {
              const t = decodeUlidTime(it.itemId);
              return Number.isFinite(t) && t >= allowance.fromMs - 2 * 3_600_000 && t <= allowance.toMs + 3_600_000;
            });
            const candidates = hasTimestampedIds
              ? payload.loot.filter((it) => {
                  const t = decodeUlidTime(it.itemId);
                  return Number.isFinite(t) && t >= startHourMs && t <= allowance.toMs;
                })
              : payload.loot.slice(Math.max(0, payload.loot.length - allowance.cap));
            for (const item of candidates) {
              if (taken >= allowance.cap) {
                break;
              }
              insertDropLoot(state, item);
              taken += 1;
            }
          }
        }
        continue;
      }

      if (payload.type === "ChestBought") {
        if (payload.goldSpent > 0) {
          state.spent += payload.goldSpent;
          state.runningGold -= payload.goldSpent;
        }
        for (const item of payload.loot) {
          insertDropLoot(state, item);
        }
        continue;
      }

      if (payload.type === "ItemEquipped") {
        wearItem(state.items, state.worn, payload.itemId, payload.slot);
        wearItem(state.items, state.bound, payload.itemId, payload.slot);
        continue;
      }

      if (payload.type === "ItemUnequipped") {
        state.worn[payload.slot] = null;
        state.bound[payload.slot] = null;
        continue;
      }

      if (payload.type === "ItemSold") {
        const gained = sellItem(state.items, state.bound, payload.itemId, payload.tier, payload.stage, state.maxReached);
        if (gained > 0) {
          state.soldIds.add(payload.itemId);
          state.gold += gained;
          state.runningGold += gained;
        }
        continue;
      }

      if (payload.type === "ItemUpgraded") {
        if (applyUpgrade(state.items, state.worn, state.bound, payload) && payload.goldSpent > 0) {
          state.spent += payload.goldSpent;
          state.runningGold -= payload.goldSpent;
        }
        continue;
      }

      if (payload.type === "MarketListed") {
        const actual = state.items.get(payload.item.itemId);
        if (
          actual === undefined ||
          isItemBound(state.worn, actual.itemId) ||
          isItemBound(state.bound, actual.itemId) ||
          !isMarketEligible(actual) ||
          everListedIds.has(payload.listingId) ||
          consumedListings.has(payload.listingId) ||
          countSellerListings(activeListings, event.personId) >= MAX_LISTINGS_PER_PERSON ||
          payload.price !== marketPrice(actual)
        ) {
          continue;
        }
        state.items.delete(actual.itemId);
        everListedIds.add(payload.listingId);
        activeListings.set(payload.listingId, {
          listingId: payload.listingId,
          sellerId: event.personId,
          item: actual,
          price: payload.price,
          listedAt: event.createdAt,
        });
        const waiting = deferredBuys.get(payload.listingId);
        if (waiting !== undefined) {
          deferredBuys.delete(payload.listingId);
          for (const deferredEv of waiting) {
            if (deferredEv.payload.type === "MarketBought") {
              handleMarketBought(deferredEv);
            } else if (deferredEv.payload.type === "MarketSettled") {
              handleMarketSettled(deferredEv);
            }
          }
        }
        continue;
      }

      if (payload.type === "MarketUnlisted") {
        const listing = activeListings.get(payload.listingId);
        if (listing === undefined || listing.sellerId !== event.personId) {
          continue;
        }
        activeListings.delete(payload.listingId);
        const restored = presentUnique(listing.item);
        if (!state.soldIds.has(restored.itemId) && !state.items.has(restored.itemId)) {
          state.items.set(restored.itemId, restored);
        }
        continue;
      }

      if (payload.type === "MarketBought") {
        handleMarketBought(event);
        continue;
      }

      if (payload.type === "MarketSettled") {
        handleMarketSettled(event);
        continue;
      }

      if (!flags.bought) {
        continue;
      }

      if (payload.type === "GoalClaimed") {
        const key = `${payload.periodKey}:${payload.goalId}`;
        if (!state.seenGoals.has(key)) {
          state.seenGoals.add(key);
          state.runningGold += payload.goldDelta;
        }
        continue;
      }

      if (payload.type === "BossAttacked") {
        if (bossAcceptedIds === null) {
          bossAcceptedIds = new Set(acceptedBossAttacks(events).map((ev) => ev.id));
        }
        if (bossAcceptedIds.has(event.id)) {
          state.runningGold += payload.goldDelta;
        }
        continue;
      }

      if (payload.type === "SkillUnlocked") {
        if (state.seenSkillUnlock.has(payload.skillId) || payload.goldSpent <= 0) {
          continue;
        }
        state.seenSkillUnlock.add(payload.skillId);
        const skill = skillById(payload.skillId);
        if (skill !== undefined && !skill.ownedByDefault) {
          state.skillLevels[skill.id] = Math.max(1, state.skillLevels[skill.id] ?? 0);
          state.runningGold -= payload.goldSpent;
        }
        continue;
      }

      if (payload.type === "SkillUpgraded") {
        const skill = skillById(payload.skillId);
        if (skill === undefined) {
          continue;
        }
        const owned = skill.ownedByDefault || state.seenSkillUnlock.has(skill.id);
        if (!owned) {
          continue;
        }
        const cur = state.skillLevels[skill.id] || 1;
        if (payload.toLevel === cur + 1 && payload.toLevel <= MAX_SKILL_LEVEL && payload.goldSpent > 0) {
          state.skillLevels[skill.id] = payload.toLevel;
          state.runningGold -= payload.goldSpent;
        }
        continue;
      }

      if (payload.type === "CompanionSkillUpgraded") {
        const skill = companionSkillById(payload.skillId);
        if (skill === undefined || skill.companionId !== payload.companionId) {
          continue;
        }
        const expected = companionSkillCost(skill.row, payload.toLevel);
        if (expected === null || payload.goldSpent < expected) {
          continue;
        }
        const cur = state.compLevels[skill.id] ?? 0;
        if (payload.toLevel === cur + 1 && payload.toLevel >= 1 && payload.toLevel <= MAX_COMPANION_SKILL_LEVEL) {
          state.compLevels[skill.id] = payload.toLevel;
          state.runningGold -= payload.goldSpent;
        }
        continue;
      }

      if (payload.type === "PointAllocated") {
        state.seenResetAfterLastPoint = false;
        continue;
      }

      if (payload.type === "PointsReset") {
        if (!state.seenResetAfterLastPoint && payload.goldSpent !== undefined && payload.goldSpent > 0) {
          state.runningGold -= payload.goldSpent;
        }
        state.seenResetAfterLastPoint = true;
      }
    }

    const byPerson = new Map<string, SettledGearSnapshot>();
    for (const [pid, st] of states) {
      byPerson.set(pid, {
        items: Object.freeze([...st.items.values()]),
        worn: Object.freeze({ ...st.worn }),
        gold: st.gold,
        spent: st.spent,
        marketEarned: st.marketEarned,
        marketSpent: st.marketSpent,
      });
    }
    const frozenSalesBySeller = new Map<string, readonly MarketSale[]>();
    for (const [sellerId, sales] of salesBySellerMap) {
      frozenSalesBySeller.set(sellerId, Object.freeze(sales));
    }
    return {
      byPerson,
      activeListings: Object.freeze([...activeListings.values()]),
      completedSales: Object.freeze(completedSales),
      salesBySeller: frozenSalesBySeller,
    };
  });
}

export function activeMarketListings(events: readonly GameEvent[]): readonly MarketListing[] {
  if (!marketFlags(events).any) {
    return [];
  }
  return settleFamilyGearAndMarket(events).activeListings;
}

export function marketSalesForSeller(events: readonly GameEvent[], personId: string): readonly MarketSale[] {
  if (!marketFlags(events).bought) {
    return [];
  }
  return settleFamilyGearAndMarket(events).salesBySeller.get(personId) ?? [];
}

/**
 * Erzeugt vor einem Einzel-Person-Reset (`scope`) idempotente `MarketSettled`-Belege für alle
 * betroffenen Verkäufer, deren Einnahmen sonst durch das Löschen der Käufer-`MarketBought`-Events kippen würden.
 */
export function settlementEventsForBuyerReset(
  events: readonly GameEvent[],
  scope: string,
  deviceId: string,
): GameEvent[] {
  if (scope === "all" || !marketFlags(events).bought) {
    return [];
  }
  const snap = settleFamilyGearAndMarket(events);
  const settledAlready = new Set<string>();
  for (const ev of events) {
    if (ev.schemaVersion === 1 && ev.payload.type === "MarketSettled") {
      settledAlready.add(`${ev.personId}|${ev.payload.listingId}`);
    }
  }
  const out: GameEvent[] = [];
  let seqOffset = 1;
  for (const sale of snap.completedSales) {
    if (sale.buyerId !== scope || sale.sellerId === scope) {
      continue;
    }
    if (settledAlready.has(`${sale.sellerId}|${sale.listingId}`)) {
      continue;
    }
    settledAlready.add(`${sale.sellerId}|${sale.listingId}`);
    const boughtMs = Date.parse(sale.boughtAt);
    const nowMs = (Number.isFinite(boughtMs) ? boughtMs : Date.now()) + seqOffset;
    seqOffset += 1;
    out.push({
      id: newUlid(nowMs),
      personId: sale.sellerId,
      deviceId,
      createdAt: new Date(nowMs).toISOString(),
      localDate: berlinDate(nowMs),
      schemaVersion: 1,
      payload: {
        type: "MarketSettled",
        listingId: sale.listingId,
        buyerId: sale.buyerId,
        price: sale.price,
      },
    });
  }
  return out;
}

export function settleGear(
  events: readonly GameEvent[],
  personId: string,
  _level: number,
): { items: LootItem[]; worn: Worn; gold: number; spent: number; marketEarned: number; marketSpent: number } {
  const cached = marketFlags(events).any
    ? (settleFamilyGearAndMarket(events).byPerson.get(personId) ?? {
        items: [],
        worn: blank(),
        gold: 0,
        spent: 0,
        marketEarned: 0,
        marketSpent: 0,
      })
    : settleSinglePersonGear(events, personId);
  return {
    items: [...cached.items],
    worn: { ...cached.worn },
    gold: cached.gold,
    spent: cached.spent,
    marketEarned: cached.marketEarned,
    marketSpent: cached.marketSpent,
  };
}

export type WeaponSpeedProfile = {
  readonly speedMult: number;
  readonly damageMult: number;
  readonly skillDamageMult: number;
  readonly baseMin: number;
  readonly baseMax: number;
  readonly baseDamage: number;
  readonly label: string;
  readonly shortLabel: string;
  readonly kind: "unarmed" | "onehand" | "shield" | "dual" | "twohand";
  readonly mainGenre: WeaponArchetype | null;
  readonly offGenre: WeaponArchetype | null;
};

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Waffentyp-Profil aus Gattung, Handhaltung, Von–Bis-Grundschaden und Angriffstempo. */
export function weaponSpeedProfile(worn: Worn, level = Number.POSITIVE_INFINITY): WeaponSpeedProfile {
  if (worn.waffe?.slot === "zweihand") {
    const arch = weaponArchetypeOf(worn.waffe);
    const speedMult = arch?.speedMult ?? 0.85;
    const damageMult = arch?.damageMult ?? 1.2;
    const range = weaponDamageRange(worn.waffe, level);
    const name = arch?.name ?? "Zweihand";
    return {
      speedMult,
      damageMult,
      skillDamageMult: arch?.skillMult ?? 1,
      baseMin: range.min,
      baseMax: range.max,
      baseDamage: range.avg,
      label: name,
      shortLabel: name,
      kind: "twohand",
      mainGenre: arch,
      offGenre: null,
    };
  }
  if (worn.waffe?.slot === "waffe" && worn.nebenhand?.slot === "waffe") {
    const a1 = weaponArchetypeOf(worn.waffe);
    const a2 = weaponArchetypeOf(worn.nebenhand);
    const dualDmgMult = 0.93;
    const speedMult = round3((((a1?.speedMult ?? 1) + (a2?.speedMult ?? 1)) / 2) * 1.1);
    const damageMult = round3((((a1?.damageMult ?? 1) + (a2?.damageMult ?? 1)) / 2) * dualDmgMult);
    const r1 = weaponDamageRange(worn.waffe, level);
    const r2 = weaponDamageRange(worn.nebenhand, level);
    const baseMin = round1((r1.min * 0.55 + r2.min * 0.45) * dualDmgMult);
    const baseMax = round1((r1.max * 0.55 + r2.max * 0.45) * dualDmgMult);
    const baseDamage = round1((baseMin + baseMax) / 2);
    const n1 = a1?.name ?? "Einhand";
    const n2 = a2?.name ?? "Einhand";
    const shortLabel = a1?.id && a1.id === a2?.id ? `2× ${n1}` : `${n1} + ${n2}`;
    return {
      speedMult,
      damageMult,
      skillDamageMult: round2(1.2 * (((a1?.skillMult ?? 1) + (a2?.skillMult ?? 1)) / 2)),
      baseMin,
      baseMax,
      baseDamage,
      label: shortLabel,
      shortLabel,
      kind: "dual",
      mainGenre: a1,
      offGenre: a2,
    };
  }
  if (worn.waffe?.slot === "waffe" && worn.nebenhand?.slot === "schild") {
    const arch = weaponArchetypeOf(worn.waffe);
    const speedMult = arch?.speedMult ?? 1;
    const damageMult = arch?.damageMult ?? 1;
    const range = weaponDamageRange(worn.waffe, level);
    const shortLabel = `${arch?.name ?? "Einhand"} + Schild`;
    return {
      speedMult,
      damageMult,
      skillDamageMult: arch?.skillMult ?? 1,
      baseMin: range.min,
      baseMax: range.max,
      baseDamage: range.avg,
      label: shortLabel,
      shortLabel,
      kind: "shield",
      mainGenre: arch,
      offGenre: null,
    };
  }
  if (worn.waffe?.slot === "waffe" || worn.nebenhand?.slot === "waffe") {
    const weapon = worn.waffe?.slot === "waffe" ? worn.waffe : worn.nebenhand;
    const arch = weapon ? weaponArchetypeOf(weapon) : null;
    const speedMult = round3((arch?.speedMult ?? 1) * 1.02);
    const damageMult = arch?.damageMult ?? 1;
    const range = weapon ? weaponDamageRange(weapon, level) : { min: 0, max: 0, avg: 0 };
    const shortLabel = arch?.name ?? "Einhand";
    return {
      speedMult,
      damageMult,
      skillDamageMult: arch?.skillMult ?? 1,
      baseMin: range.min,
      baseMax: range.max,
      baseDamage: range.avg,
      label: shortLabel,
      shortLabel,
      kind: "onehand",
      mainGenre: worn.waffe?.slot === "waffe" ? arch : null,
      offGenre: worn.waffe?.slot === "waffe" ? null : arch,
    };
  }
  return {
    speedMult: 1,
    damageMult: 1,
    skillDamageMult: 1,
    baseMin: 0,
    baseMax: 0,
    baseDamage: 0,
    label: "Ohne Waffe",
    shortLabel: "Ohne Waffe",
    kind: "unarmed",
    mainGenre: null,
    offGenre: null,
  };
}

export function activeWeaponProfile(person: { events: readonly GameEvent[]; personId: PersonId; level: number }): WeaponSpeedProfile {
  return weaponSpeedProfile(wornItems(person.events, person.personId, person.level), person.level);
}

export const MAX_ITEM_SKILL_BONUS = 3;

/** Summe aller `+X auf Skill`-Boni auf angelegter Ausrüstung (je Skill gedeckelt auf +3). */
export function skillBonusFromGear(items: readonly LootItem[]): Readonly<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const item of items) {
    const keys = Object.keys(item.bonus ?? {});
    if (!countOk(item.quality, keys.length)) {
      continue;
    }
    for (const key of keys) {
      const skillId = skillIdFromBonusKey(key);
      if (skillId === null) {
        continue;
      }
      const value = item.bonus?.[key] ?? 0;
      if (Number.isFinite(value) && value > 0) {
        out[skillId] = Math.min(MAX_ITEM_SKILL_BONUS, (out[skillId] ?? 0) + Math.floor(value));
      }
    }
  }
  return out;
}

export function skillBonusFromWorn(worn: Worn, _level = Number.POSITIVE_INFINITY): Readonly<Record<string, number>> {
  const equipped = Object.values(worn).filter((item): item is LootItem => item !== null);
  return skillBonusFromGear(equipped);
}

export function activeSkillBonus(person: { events: readonly GameEvent[]; personId: PersonId; level: number }): Readonly<Record<string, number>> {
  return skillBonusFromWorn(wornItems(person.events, person.personId, person.level), person.level);
}

/** Effektive Kampf-Skill-Stufen inkl. `+X auf Skill` aus bereits berechnetem `worn` (max. 13). */
export function effectiveSkillLevelsFromWorn(
  events: readonly GameEvent[],
  personId: string,
  worn: Worn,
  level = Number.POSITIVE_INFINITY,
): Readonly<Record<SkillId, number>> {
  return effectiveSkillLevels(events, personId, skillBonusFromWorn(worn, level));
}

/** Effektive Kampf-Skill-Stufen inkl. `+X auf Skill` von angelegter Ausrüstung (max. 13). */
export function activeEffectiveSkillLevels(person: { events: readonly GameEvent[]; personId: PersonId; level: number }): Readonly<Record<SkillId, number>> {
  return effectiveSkillLevels(person.events, person.personId, activeSkillBonus(person));
}

/** Einnahmen aus Verkäufen/Markt und tatsächlich angewendete Ausgaben (Single Source of Truth). */
export function gearFinances(events: readonly GameEvent[], personId: string): { sold: number; spent: number; marketEarned: number; marketSpent: number } {
  const settled = settleGear(events, personId, Number.POSITIVE_INFINITY);
  return { sold: settled.gold, spent: settled.spent, marketEarned: settled.marketEarned, marketSpent: settled.marketSpent };
}

function applyUpgrade(
  items: Map<string, LootItem>,
  worn: Worn,
  bound: Worn,
  payload: {
    readonly itemId: string;
    readonly kind?: "level" | "rarity";
    readonly ilvl: number;
    readonly quality: LootItem["quality"];
    readonly bonus: Readonly<Record<string, number>>;
    readonly goldSpent?: number;
  },
): boolean {
  const existing = items.get(payload.itemId);
  if (existing === undefined || payload.ilvl < existing.ilvl || payload.ilvl > 500 || payload.quality < existing.quality || payload.quality > 5) {
    return false;
  }
  if (payload.goldSpent !== undefined && payload.goldSpent <= 0) {
    return false;
  }
  if (payload.kind === "level" && (payload.quality !== existing.quality || payload.ilvl <= existing.ilvl)) {
    return false;
  }
  if (payload.kind === "rarity" && (existing.uniqueId !== undefined || existing.quality >= 4 || payload.quality !== existing.quality + 1)) {
    return false;
  }
  if (payload.ilvl === existing.ilvl && payload.quality === existing.quality) {
    return false;
  }
  const updated: LootItem = {
    ...existing,
    ilvl: payload.ilvl,
    quality: payload.quality,
    bonus: { ...payload.bonus },
  };
  items.set(existing.itemId, updated);
  for (const slot of EQUIP_SLOTS) {
    if (bound[slot]?.itemId === existing.itemId) {
      bound[slot] = updated;
    }
    if (worn[slot]?.itemId === existing.itemId) {
      worn[slot] = updated;
    }
  }
  return true;
}

export type UpgradePlan = {
  readonly itemId: string;
  readonly kind: "level" | "rarity";
  readonly ilvl: number;
  readonly quality: LootItem["quality"];
  readonly bonus: Readonly<Record<string, number>>;
  readonly goldSpent: number;
};

/** Preis einer Gold-Truhe passend zur erreichten Etappe. */
export function chestPrice(stage: number): number {
  return Math.max(150, Math.round(goldWin(Math.max(1, stage)) * 3.5));
}

const QUALITY_MIN_AFFIXES = [1, 1, 1, 3, 4, 5] as const;

function itemAffixCount(item: Pick<LootItem, "bonus" | "quality" | "uniqueId">): number {
  const keyCount = Object.keys(item.bonus ?? {}).length;
  const qMin = item.uniqueId === undefined ? (QUALITY_MIN_AFFIXES[item.quality] ?? 1) : 1;
  return Math.max(1, Math.min(6, Math.max(keyCount, qMin)));
}

function levelStepCost(quality: number, affixCount: number, stage: number): number {
  const safeQuality = Math.max(0, Math.min(5, Math.floor(quality)));
  const safeAffixes = Math.max(1, Math.min(6, Math.floor(affixCount)));
  const qualityFactor = 0.45 + safeQuality * 0.15;
  const affixFactor = 1 + (safeAffixes - 1) * 0.4;
  return Math.max(18, Math.round(goldWin(Math.max(1, stage)) * qualityFactor * affixFactor));
}

function singleStepUpgradeCost(quality: number, affixCount: number, targetIlvl: number): number {
  const safeIlvl = Math.max(1, Math.min(99, Math.round(targetIlvl)));
  const effectiveStage = Math.max(1, stageForMonster(safeIlvl));
  return levelStepCost(quality, affixCount, effectiveStage);
}

/** Zieht einen Gegenstand auf die aktuelle Charakterstufe hoch (pfadunabhängig identisch zu schrittweisem Aufwerten, arbitragesicher). */
export function planLevelUpgrade(item: LootItem, level: number, _stage: number): UpgradePlan | null {
  const gap = level - item.ilvl;
  if (gap < 1 || level < 1 || (Object.keys(item.bonus ?? {}).length === 0 && item.slot !== "waffe" && item.slot !== "zweihand")) {
    return null;
  }
  const affixes = itemAffixCount(item);
  let cost = 0;
  for (let nextLv = item.ilvl + 1; nextLv <= level; nextLv += 1) {
    cost += singleStepUpgradeCost(item.quality, affixes, nextLv);
  }
  return {
    itemId: item.itemId,
    kind: "level",
    ilvl: level,
    quality: item.quality,
    bonus: { ...(item.bonus ?? {}) },
    goldSpent: cost,
  };
}

/** Wertet einen Gegenstand um genau +1 Stufe auf (pfadunabhängig ohne Kosten- oder Verkaufs-Arbitrage). */
export function planLevelStepUpgrade(item: LootItem, level: number, _stage: number): UpgradePlan | null {
  const gap = level - item.ilvl;
  if (gap < 2 || level < 1 || (Object.keys(item.bonus ?? {}).length === 0 && item.slot !== "waffe" && item.slot !== "zweihand")) {
    return null;
  }
  const affixes = itemAffixCount(item);
  const cost = singleStepUpgradeCost(item.quality, affixes, item.ilvl + 1);
  return {
    itemId: item.itemId,
    kind: "level",
    ilvl: item.ilvl + 1,
    quality: item.quality,
    bonus: { ...(item.bonus ?? {}) },
    goldSpent: cost,
  };
}

/** Deterministische Hauptstat-Wahl beim Seltenheits-Upgrade & in der UI-Vorschau (inkl. Umhang/Amulett mit dmg oder life). */
export function rarityMainKey(item: LootItem): string {
  const bonus = item.bonus ?? {};
  const sorted = Object.keys(bonus).sort();
  if (item.slot === "schild") {
    return "block" in bonus ? "block" : (sorted[0] ?? "block");
  }
  if (item.slot === "waffe" || item.slot === "zweihand" || item.slot === "handschuhe" || item.slot === "ring") {
    return "dmg" in bonus ? "dmg" : (sorted[0] ?? "dmg");
  }
  if (item.slot === "umhang" || item.slot === "amulett") {
    return "dmg" in bonus ? "dmg" : "life" in bonus ? "life" : (sorted[0] ?? "life");
  }
  return "life" in bonus ? "life" : (sorted[0] ?? "life");
}

/** Hauptstat-Zuwachs bei Seltenheits-Upgrades: skaliert sanft mit dem Item-Tier (T1–3: +1/+2, T4–9: +2/+4, T10+: +3/+6). */
export function rarityMainStep(item: Pick<LootItem, "slot" | "ilvl">): number {
  const tier = tierForLevel(item.ilvl);
  const base = tier <= 3 ? 1 : tier <= 9 ? 2 : 3;
  return item.slot === "zweihand" ? base * 2 : base;
}

/** Verbessert die Seltenheit (Weiß → Grün → Blau → Gelb → Lila) und fügt 1 neuen aktiven Bonus hinzu (Kosten stets an `item.ilvl` gekoppelt). */
export function planRarityUpgrade(item: LootItem, _stage: number, seed: number): UpgradePlan | null {
  if (item.uniqueId !== undefined || item.quality >= 4) {
    return null;
  }
  const nextQuality = (item.quality + 1) as 1 | 2 | 3 | 4;
  const affixes = itemAffixCount(item);
  const mult = nextQuality === 1 ? 3.5 : nextQuality === 2 ? 6.0 : nextQuality === 3 ? 9.5 : 15.0;
  const affixFactor = 1 + (affixes - 1) * 0.35;
  const effectiveStage = Math.max(1, stageForMonster(Math.min(99, Math.max(1, item.ilvl))));
  const cost = Math.max(140, Math.round(goldWin(effectiveStage) * mult * affixFactor));
  const nextBonus: Record<string, number> = { ...(item.bonus ?? {}) };
  const mainKey = rarityMainKey(item);
  const step = rarityMainStep(item);
  nextBonus[mainKey] = Math.min(100, (nextBonus[mainKey] ?? 1) + step);
  const rng = mulberry32(seed);
  const available = slotSidePool(item.slot, mainKey).filter((k) => !(k in nextBonus));
  if (available.length > 0 && Object.keys(nextBonus).length < 6) {
    const picked = available[Math.floor(rng() * available.length)] ?? available[0];
    const baseRoll = rollTierStat(tierForLevel(item.ilvl), picked, false, rng);
    nextBonus[picked] = item.slot === "zweihand" ? Math.min(100, Math.round(baseRoll * 2.05)) : baseRoll;
  }
  return {
    itemId: item.itemId,
    kind: "rarity",
    ilvl: item.ilvl,
    quality: nextQuality,
    bonus: nextBonus,
    goldSpent: cost,
  };
}

/** Würfelt Beute für eine gekaufte Gold-Truhe (1–3 Teile auf aktueller Stufe: 30 % 1, 55 % 2, 15 % 3). */
export function buyChestLoot(input: {
  events: readonly GameEvent[];
  personId: PersonId;
  day: string;
  stage: number;
  seed: number;
  nowMs: number;
}): LootItem[] {
  const personView = projectPerson(input.personId, input.events, input.day);
  const level = personView.level;
  const heroAttrs = heroStats(personView);
  const gearMf = activeBonus({ events: input.events, personId: input.personId, level }).magicFind;
  const compMf = activeCompanionCombat(input.events, input.personId, input.day, level)?.aura.magicFind ?? 0;
  const charmMf = activeCharmCombat(input.events, input.personId)?.aura.magicFind ?? 0;
  const skillLevels = activeEffectiveSkillLevels({ events: input.events, personId: input.personId, level });
  const passiveSlots = passiveLoadoutOf(input.events, input.personId, level);
  const magicFindPercent = totalMagicFindBonus(gearMf + compMf + charmMf, passiveSlots, skillLevels, heroAttrs);
  return rollBoughtChest({
    magicFindPercent,
    level,
    ilvl: Math.max(1, monsterLevel(Math.max(1, input.stage))),
    seed: input.seed,
    nowMs: input.nowMs,
  });
}

function wearItem(items: Map<string, LootItem>, worn: Worn, itemId: string, asked: EquipSlot): void {
  const item = items.get(itemId);
  const slot = item === undefined ? asked : equippedSlot(item.uniqueId, asked);
  if (item === undefined || !slotFits(item.slot, slot)) {
    return;
  }
  for (const key of EQUIP_SLOTS) {
    if (worn[key]?.itemId === item.itemId || (item.uniqueId !== undefined && worn[key]?.uniqueId === item.uniqueId)) {
      worn[key] = null;
    }
  }
  worn[slot] = item;
  if (item.slot === "zweihand") {
    worn.nebenhand = null;
  }
  if (slot === "nebenhand" && worn.waffe?.slot === "zweihand") {
    worn.waffe = null;
  }
}

function sellItem(items: Map<string, LootItem>, bound: Worn, itemId: string, tier: number, stage: number, maxReached: number): number {
  const item = items.get(itemId);
  const own = item === undefined ? null : sellTier(item);
  if (item === undefined || own === null || own !== tier || stage < 1 || stage > maxReached) {
    return 0;
  }
  for (const key of EQUIP_SLOTS) {
    if (bound[key]?.itemId === item.itemId) {
      return 0;
    }
  }
  const gained = itemNpcSaleGold(item);
  if (gained === null || gained <= 0) {
    return 0;
  }
  items.delete(item.itemId);
  return gained;
}

export function piecesFromWorn(worn: Worn): GearPiece[] {
  const pieces: GearPiece[] = [];
  const push = (item: LootItem | null, hand?: "main" | "off") => {
    if (item === null) {
      return;
    }
    pieces.push({ id: item.itemId, slot: item.slot, ilvl: item.ilvl, quality: item.quality, uniqueId: item.uniqueId, hand });
  };
  for (const slot of BODY) {
    push(worn[slot]);
  }
  push(worn.waffe, "main");
  push(worn.nebenhand, "off");
  return pieces;
}

export function wornPieces(events: readonly GameEvent[], personId: string, level: number): GearPiece[] {
  return piecesFromWorn(wornItems(events, personId, level));
}

export const ITEM_SCALE_OFFSET = 10;

/**
 * Sanfte Stufenskalierung: verhindert auf frühen Leveln harte Wert-Abstürze bei kleinem Stufenabstand,
 * hält aber veraltete Niedriglevel-Items auf hohen Stufen klar schwächer.
 */
export function itemLevelScale(ilvl: number, level: number): number {
  if (level === Number.POSITIVE_INFINITY) {
    return 1;
  }
  if (!Number.isFinite(level) || level <= 0) {
    return 0;
  }
  const safeIlvl = Number.isFinite(ilvl) ? Math.max(0, ilvl) : 0;
  if (safeIlvl >= level) {
    return 1;
  }
  return (safeIlvl + ITEM_SCALE_OFFSET) / (level + ITEM_SCALE_OFFSET);
}

/**
 * Ungedeckelte Rohsumme der angelegten Werte (je Gegenstand × itemLevelScale(ilvl, Stufe)).
 * Blockchance wirkt nur, wenn tatsächlich ein Schild angelegt ist (dann zählen alle Block-Boni mit).
 */
export function bonusRawFromGear(items: readonly LootItem[], level: number): Record<BonusName, number> {
  const raw = {
    dmg: 0,
    life: 0,
    armor: 0,
    block: 0,
    cdr: 0,
    thorns: 0,
    gold: 0,
    critChance: 0,
    critDmg: 0,
    dodge: 0,
    hit: 0,
    magicFind: 0,
  } as Record<BonusName, number>;
  const hasShield = items.some((item) => item.slot === "schild");
  for (const item of items) {
    const keys = Object.keys(item.bonus ?? {});
    if (!countOk(item.quality, keys.length)) {
      continue;
    }
    const factor = itemLevelScale(item.ilvl, level);
    for (const key of keys) {
      if (key === "block" && !hasShield) {
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(raw, key)) {
        const value = item.bonus?.[key] ?? 0;
        raw[key as BonusName] += (Number.isFinite(value) ? value : 0) * factor;
      }
    }
  }
  return raw;
}

/**
 * Summe der angelegten Werte, je Gegenstand × itemLevelScale(ilvl, Stufe), danach der weiche Deckel.
 * Falsche Anzahl je Seltenheit wirkt nicht. Inaktive Schlüssel bleiben 0.
 */
export function bonusFromGear(items: readonly LootItem[], level: number): BonusTotals {
  return capBonus(bonusRawFromGear(items, level));
}

export function activeRawBonus(person: { events: readonly GameEvent[]; personId: PersonId; level: number }): Record<BonusName, number> {
  const equipped = Object.values(wornItems(person.events, person.personId, person.level)).filter((item) => item !== null);
  return bonusRawFromGear(equipped, person.level);
}

export function activeBonus(person: { events: readonly GameEvent[]; personId: PersonId; level: number }): BonusTotals {
  const equipped = Object.values(wornItems(person.events, person.personId, person.level)).filter((item) => item !== null);
  return bonusFromGear(equipped, person.level);
}

/** Aktive getragene Unique-Kennungen des Helden (dedupliziert, stufenunabhängig). */
export function activeUniqueIds(person: { events: readonly GameEvent[]; personId: PersonId; level: number }): readonly string[] {
  const ids = new Set<string>();
  for (const item of Object.values(wornItems(person.events, person.personId, person.level))) {
    if (item?.uniqueId !== undefined) {
      ids.add(item.uniqueId);
    }
  }
  return [...ids];
}

export function nordsternLootItem(level: number, nowMs: number): LootItem {
  return {
    itemId: newUlid(nowMs),
    slot: NORDSTERN_ITEM.slot,
    ilvl: Math.max(NORDSTERN_ITEM.ilvl, Math.min(99, level)),
    quality: NORDSTERN_ITEM.quality,
    uniqueId: NORDSTERN_UNIQUE_ID,
    bonus: { ...NORDSTERN_ITEM.bonus },
  };
}

export function missionLoot(input: {
  events: readonly GameEvent[];
  personId: string;
  day: string;
  stage: number;
  won: boolean;
  keyed: boolean;
  seed: number;
  nowMs: number;
  missionId?: string;
}): LootItem[] {
  if (
    input.missionId === WINTER_MISSION_ID ||
    input.missionId === WINTER_GIFT_MISSION_ID ||
    input.missionId === SILVESTER_ROCKET_MISSION_ID ||
    input.missionId === "ring-drop"
  ) {
    return [];
  }
  const personView = projectPerson(input.personId, input.events, input.day);
  const level = personView.level;
  const heroAttrs = heroStats(personView);
  const gearMf = activeBonus({ events: input.events, personId: input.personId, level }).magicFind;
  const compMf = activeCompanionCombat(input.events, input.personId, input.day, level)?.aura.magicFind ?? 0;
  const charmMf = activeCharmCombat(input.events, input.personId)?.aura.magicFind ?? 0;
  const skillLevels = activeEffectiveSkillLevels({ events: input.events, personId: input.personId, level });
  const passiveSlots = passiveLoadoutOf(input.events, input.personId, level);
  const magicFindPercent = totalMagicFindBonus(gearMf + compMf + charmMf, passiveSlots, skillLevels, heroAttrs);
  const dropIlvl = Math.max(1, monsterLevel(input.stage));
  const found = rollChest({
    won: input.won,
    keyed: input.keyed,
    boss: isAreaBoss(input.stage),
    magicFindPercent,
    level,
    ilvl: dropIlvl,
    seed: input.seed,
    nowMs: input.nowMs,
  });
  const picked = bossTrophy(input);
  const resolved =
    picked !== null && !("bossStage" in picked)
      ? { ...picked, ilvl: dropIlvl }
      : picked;
  return attachUnique(found, resolved, input.nowMs);
}

/** Seltene Grundchance je Schlüssel-Bosssieg (1 %), ohne Pity-Garantie. */
export const BOSS_TROPHY_CHANCE = 0.01;
/** Geringe Zufallschance (0,2 %) für Standard- & Welt-Uniques bei gewonnenen Schlüssel-Läufen, ohne Pity-Garantie. */
export const RANDOM_UNIQUE_CHANCE = 0.002;

/**
 * Unique-Fund bei gewonnenen Schlüssel-Läufen (ohne Pity-Garantie — reine Glücksfunde):
 * - Gebietsbosse (20/40/60...) werfen mit 1 % Chance ihre Signatur-Trophäe.
 * - Reguläre Missionsläufe haben zusätzlich 0,2 % Zufallschance auf noch nicht besessene
 *   Standard- oder Welt-Uniques (`ALL_STANDARD_UNIQUES`). Event-Uniques (z. B. Nordstern-Umhang) droppen hier nie.
 */
export function bossTrophy(input: {
  events: readonly GameEvent[];
  personId: string;
  stage: number;
  won: boolean;
  keyed: boolean;
  seed?: number;
  missionId?: string;
}): AnyUniqueItem | null {
  if (
    !input.won ||
    !input.keyed ||
    input.seed === undefined ||
    input.missionId === "welcome" ||
    input.missionId === "ring-drop" ||
    input.missionId?.startsWith("event-")
  ) {
    return null;
  }
  const ownedIds = new Set(
    inventory(input.events, input.personId).flatMap((item) => (item.uniqueId !== undefined ? [item.uniqueId] : [])),
  );
  for (const listing of activeMarketListings(input.events)) {
    if (listing.sellerId === input.personId && listing.item.uniqueId !== undefined) {
      ownedIds.add(listing.item.uniqueId);
    }
  }
  const bossItem = uniqueForStage(input.stage);
  if (bossItem !== undefined && !ownedIds.has(bossItem.uniqueId)) {
    const bossRoll = mulberry32(((input.seed ^ 0x9e3779b9) >>> 0))();
    if (bossRoll < BOSS_TROPHY_CHANCE) {
      return bossItem;
    }
  }
  const pool = ALL_STANDARD_UNIQUES.filter((item) => !ownedIds.has(item.uniqueId));
  if (pool.length === 0) {
    return null;
  }
  const rng = mulberry32(((input.seed ^ 0x517cc1b7) >>> 0));
  if (rng() < RANDOM_UNIQUE_CHANCE) {
    return pool[Math.floor(rng() * pool.length)] ?? pool[0] ?? null;
  }
  return null;
}

export function attachUnique(
  found: readonly LootItem[],
  trophy: Pick<AnyUniqueItem, "uniqueId" | "slot" | "ilvl" | "bonus"> | null,
  nowMs: number,
): LootItem[] {
  if (trophy === null) {
    return [...found];
  }
  const kept = found.length >= LOOT_CAP ? found.slice(0, LOOT_CAP - 1) : [...found];
  return [
    ...kept,
    {
      itemId: newUlid(nowMs),
      slot: trophy.slot,
      ilvl: trophy.ilvl,
      quality: 5,
      uniqueId: trophy.uniqueId,
      bonus: { ...trophy.bonus },
    },
  ];
}

/** Uniques aus der letzten Mission und getragene Schmuckstücke. Für die Belohnung. */
export function rewardUniques(events: readonly GameEvent[], personId: string, level: number): LootItem[] {
  const shown = new Map<string, LootItem>();
  const worn = wornItems(events, personId, level);
  for (const item of [worn.ring1, worn.ring2, worn.amulett]) {
    if (item?.uniqueId !== undefined) {
      shown.set(item.itemId, item);
    }
  }
  let loot: readonly LootItem[] = [];
  const missions = sortEventsByTime(
    events.filter(
      (event) =>
        event.personId === personId &&
        event.payload.type === "MissionCompleted" &&
        event.payload.missionId !== "welcome" &&
        event.payload.missionId !== "ring-drop",
    ),
  );
  const lastMission = missions[missions.length - 1];
  if (lastMission !== undefined && lastMission.payload.type === "MissionCompleted") {
    loot = lastMission.payload.loot;
  }
  for (const item of loot) {
    if (item.uniqueId !== undefined) {
      shown.set(item.itemId, presentUnique(item));
    }
  }
  return [...shown.values()];
}

function idleProgressBefore(
  events: readonly GameEvent[],
  personId: string,
  beforeMs: number,
): { readonly dryHours: number; readonly carryMs: number } {
  const personEvents = sortEventsByTime(eventsForPerson(events, personId));
  const idleLootCap = allowedIdleLootByEvent(personEvents);
  const spans: { from: number; to: number; id: string; hadLoot: boolean; rolledHours: number }[] = [];
  for (const event of personEvents) {
    if (event.payload.type !== "IdleCollected" || event.payload.rulesVersion !== 2) {
      continue;
    }
    const from = Date.parse(event.payload.fromTs);
    const to = Date.parse(event.payload.toTs);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to > beforeMs) {
      continue;
    }
    const allowance = idleLootCap.get(event.id);
    const allowed = allowance?.cap ?? 0;
    spans.push({
      from,
      to,
      id: event.id,
      hadLoot: allowed > 0 && event.payload.loot.length > 0,
      rolledHours: allowance?.rolledHours ?? 0,
    });
  }
  spans.sort((left, right) => left.from - right.from || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  let covered = Number.NEGATIVE_INFINITY;
  let carryMs = 0;
  let dry = 0;
  for (const span of spans) {
    if (covered > Number.NEGATIVE_INFINITY && span.from > covered + 1_000) {
      carryMs = 0;
    }
    const start = Math.max(span.from, covered);
    const uncoveredMs = Math.max(0, span.to - start);
    if (uncoveredMs > 0) {
      carryMs = (carryMs + uncoveredMs) % 3_600_000;
    }
    if (span.to > covered) {
      covered = span.to;
    }
    if (span.hadLoot) {
      dry = 0;
    } else {
      dry += span.rolledHours;
    }
  }
  if (covered > Number.NEGATIVE_INFINITY && beforeMs > covered + 1_000) {
    carryMs = 0;
  }
  return { dryHours: dry, carryMs };
}

/**
 * Zählt aufeinanderfolgende lootfreie Idle-Stunden vor `beforeMs` (inkl. unterstündigem Übertrag),
 * damit häufiges Abholen (z. B. alle 30–45 Min. oder 2×12h) weder Item-Rolls noch den 36h-Pity-Schutz verliert.
 */
export function idleDryHours(events: readonly GameEvent[], personId: string, beforeMs: number): number {
  return idleProgressBefore(events, personId, beforeMs).dryHours;
}

export function idleLootFor(input: {
  events: readonly GameEvent[];
  personId: PersonId;
  day: string;
  fromMs: number;
  toMs: number;
  stage: number;
}): LootItem[] {
  if (input.stage < 1) {
    return [];
  }
  const personView = projectPerson(input.personId, input.events, input.day);
  const level = personView.level;
  const heroAttrs = heroStats(personView);
  const gearMf = activeBonus({ events: input.events, personId: input.personId, level }).magicFind;
  const compMf = activeCompanionCombat(input.events, input.personId, input.day, level)?.aura.magicFind ?? 0;
  const charmMf = activeCharmCombat(input.events, input.personId)?.aura.magicFind ?? 0;
  const skillLevels = activeEffectiveSkillLevels({ events: input.events, personId: input.personId, level });
  const passiveSlots = passiveLoadoutOf(input.events, input.personId, level);
  const magicFindPercent = totalMagicFindBonus(gearMf + compMf + charmMf, passiveSlots, skillLevels, heroAttrs);
  const { dryHours, carryMs } = idleProgressBefore(input.events, input.personId, input.fromMs);
  return rollIdle({
    personId: input.personId,
    fromMs: input.fromMs - carryMs,
    toMs: input.toMs,
    level,
    ilvl: Math.max(1, monsterLevel(input.stage)),
    magicFindPercent,
    priorDryHours: dryHours,
  });
}

function blank(): Worn {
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
  };
}

function slotFits(kind: LootSlot, slot: EquipSlot): boolean {
  if (kind === "waffe") {
    return slot === "waffe" || slot === "nebenhand";
  }
  if (kind === "zweihand") {
    return slot === "waffe";
  }
  if (kind === "schild") {
    return slot === "nebenhand";
  }
  if (kind === "ring") {
    return slot === "ring1" || slot === "ring2";
  }
  return slot === kind;
}

function countOk(quality: number, count: number): boolean {
  if (quality === 0) {
    return count === 1;
  }
  if (quality === 1) {
    return count >= 2 && count <= 3;
  }
  if (quality === 2) {
    return count >= 2 && count <= 4;
  }
  if (quality === 3) {
    return count >= 2 && count <= 6;
  }
  if (quality === 4 || quality === 5) {
    return count >= 0 && count <= 6;
  }
  return false;
}
