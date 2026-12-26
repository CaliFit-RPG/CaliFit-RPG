import type { GameEvent, PersonId } from "../engine";
import { eventsForPerson } from "../engine/memo";
import { isAreaBoss } from "./areas";
import { SILVESTER_ROCKET_MISSION_ID } from "./events-constants";
import { inventory } from "./worn";

export const SEELENFINDER_UNIQUE_ID = "seelenfinder";
export const SEELENFINDER_MAX_CHARGES = 100;
export const SEELENFINDER_MF_BONUS = 50;
export const RING_DROP_MISSION_ID = "ring-drop";

export function ringChargesMetaKey(personId: PersonId): string {
  return `seelenfinderCharges:${personId}`;
}

export type RingChargesRecord = {
  readonly charges: number;
  readonly afterDropId: string | null;
  readonly itemId: string | null;
};

export function formatRingChargesMeta(charges: number, afterDropId: string | null, itemId?: string | null): string {
  const clamped = Math.max(0, Math.min(SEELENFINDER_MAX_CHARGES, Math.floor(charges)));
  const drop = afterDropId !== null && afterDropId.length > 0 ? afterDropId : "";
  const item = itemId !== null && itemId !== undefined && itemId.length > 0 ? itemId : "";
  if (item.length > 0) {
    return `${clamped}|${drop}|${item}`;
  }
  return drop.length > 0 ? `${clamped}|${drop}` : String(clamped);
}

export function parseRingChargesRecord(raw: string | null | undefined): RingChargesRecord | null {
  if (raw === null || raw === undefined || raw.trim().length === 0) {
    return null;
  }
  const parts = raw.trim().split("|");
  const numPart = parts[0] ?? "";
  const dropPart = (parts[1] ?? "").trim();
  const itemPart = (parts[2] ?? "").trim();
  const n = Number(numPart);
  if (!Number.isFinite(n)) {
    return null;
  }
  return {
    charges: Math.max(0, Math.min(SEELENFINDER_MAX_CHARGES, Math.floor(n))),
    afterDropId: dropPart.length > 0 ? dropPart : null,
    itemId: itemPart.length > 0 ? itemPart : null,
  };
}

export function parseRingChargesMeta(raw: string | null | undefined): number | null {
  return parseRingChargesRecord(raw)?.charges ?? null;
}

function compareTimeId(a: GameEvent, b: GameEvent): number {
  const lt = Date.parse(a.createdAt);
  const rt = Date.parse(b.createdAt);
  if (Number.isFinite(lt) && Number.isFinite(rt) && lt !== rt) {
    return lt - rt;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Liefert die ID des jüngsten synchronisierten `ring-drop`-Ereignisses dieser Person (oder `null`). */
export function lastRingDropId(events: readonly GameEvent[], personId: PersonId): string | null {
  const drops = eventsForPerson(events, personId)
    .filter((ev) => ev.payload.type === "MissionCompleted" && ev.payload.missionId === RING_DROP_MISSION_ID)
    .sort(compareTimeId);
  const latest = drops[drops.length - 1];
  return latest ? latest.id : null;
}

/** Rekonstruiert die ungefähre Seelenfinder-Ladung rein aus dem synchronisierten Ereignisprotokoll (Multi-Device-Fallback). */
export function ringChargesFromEvents(events: readonly GameEvent[], personId: PersonId): number {
  const currentOwned = inventory(events, personId).find((item) => item.uniqueId === SEELENFINDER_UNIQUE_ID);
  if (!currentOwned) {
    return 0;
  }
  const sorted = [...eventsForPerson(events, personId)].sort(compareTimeId);
  const ownedRingIds = new Set<string>();
  const listedRingIds = new Map<string, string>();
  let ring1: string | null = null;
  let ring2: string | null = null;
  let charges = 0;

  const grantRing = (itemId: string) => {
    if (ownedRingIds.has(itemId)) {
      return;
    }
    if (ownedRingIds.size === 0) {
      charges = 0;
    }
    ownedRingIds.add(itemId);
  };

  for (const ev of sorted) {
    const p = ev.payload;
    if (p.type === "MissionCompleted" || p.type === "ChestBought" || p.type === "IdleCollected") {
      if ("loot" in p) {
        for (const item of p.loot) {
          if (item.uniqueId === SEELENFINDER_UNIQUE_ID) {
            grantRing(item.itemId);
          }
        }
      }
      if (p.type !== "MissionCompleted") {
        continue;
      }
    }
    if (p.type === "MarketBought") {
      if (p.item.uniqueId === SEELENFINDER_UNIQUE_ID) {
        grantRing(p.item.itemId);
      }
      continue;
    }
    if (p.type === "MarketListed") {
      if (p.item.uniqueId === SEELENFINDER_UNIQUE_ID && ring1 !== p.item.itemId && ring2 !== p.item.itemId) {
        ownedRingIds.delete(p.item.itemId);
        listedRingIds.set(p.listingId, p.item.itemId);
        if (ownedRingIds.size === 0) {
          charges = 0;
        }
      }
      continue;
    }
    if (p.type === "MarketUnlisted") {
      const restored = listedRingIds.get(p.listingId);
      if (restored !== undefined) {
        listedRingIds.delete(p.listingId);
        grantRing(restored);
      }
      continue;
    }
    if (p.type === "ItemSold") {
      if (ownedRingIds.has(p.itemId) && ring1 !== p.itemId && ring2 !== p.itemId) {
        ownedRingIds.delete(p.itemId);
        if (ownedRingIds.size === 0) {
          charges = 0;
        }
      }
      continue;
    }
    if (p.type === "ItemEquipped") {
      const heldId = ownedRingIds.has(p.itemId) ? p.itemId : null;
      if (p.slot === "ring1") {
        ring1 = heldId;
        if (ring2 === ring1 && ring1 !== null) ring2 = null;
      } else if (p.slot === "ring2") {
        ring2 = heldId;
        if (ring1 === ring2 && ring2 !== null) ring1 = null;
      }
      continue;
    }
    if (p.type === "ItemUnequipped") {
      if (p.slot === "ring1") ring1 = null;
      if (p.slot === "ring2") ring2 = null;
      continue;
    }
    if (p.type === "MissionCompleted") {
      if (
        p.missionId === "welcome" ||
        p.missionId === "event-fboss-loot" ||
        p.missionId === "event-winter-gabe" ||
        p.missionId === SILVESTER_ROCKET_MISSION_ID
      ) {
        continue;
      }
      if (p.missionId === RING_DROP_MISSION_ID) {
        charges = 0;
        continue;
      }
      const wearing = ring1 !== null || ring2 !== null;
      if (!wearing) continue;
      const kills = p.missionId.startsWith("event-") ? (p.won ? 5 : 2) : p.won ? 9 : isAreaBoss(p.stage) ? 3 : 4;
      charges = Math.min(SEELENFINDER_MAX_CHARGES, charges + kills);
    }
  }
  return charges;
}

/** Exakte lokale Zählung aus `meta`, sofern Person denselben `seelenfinder` besitzt und `afterDropId` zum jüngsten `ring-drop` passt. */
export function effectiveRingCharges(
  events: readonly GameEvent[],
  personId: PersonId,
  metaRaw: string | null | undefined,
): number {
  const ownedRing = inventory(events, personId).find((item) => item.uniqueId === SEELENFINDER_UNIQUE_ID);
  if (!ownedRing) {
    return 0;
  }
  const record = parseRingChargesRecord(metaRaw);
  const latestDropId = lastRingDropId(events, personId);
  if (
    record !== null &&
    record.afterDropId === latestDropId &&
    (record.itemId === null || record.itemId === ownedRing.itemId)
  ) {
    return record.charges;
  }
  return ringChargesFromEvents(events, personId);
}
