/** Stabile Typen der Spielregeln. W2 spricht diese Namen an. */

export const EXERCISE_ORDER = ["PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"] as const;
export type Exercise = (typeof EXERCISE_ORDER)[number];

export const ATTRIBUTE_ORDER = ["STR", "DEX", "DEF", "END"] as const;
export type Attribute = (typeof ATTRIBUTE_ORDER)[number];

export const FAMILY_IDS = ["Held1", "Held2", "Held3", "Held4"] as const;
export const MAX_MEMBERS = 12;
export type MemberRole = "admin" | "member";
export type Member = {
  readonly id: string;
  readonly name: string;
  readonly role: MemberRole;
  readonly archived: boolean;
};

/** Personen-Kennung: bestehende Namen oder dynamische Mitglieder-IDs (1–32 Zeichen). */
export type PersonId = string;
export const PERSON_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

export type ExerciseSpec = {
  /** Haupt-Eigenschaft. Die Verteilung steht in `ATTRIBUTE_WEIGHTS`. */
  readonly attribute: Attribute;
  readonly hundredthsPerUnit: number;
  readonly fullUnits: number;
  readonly halfUnits: number;
  readonly softMin: number;
  readonly softMax: number;
  readonly hardMax: number;
};

/** Gewichte in Hundertsteln: 100 = 1,0. Summe je Übung ist 100. */
export type AttributeWeights = { readonly [A in Attribute]: number };

export const EXERCISES: { readonly [E in Exercise]: ExerciseSpec } = {
  PUSHUP: {
    attribute: "STR",
    hundredthsPerUnit: 200,
    fullUnits: 100,
    halfUnits: 100,
    softMin: 1,
    softMax: 120,
    hardMax: 300,
  },
  SQUAT: {
    attribute: "DEX",
    hundredthsPerUnit: 150,
    fullUnits: 100,
    halfUnits: 100,
    softMin: 1,
    softMax: 200,
    hardMax: 500,
  },
  SITUP: {
    attribute: "DEF",
    hundredthsPerUnit: 150,
    fullUnits: 100,
    halfUnits: 100,
    softMin: 1,
    softMax: 200,
    hardMax: 500,
  },
  PLANK: {
    attribute: "END",
    hundredthsPerUnit: 75,
    fullUnits: 180,
    halfUnits: 180,
    softMin: 5,
    softMax: 300,
    hardMax: 600,
  },
  JOG: {
    attribute: "END",
    hundredthsPerUnit: 600,
    fullUnits: 60,
    halfUnits: 60,
    softMin: 1,
    softMax: 120,
    hardMax: 300,
  },
};

export const ATTRIBUTE_WEIGHTS: { readonly [E in Exercise]: AttributeWeights } = {
  PUSHUP: { STR: 100, DEX: 0, DEF: 0, END: 0 },
  SQUAT: { STR: 0, DEX: 80, DEF: 0, END: 20 },
  SITUP: { STR: 0, DEX: 0, DEF: 100, END: 0 },
  PLANK: { STR: 25, DEX: 25, DEF: 25, END: 25 },
  JOG: { STR: 0, DEX: 0, DEF: 0, END: 100 },
};

export type Sex = "m" | "w";

/** Nur Paletten-Indizes. Keine freien Farben, kein Klarname. */
export type LookChoice = {
  readonly sex: Sex;
  readonly hair: number;
  readonly hairColor: number;
  readonly eyeColor: number;
  readonly top: number;
  readonly pants: number;
  readonly shoes: number;
};

export const CHARM_IDS = ["kleeblatt", "rakete", "krone", "schildkroete", "hufeisen", "stern"] as const;
export type CharmId = (typeof CHARM_IDS)[number];

export const LOOT_SLOTS = ["waffe", "zweihand", "schild", "umhang", "ruestung", "beine", "schuhe", "handschuhe", "ring", "amulett"] as const;
export type LootSlot = (typeof LOOT_SLOTS)[number];

export const EQUIP_SLOTS = ["waffe", "nebenhand", "umhang", "ruestung", "beine", "schuhe", "handschuhe", "ring1", "ring2", "amulett"] as const;
export type EquipSlot = (typeof EQUIP_SLOTS)[number];

export type LootItem = {
  readonly itemId: string;
  readonly slot: LootSlot;
  readonly ilvl: number;
  readonly quality: 0 | 1 | 2 | 3 | 4 | 5;
  readonly bonus?: Readonly<Record<string, number>>;
  readonly uniqueId?: string;
};

type MissionFields = {
  readonly missionId: string;
  readonly stage: number;
  readonly stars: 1;
  readonly durationS: number;
  readonly rulesVersion: 1 | 2;
  readonly goldDelta: number;
  readonly loot: readonly LootItem[];
};

export type Payload =
  | { readonly type: "ExerciseLogged"; readonly exercise: Exercise; readonly amount: number; readonly unit?: "s" }
  | { readonly type: "EntryVoided"; readonly targetId: string }
  | { readonly type: "EntryCorrected"; readonly targetId: string; readonly amount: number; readonly unit?: "s" }
  | { readonly type: "PointAllocated"; readonly attribute: Attribute }
  | { readonly type: "PointsReset"; readonly goldSpent?: number }
  | ({ readonly type: "LookChosen" } & LookChoice)
  | (MissionFields & { readonly type: "MissionCompleted"; readonly won: true; readonly keyUsed: boolean })
  | (MissionFields & { readonly type: "MissionCompleted"; readonly won: false })
  | {
      readonly type: "IdleCollected";
      readonly fromTs: string;
      readonly toTs: string;
      readonly rulesVersion: 1;
      readonly goldDelta: number;
      readonly materials: Readonly<Record<string, number>>;
    }
  | {
      readonly type: "IdleCollected";
      readonly fromTs: string;
      readonly toTs: string;
      readonly rulesVersion: 2;
      readonly goldDelta: number;
      readonly materials: Readonly<Record<string, number>>;
      readonly loot: readonly LootItem[];
    }
  | { readonly type: "IdleAreaChosen"; readonly areaId: number }
  | { readonly type: "ItemEquipped"; readonly itemId: string; readonly slot: EquipSlot }
  | { readonly type: "ItemUnequipped"; readonly slot: EquipSlot }
  | { readonly type: "ItemSold"; readonly itemId: string; readonly tier: 1 | 2 | 3 | 4 | 5; readonly stage: number }
  | {
      readonly type: "ItemUpgraded";
      readonly itemId: string;
      readonly kind: "level" | "rarity";
      readonly ilvl: number;
      readonly quality: 0 | 1 | 2 | 3 | 4 | 5;
      readonly bonus: Readonly<Record<string, number>>;
      readonly goldSpent: number;
    }
  | {
      readonly type: "ChestBought";
      readonly stage: number;
      readonly goldSpent: number;
      readonly loot: readonly LootItem[];
    }
  | {
      readonly type: "MarketListed";
      readonly listingId: string;
      readonly item: LootItem;
      readonly price: number;
    }
  | { readonly type: "MarketUnlisted"; readonly listingId: string }
  | {
      readonly type: "MarketBought";
      readonly listingId: string;
      readonly sellerId: PersonId;
      readonly item: LootItem;
      readonly price: number;
    }
  | {
      readonly type: "MarketSettled";
      readonly listingId: string;
      readonly buyerId: PersonId;
      readonly price: number;
    }
  | { readonly type: "SkillUnlocked"; readonly skillId: string; readonly goldSpent: number }
  | { readonly type: "SkillUpgraded"; readonly skillId: string; readonly toLevel: number; readonly goldSpent: number }
  | { readonly type: "SkillLoadoutChosen"; readonly slots: readonly (string | null)[] }
  | { readonly type: "PassiveLoadoutChosen"; readonly slots: readonly (string | null)[] }
  | { readonly type: "CompanionChosen"; readonly companionId: string | null }
  | { readonly type: "CompanionSkillUpgraded"; readonly companionId: string; readonly skillId: string; readonly toLevel: number; readonly goldSpent: number }
  | { readonly type: "CompanionSkillSelected"; readonly companionId: string; readonly row: 1 | 2 | 3 | 4; readonly skillId: string | null }
  | { readonly type: "CharmAwarded"; readonly charmId: CharmId; readonly source: string; readonly year: number }
  | { readonly type: "CharmEquipped"; readonly charmId: CharmId | null }
  | { readonly type: "MemberAdded"; readonly memberId: string; readonly name: string; readonly role: MemberRole }
  | { readonly type: "MemberUpdated"; readonly memberId: string; readonly name: string; readonly archived: boolean }
  | { readonly type: "GoalClaimed"; readonly goalId: string; readonly periodKey: string; readonly goldDelta: number; readonly keyDelta: 0 | 1 | 2 | 3 }
  | {
      readonly type: "BossAttacked";
      readonly bossId: string;
      readonly weekKey: string;
      readonly damage: number;
      readonly durationS: number;
      readonly goldDelta: number;
    };

/** Ein Ereignis. `createdAt` ist ein Instant-Text wie in Kotlin (`Instant.toString`). */
export type GameEvent = {
  readonly id: string;
  readonly personId: string;
  readonly deviceId: string;
  readonly createdAt: string;
  readonly localDate: string;
  readonly schemaVersion: number;
  readonly payload: Payload;
};

export type SeriesState = {
  readonly bonus: number;
  readonly weeksInRow: number;
  readonly shields: number;
  readonly strike: boolean;
};

export type AttributeScore = {
  readonly base: number;
  readonly form: number;
  readonly points: number;
  readonly total: number;
  readonly formStorage: number;
};

/** Projektion einer Person am Stichtag. XP in Zehntel. */
export type CharacterView = {
  readonly lifetimeTenths: number;
  readonly level: number;
  readonly series: SeriesState;
  readonly poolTenths: number;
  readonly attributes: { readonly [A in Attribute]: AttributeScore };
  readonly lifePoints: number;
  readonly armor: number;
  readonly attack: number;
  readonly damage: number;
};

export type ExerciseRecord = {
  readonly bestDay: number;
  readonly bestWeek: number;
};

/** Zeitraum-XP in Zehnteln. `day` ist der Stichtag, `week` die Kalenderwoche Mo–So, `all` die Lebenszeit. */
export type PeriodTenths = {
  readonly day: number;
  readonly week: number;
  readonly month: number;
  readonly year: number;
  readonly all: number;
};

/** Eine Zeile der Bestenliste. Die Oberfläche rechnet nicht nach. */
export type BoardLine = {
  readonly level: number;
  readonly lifetimeTenths: number;
  readonly weekTenths: number;
  readonly periods: PeriodTenths;
  /** Anzahl aktiver Trainingstage je Zeitraum (Woche/Monat/Jahr/Gesamt) für fairen Familienvergleich. */
  readonly activeDays: PeriodTenths;
  /** Mo–So der laufenden Woche, Index 0 = Montag. Tage nach dem Stichtag sind 0. */
  readonly dayTenths: readonly [number, number, number, number, number, number, number];
  readonly weeksInRow: number;
  readonly longestWeeks: number;
  readonly resting: boolean;
  readonly records: { readonly [E in Exercise]: ExerciseRecord };
};

/** Differenz einer hypothetischen Buchung gegen die Projektion am Stichtag. */
export type ExercisePreview = {
  readonly xpTenths: number;
  readonly levelBefore: number;
  readonly levelAfter: number;
  readonly attributeDeltas: { readonly [A in Attribute]: number };
};

export type PersonProjection = {
  readonly view: CharacterView;
  readonly board: BoardLine;
  /** Letztes LookChosen, sonst null und die Standard-Optik. */
  readonly look: LookChoice | null;
};

export type FamilyProjection = { readonly [personId: string]: PersonProjection };

export function isFamilyId(value: string): value is PersonId {
  return PERSON_ID_PATTERN.test(value);
}

export function isExercise(value: string): value is Exercise {
  return (EXERCISE_ORDER as readonly string[]).includes(value);
}

export function isAttribute(value: string): value is Attribute {
  return (ATTRIBUTE_ORDER as readonly string[]).includes(value);
}
