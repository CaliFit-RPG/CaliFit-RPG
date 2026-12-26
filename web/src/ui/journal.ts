import { encodeExerciseAmount, instantString, newUlid, today, type Attribute, type CharmId, type Exercise, type GameEvent, type LookChoice, type MemberRole, type PersonId } from "../engine";
import type { EquipSlot, LootItem } from "../engine/types";
import type { SkillId } from "../game/skills";
import { welcomeItems } from "../game/drops";

/** Ereignisse nur über die Engine: ULID, Berliner Tag, Instant-Text. Keine eigene JSON-Form. */

export function exerciseEvent(input: {
  personId: PersonId;
  deviceId: string;
  exercise: Exercise;
  amount: number;
  localDate: string;
  nowMs: number;
}): GameEvent {
  const encoded = encodeExerciseAmount(input.exercise, input.amount);
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: input.localDate,
    schemaVersion: 1,
    payload:
      encoded.unit === "s"
        ? { type: "ExerciseLogged", exercise: input.exercise, amount: encoded.amount, unit: "s" }
        : { type: "ExerciseLogged", exercise: input.exercise, amount: encoded.amount },
  };
}

export function voidEvent(input: { personId: PersonId; deviceId: string; targetId: string; nowMs: number }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "EntryVoided", targetId: input.targetId },
  };
}

/** Menge ändern. Hängt ein Ereignis an, löscht das Ursprungsereignis nicht. */
export function correctEvent(input: {
  personId: PersonId;
  deviceId: string;
  targetId: string;
  amount: number;
  exercise?: Exercise;
  nowMs: number;
}): GameEvent {
  const encoded =
    input.exercise === "JOG" || !Number.isInteger(input.amount)
      ? encodeExerciseAmount("JOG", input.amount)
      : { amount: input.amount };
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload:
      encoded.unit === "s"
        ? { type: "EntryCorrected", targetId: input.targetId, amount: encoded.amount, unit: "s" }
        : { type: "EntryCorrected", targetId: input.targetId, amount: encoded.amount },
  };
}

export function lookEvent(input: { personId: PersonId; deviceId: string; choice: LookChoice; nowMs: number }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "LookChosen", ...input.choice },
  };
}

export function missionEvent(input: {
  personId: PersonId;
  deviceId: string;
  nowMs: number;
  stage: number;
  won: boolean;
  durationS: number;
  goldDelta: number;
  keyUsed: boolean;
  loot?: readonly LootItem[];
  missionId?: string;
}): GameEvent {
  const shared = {
    missionId: input.missionId ?? `w${input.stage}`,
    stage: input.stage,
    stars: 1 as const,
    durationS: input.durationS,
    rulesVersion: 2 as const,
    goldDelta: input.goldDelta,
    loot: input.loot ?? [],
  };
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: input.won ? { type: "MissionCompleted", ...shared, won: true, keyUsed: input.keyUsed } : { type: "MissionCompleted", ...shared, won: false },
  };
}

export function idleEvent(input: {
  personId: PersonId;
  deviceId: string;
  nowMs: number;
  toMs?: number;
  fromMs: number;
  goldDelta: number;
  loot?: readonly LootItem[];
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "IdleCollected",
      fromTs: instantString(input.fromMs),
      toTs: instantString(input.toMs ?? input.nowMs),
      rulesVersion: 2,
      goldDelta: input.goldDelta,
      materials: {},
      loot: input.loot ?? [],
    },
  };
}

export function welcomeEvent(input: { personId: PersonId; deviceId: string; nowMs: number }): GameEvent {
  return missionEvent({
    personId: input.personId,
    deviceId: input.deviceId,
    nowMs: input.nowMs,
    stage: 1,
    won: true,
    durationS: 1,
    goldDelta: 0,
    keyUsed: false,
    missionId: "welcome",
    loot: welcomeItems(input.personId, input.nowMs),
  });
}

export function itemSoldEvent(input: { personId: PersonId; deviceId: string; nowMs: number; itemId: string; tier: 1 | 2 | 3 | 4 | 5; stage: number }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "ItemSold", itemId: input.itemId, tier: input.tier, stage: input.stage },
  };
}

export function itemEvent(input: { personId: PersonId; deviceId: string; nowMs: number; itemId: string; slot: EquipSlot }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "ItemEquipped", itemId: input.itemId, slot: input.slot },
  };
}

export function itemUnequipEvent(input: { personId: PersonId; deviceId: string; nowMs: number; slot: EquipSlot }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "ItemUnequipped", slot: input.slot },
  };
}

export function itemUpgradedEvent(input: {
  personId: PersonId;
  deviceId: string;
  nowMs: number;
  itemId: string;
  kind: "level" | "rarity";
  ilvl: number;
  quality: 0 | 1 | 2 | 3 | 4 | 5;
  bonus: Readonly<Record<string, number>>;
  goldSpent: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "ItemUpgraded",
      itemId: input.itemId,
      kind: input.kind,
      ilvl: input.ilvl,
      quality: input.quality,
      bonus: { ...input.bonus },
      goldSpent: input.goldSpent,
    },
  };
}

export function chestBoughtEvent(input: {
  personId: PersonId;
  deviceId: string;
  nowMs: number;
  stage: number;
  goldSpent: number;
  loot: readonly LootItem[];
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "ChestBought",
      stage: input.stage,
      goldSpent: input.goldSpent,
      loot: [...input.loot],
    },
  };
}

export function marketListedEvent(input: {
  personId: PersonId;
  deviceId: string;
  nowMs: number;
  listingId?: string;
  item: LootItem;
  price: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "MarketListed",
      listingId: input.listingId ?? newUlid(input.nowMs + 1),
      item: { ...input.item, bonus: input.item.bonus ? { ...input.item.bonus } : {} },
      price: input.price,
    },
  };
}

export function marketUnlistedEvent(input: {
  personId: PersonId;
  deviceId: string;
  nowMs: number;
  listingId: string;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "MarketUnlisted",
      listingId: input.listingId,
    },
  };
}

export function marketBoughtEvent(input: {
  personId: PersonId;
  deviceId: string;
  nowMs: number;
  listingId: string;
  sellerId: PersonId;
  item: LootItem;
  price: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "MarketBought",
      listingId: input.listingId,
      sellerId: input.sellerId,
      item: { ...input.item, bonus: input.item.bonus ? { ...input.item.bonus } : {} },
      price: input.price,
    },
  };
}

export function marketSettledEvent(input: {
  personId: PersonId;
  deviceId: string;
  nowMs: number;
  listingId: string;
  buyerId: PersonId;
  price: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "MarketSettled",
      listingId: input.listingId,
      buyerId: input.buyerId,
      price: input.price,
    },
  };
}

export function areaEvent(input: { personId: PersonId; deviceId: string; nowMs: number; areaId: number }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "IdleAreaChosen", areaId: input.areaId },
  };
}

export function skillUnlockEvent(input: { personId: PersonId; deviceId: string; nowMs: number; skillId: SkillId; goldSpent: number }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "SkillUnlocked", skillId: input.skillId, goldSpent: input.goldSpent },
  };
}

export function skillUpgradeEvent(input: { personId: PersonId; deviceId: string; nowMs: number; skillId: SkillId; toLevel: number; goldSpent: number }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "SkillUpgraded", skillId: input.skillId, toLevel: input.toLevel, goldSpent: input.goldSpent },
  };
}

export function skillLoadoutEvent(input: { personId: PersonId; deviceId: string; nowMs: number; slots: readonly (SkillId | null)[] }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "SkillLoadoutChosen", slots: [...input.slots] },
  };
}

export function passiveLoadoutEvent(input: { personId: PersonId; deviceId: string; nowMs: number; slots: readonly (SkillId | null)[] }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "PassiveLoadoutChosen", slots: [...input.slots] },
  };
}

export function companionChosenEvent(input: { personId: PersonId; deviceId: string; nowMs: number; companionId: string | null }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "CompanionChosen", companionId: input.companionId },
  };
}

export function companionSkillUpgradedEvent(input: {
  personId: PersonId;
  deviceId: string;
  nowMs: number;
  companionId: string;
  skillId: string;
  toLevel: number;
  goldSpent: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "CompanionSkillUpgraded",
      companionId: input.companionId,
      skillId: input.skillId,
      toLevel: input.toLevel,
      goldSpent: input.goldSpent,
    },
  };
}

export function companionSkillSelectedEvent(input: {
  personId: PersonId;
  deviceId: string;
  nowMs: number;
  companionId: string;
  row: 1 | 2 | 3 | 4;
  skillId: string | null;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "CompanionSkillSelected",
      companionId: input.companionId,
      row: input.row,
      skillId: input.skillId,
    },
  };
}

export function pointEvent(input: { personId: PersonId; deviceId: string; attribute: Attribute; nowMs: number }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "PointAllocated", attribute: input.attribute },
  };
}

export function pointsResetEvent(input: { personId: PersonId; deviceId: string; nowMs: number; goldSpent?: number }): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: input.goldSpent !== undefined && input.goldSpent > 0 ? { type: "PointsReset", goldSpent: input.goldSpent } : { type: "PointsReset" },
  };
}

export function memberAddedEvent(input: {
  personId: PersonId;
  deviceId: string;
  memberId: string;
  name: string;
  role: MemberRole;
  nowMs: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "MemberAdded", memberId: input.memberId, name: input.name, role: input.role },
  };
}

export function memberUpdatedEvent(input: {
  personId: PersonId;
  deviceId: string;
  memberId: string;
  name: string;
  archived: boolean;
  nowMs: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: { type: "MemberUpdated", memberId: input.memberId, name: input.name, archived: input.archived },
  };
}

export function goalClaimedEvent(input: {
  personId: PersonId;
  deviceId: string;
  goalId: string;
  periodKey: string;
  goldDelta: number;
  keyDelta: 0 | 1 | 2 | 3;
  nowMs: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "GoalClaimed",
      goalId: input.goalId,
      periodKey: input.periodKey,
      goldDelta: input.goldDelta,
      keyDelta: input.keyDelta,
    },
  };
}

export function bossAttackedEvent(input: {
  personId: PersonId;
  deviceId: string;
  bossId: string;
  weekKey: string;
  damage: number;
  durationS: number;
  goldDelta: number;
  nowMs: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "BossAttacked",
      bossId: input.bossId,
      weekKey: input.weekKey,
      damage: Math.max(1, Math.round(input.damage)),
      durationS: Math.max(1, Math.round(input.durationS)),
      goldDelta: Math.max(0, Math.round(input.goldDelta)),
    },
  };
}

export function charmAwardedEvent(input: {
  personId: PersonId;
  deviceId: string;
  charmId: CharmId;
  source: string;
  year: number;
  nowMs: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "CharmAwarded",
      charmId: input.charmId,
      source: input.source,
      year: input.year,
    },
  };
}

export function charmEquippedEvent(input: {
  personId: PersonId;
  deviceId: string;
  charmId: CharmId | null;
  nowMs: number;
}): GameEvent {
  return {
    id: newUlid(input.nowMs),
    personId: input.personId,
    deviceId: input.deviceId,
    createdAt: instantString(input.nowMs),
    localDate: today({ now: () => input.nowMs }),
    schemaVersion: 1,
    payload: {
      type: "CharmEquipped",
      charmId: input.charmId,
    },
  };
}
