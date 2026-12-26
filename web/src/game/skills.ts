import type { GameEvent } from "../engine";
import { eventsForPerson, memoFrozen } from "../engine/memo";
import { goldCap } from "./hero";

/**
 * 40 aktive Kampffähigkeiten in 5 Stufen bis Level 50 (je 8 · 2× je Hauptattribut), vier Plätze, Level 1–10.
 * 20 passive Fähigkeiten im eigenen Passiv-Baum (je 4 · 1× je Hauptattribut), 2 Plätze (Platz 2 ab St. 18).
 */

export type ActiveSkillId =
  | "charge"
  | "breath"
  | "spurt"
  | "standfest"
  | "wirbel"
  | "wachschild"
  | "lebensquell"
  | "mutsprung"
  | "lichtfunke"
  | "wuchthieb"
  | "kraftschub"
  | "schleichen"
  | "felsblick"
  | "flinkstich"
  | "donnerschlag"
  | "heilnebel"
  | "ruhepol"
  | "scharfblick"
  | "spaltklinge"
  | "klingensturm"
  | "dornenschild"
  | "schildstoss"
  | "kampfrausch"
  | "kraftwelle"
  | "giftklinge"
  | "blutdurst"
  | "erdbeben"
  | "schattenhieb"
  | "brechhieb"
  | "frostpanzer"
  | "spiegelwall"
  | "seelenfeuer"
  | "sternenkomet"
  | "schattenzwilling"
  | "titanenbollwerk"
  | "berserkerzorn"
  | "zeitklinge"
  | "aegislicht"
  | "sonnensturm"
  | "weltenbaum";

export type PassiveSkillId =
  | "kraftader"
  | "flinkfuss"
  | "eisenhaut"
  | "lebensfunke"
  | "wuchtfluss"
  | "adlerauge"
  | "schildwacht"
  | "glueckspfad"
  | "schmetterkraft"
  | "reflexblick"
  | "dornenhaut"
  | "zweiteratem"
  | "goldregen"
  | "windgeist"
  | "notfunke"
  | "quellherz"
  | "titanenkraft"
  | "klingentanz"
  | "bollwerkhaut"
  | "phoenixherz";

export type SkillId = ActiveSkillId | PassiveSkillId;

export type SkillKind = "active" | "passive";
export type SkillTier = 1 | 2 | 3 | 4 | 5;

export type SkillTierMeta = {
  readonly tier: SkillTier;
  readonly name: string;
  readonly minLevel: number;
  readonly minPrevOwned: number;
  readonly baseUpgradeGold: number;
};

export const SKILL_TIERS: Record<SkillTier, SkillTierMeta> = {
  1: { tier: 1, name: "Lehrling", minLevel: 1, minPrevOwned: 0, baseUpgradeGold: 250 },
  2: { tier: 2, name: "Geselle", minLevel: 8, minPrevOwned: 2, baseUpgradeGold: 580 },
  3: { tier: 3, name: "Veteran", minLevel: 18, minPrevOwned: 2, baseUpgradeGold: 1250 },
  4: { tier: 4, name: "Meister", minLevel: 32, minPrevOwned: 2, baseUpgradeGold: 2400 },
  5: { tier: 5, name: "Legende", minLevel: 50, minPrevOwned: 2, baseUpgradeGold: 4200 },
};

export const MAX_SKILL_LEVEL = 10;
export const MAX_EFFECTIVE_SKILL_LEVEL = 13;
export const PASSIVE_SLOT_COUNT = 2;
export const PASSIVE_SLOT2_LEVEL = 18;

export type SkillDef = {
  readonly id: SkillId;
  readonly name: string;
  readonly kind: SkillKind;
  readonly tier: SkillTier;
  readonly gold: number;
  readonly cdS: number | null;
  readonly ownedByDefault: boolean;
  readonly oncePerMission?: boolean;
  readonly styleHint: "STR" | "DEX" | "DEF" | "END";
};

export const SKILL_ID = /^[a-z][a-zA-Z0-9]{1,23}$/;

export const ACTIVE_SKILLS: readonly SkillDef[] = [
  // Stufe 1 · Lehrling (Ab St. 1): 2× STR, 2× DEX, 2× DEF, 2× END
  { id: "charge", name: "Ansturm", kind: "active", tier: 1, gold: 0, cdS: 6, ownedByDefault: true, styleHint: "STR" },
  { id: "breath", name: "Heilung", kind: "active", tier: 1, gold: 0, cdS: 12, ownedByDefault: true, styleHint: "END" },
  { id: "spurt", name: "Spurt", kind: "active", tier: 1, gold: 350, cdS: 10, ownedByDefault: false, styleHint: "DEX" },
  { id: "standfest", name: "Standfest", kind: "active", tier: 1, gold: 450, cdS: 14, ownedByDefault: false, styleHint: "DEF" },
  { id: "wirbel", name: "Wirbel", kind: "active", tier: 1, gold: 500, cdS: 8, ownedByDefault: false, styleHint: "DEX" },
  { id: "wachschild", name: "Wachschild", kind: "active", tier: 1, gold: 600, cdS: 11, ownedByDefault: false, styleHint: "DEF" },
  { id: "lebensquell", name: "Lebensquell", kind: "active", tier: 1, gold: 700, cdS: 14, ownedByDefault: false, styleHint: "END" },
  { id: "mutsprung", name: "Mutsprung", kind: "active", tier: 1, gold: 750, cdS: 12, ownedByDefault: false, styleHint: "STR" },
  // Stufe 2 · Geselle (Ab St. 8): 2× STR, 2× DEX, 2× DEF, 2× END
  { id: "lichtfunke", name: "Lichtfunke", kind: "active", tier: 2, gold: 1100, cdS: 9, ownedByDefault: false, styleHint: "DEF" },
  { id: "wuchthieb", name: "Wuchthieb", kind: "active", tier: 2, gold: 1300, cdS: 8, ownedByDefault: false, styleHint: "STR" },
  { id: "kraftschub", name: "Kraftschub", kind: "active", tier: 2, gold: 1400, cdS: 11, ownedByDefault: false, styleHint: "END" },
  { id: "schleichen", name: "Vorbeischleichen", kind: "active", tier: 2, gold: 1600, cdS: null, ownedByDefault: false, oncePerMission: true, styleHint: "DEX" },
  { id: "felsblick", name: "Felsblick", kind: "active", tier: 2, gold: 1800, cdS: 16, ownedByDefault: false, styleHint: "DEF" },
  { id: "flinkstich", name: "Flinkstich", kind: "active", tier: 2, gold: 1950, cdS: 7, ownedByDefault: false, styleHint: "DEX" },
  { id: "donnerschlag", name: "Donnerschlag", kind: "active", tier: 2, gold: 2100, cdS: 10, ownedByDefault: false, styleHint: "STR" },
  { id: "heilnebel", name: "Heilnebel", kind: "active", tier: 2, gold: 2200, cdS: 14, ownedByDefault: false, styleHint: "END" },
  // Stufe 3 · Veteran (Ab St. 18): 2× STR, 2× DEX, 2× DEF, 2× END
  { id: "ruhepol", name: "Ruhepol", kind: "active", tier: 3, gold: 3000, cdS: 17, ownedByDefault: false, styleHint: "END" },
  { id: "scharfblick", name: "Scharfblick", kind: "active", tier: 3, gold: 3300, cdS: 11, ownedByDefault: false, styleHint: "DEX" },
  { id: "spaltklinge", name: "Spaltklinge", kind: "active", tier: 3, gold: 3600, cdS: 9, ownedByDefault: false, styleHint: "STR" },
  { id: "klingensturm", name: "Klingensturm", kind: "active", tier: 3, gold: 3900, cdS: 10, ownedByDefault: false, styleHint: "DEX" },
  { id: "dornenschild", name: "Dornenschild", kind: "active", tier: 3, gold: 4200, cdS: 14, ownedByDefault: false, styleHint: "DEF" },
  { id: "schildstoss", name: "Schildstoß", kind: "active", tier: 3, gold: 4500, cdS: 11, ownedByDefault: false, styleHint: "DEF" },
  { id: "kampfrausch", name: "Kampfrausch", kind: "active", tier: 3, gold: 4800, cdS: 12, ownedByDefault: false, styleHint: "STR" },
  { id: "kraftwelle", name: "Lebenswelle", kind: "active", tier: 3, gold: 5100, cdS: 13, ownedByDefault: false, styleHint: "END" },
  // Stufe 4 · Meister (Ab St. 32): 2× STR, 2× DEX, 2× DEF, 2× END
  { id: "giftklinge", name: "Giftklinge", kind: "active", tier: 4, gold: 6500, cdS: 9, ownedByDefault: false, styleHint: "DEX" },
  { id: "blutdurst", name: "Blutdurst", kind: "active", tier: 4, gold: 7000, cdS: 15, ownedByDefault: false, styleHint: "END" },
  { id: "erdbeben", name: "Erdbeben", kind: "active", tier: 4, gold: 7500, cdS: 11, ownedByDefault: false, styleHint: "STR" },
  { id: "schattenhieb", name: "Schattenhieb", kind: "active", tier: 4, gold: 8000, cdS: 10, ownedByDefault: false, styleHint: "DEX" },
  { id: "brechhieb", name: "Brechhieb", kind: "active", tier: 4, gold: 8500, cdS: 10, ownedByDefault: false, styleHint: "STR" },
  { id: "frostpanzer", name: "Frostpanzer", kind: "active", tier: 4, gold: 9000, cdS: 14, ownedByDefault: false, styleHint: "DEF" },
  { id: "spiegelwall", name: "Spiegelwall", kind: "active", tier: 4, gold: 9500, cdS: 15, ownedByDefault: false, styleHint: "DEF" },
  { id: "seelenfeuer", name: "Seelenfeuer", kind: "active", tier: 4, gold: 10000, cdS: 14, ownedByDefault: false, styleHint: "END" },
  // Stufe 5 · Legende (Ab St. 50): 2× STR, 2× DEX, 2× DEF, 2× END
  { id: "sternenkomet", name: "Sternen-Komet", kind: "active", tier: 5, gold: 14000, cdS: 11, ownedByDefault: false, styleHint: "STR" },
  { id: "schattenzwilling", name: "Schatten-Zwilling", kind: "active", tier: 5, gold: 15000, cdS: 12, ownedByDefault: false, styleHint: "DEX" },
  { id: "titanenbollwerk", name: "Titanen-Bollwerk", kind: "active", tier: 5, gold: 16000, cdS: 16, ownedByDefault: false, styleHint: "DEF" },
  { id: "berserkerzorn", name: "Berserker-Zorn", kind: "active", tier: 5, gold: 17000, cdS: 13, ownedByDefault: false, styleHint: "STR" },
  { id: "zeitklinge", name: "Zeitklinge", kind: "active", tier: 5, gold: 18000, cdS: 13, ownedByDefault: false, styleHint: "DEX" },
  { id: "aegislicht", name: "Aegis-Licht", kind: "active", tier: 5, gold: 19000, cdS: 16, ownedByDefault: false, styleHint: "DEF" },
  { id: "sonnensturm", name: "Sonnensturm", kind: "active", tier: 5, gold: 20000, cdS: 14, ownedByDefault: false, styleHint: "END" },
  { id: "weltenbaum", name: "Weltenbaum", kind: "active", tier: 5, gold: 22000, cdS: 18, ownedByDefault: false, styleHint: "END" },
];

export const PASSIVE_SKILLS: readonly SkillDef[] = [
  // Stufe 1 · Lehrling (Ab St. 1): 1× STR, 1× DEX, 1× DEF, 1× END
  { id: "kraftader", name: "Kraftader", kind: "passive", tier: 1, gold: 500, cdS: null, ownedByDefault: false, styleHint: "STR" },
  { id: "flinkfuss", name: "Flinkfuß", kind: "passive", tier: 1, gold: 500, cdS: null, ownedByDefault: false, styleHint: "DEX" },
  { id: "eisenhaut", name: "Eisenhaut", kind: "passive", tier: 1, gold: 600, cdS: null, ownedByDefault: false, styleHint: "DEF" },
  { id: "lebensfunke", name: "Lebensfunke", kind: "passive", tier: 1, gold: 550, cdS: null, ownedByDefault: false, styleHint: "END" },
  // Stufe 2 · Geselle (Ab St. 8): 1× STR, 1× DEX, 1× DEF, 1× END
  { id: "wuchtfluss", name: "Wuchtfluss", kind: "passive", tier: 2, gold: 1600, cdS: null, ownedByDefault: false, styleHint: "STR" },
  { id: "adlerauge", name: "Adlerauge", kind: "passive", tier: 2, gold: 1600, cdS: null, ownedByDefault: false, styleHint: "DEX" },
  { id: "schildwacht", name: "Schildwacht", kind: "passive", tier: 2, gold: 1700, cdS: null, ownedByDefault: false, styleHint: "DEF" },
  { id: "glueckspfad", name: "Glückspfad", kind: "passive", tier: 2, gold: 1400, cdS: null, ownedByDefault: false, styleHint: "END" },
  // Stufe 3 · Veteran (Ab St. 18): 1× STR, 1× DEX, 1× DEF, 1× END
  { id: "schmetterkraft", name: "Schmetterkraft", kind: "passive", tier: 3, gold: 3800, cdS: null, ownedByDefault: false, styleHint: "STR" },
  { id: "reflexblick", name: "Reflexblick", kind: "passive", tier: 3, gold: 3800, cdS: null, ownedByDefault: false, styleHint: "DEX" },
  { id: "dornenhaut", name: "Dornenhaut", kind: "passive", tier: 3, gold: 4000, cdS: null, ownedByDefault: false, styleHint: "DEF" },
  { id: "zweiteratem", name: "Zweiter Atem", kind: "passive", tier: 3, gold: 2200, cdS: null, ownedByDefault: false, styleHint: "END" },
  // Stufe 4 · Meister (Ab St. 32): 1× STR, 1× DEX, 1× DEF, 1× END
  { id: "goldregen", name: "Kriegsbeute", kind: "passive", tier: 4, gold: 8500, cdS: null, ownedByDefault: false, styleHint: "STR" },
  { id: "windgeist", name: "Windgeist", kind: "passive", tier: 4, gold: 8500, cdS: null, ownedByDefault: false, styleHint: "DEX" },
  { id: "notfunke", name: "Notfunke", kind: "passive", tier: 4, gold: 9500, cdS: null, ownedByDefault: false, styleHint: "DEF" },
  { id: "quellherz", name: "Quellherz", kind: "passive", tier: 4, gold: 9000, cdS: null, ownedByDefault: false, styleHint: "END" },
  // Stufe 5 · Legende (Ab St. 50): 1× STR, 1× DEX, 1× DEF, 1× END
  { id: "titanenkraft", name: "Titanenkraft", kind: "passive", tier: 5, gold: 17000, cdS: null, ownedByDefault: false, styleHint: "STR" },
  { id: "klingentanz", name: "Klingentanz", kind: "passive", tier: 5, gold: 17500, cdS: null, ownedByDefault: false, styleHint: "DEX" },
  { id: "bollwerkhaut", name: "Bollwerkhaut", kind: "passive", tier: 5, gold: 18500, cdS: null, ownedByDefault: false, styleHint: "DEF" },
  { id: "phoenixherz", name: "Phönix-Herz", kind: "passive", tier: 5, gold: 20000, cdS: null, ownedByDefault: false, styleHint: "END" },
];

export const SKILLS: readonly SkillDef[] = [...ACTIVE_SKILLS, ...PASSIVE_SKILLS];

const PASSIVE_ID_SET = new Set<string>(PASSIVE_SKILLS.map((s) => s.id));
const ACTIVE_ID_SET = new Set<string>(ACTIVE_SKILLS.map((s) => s.id));

/** Ohne Ereignisse. Platz 3 und 4 bleiben leer. */
export const DEFAULT_LOADOUT: readonly (SkillId | null)[] = ["charge", "breath", null, null];
export const DEFAULT_PASSIVE_LOADOUT: readonly (SkillId | null)[] = [null, null];

export function unlockedPassiveSlots(heroLevel: number): 1 | 2 {
  return heroLevel >= PASSIVE_SLOT2_LEVEL ? 2 : 1;
}

export function isDefaultLoadout(slots: readonly (string | null)[]): boolean {
  return slots.length === 4 && slots[0] === "charge" && slots[1] === "breath" && slots[2] === null && slots[3] === null;
}

/** Streng degressiver Wirkungs-Multiplikator für Skill-Level 1..13 (Lv 1 = 1,00×, Lv 10 ≈ 1,39×, Lv 13 ≈ 1,43×). */
export function skillPowerMult(effLevel: number): number {
  const n = Number.isFinite(effLevel) ? Math.max(0, Math.min(MAX_EFFECTIVE_SKILL_LEVEL - 1, Math.floor(effLevel) - 1)) : 0;
  return 1 + (0.65 * n) / (n + 6);
}

/** Sanfte Abklingzeit-Verkürzung bis max. −13,3 % bei Lv 13 (verhindert Unsterblichkeits-Spams). */
export function skillCdMult(effLevel: number): number {
  const n = Number.isFinite(effLevel) ? Math.max(0, Math.min(MAX_EFFECTIVE_SKILL_LEVEL - 1, Math.floor(effLevel) - 1)) : 0;
  return 1 - (0.2 * n) / (n + 6);
}

/** Prüft, ob ein Skill-Tier anhand Heldenstufe & gekaufter Vorgänger-Skills des jeweiligen Baums freigeschaltet ist. */
export function skillTierStatus(
  tier: SkillTier,
  heroLevel: number,
  owned: ReadonlySet<SkillId>,
  kind: SkillKind = "active",
): { unlocked: boolean; needLevel: number; needPrev: number; havePrev: number } {
  const meta = SKILL_TIERS[tier];
  const needPrev = tier === 1 ? 0 : kind === "passive" ? 1 : meta.minPrevOwned;
  if (tier === 1) {
    return { unlocked: heroLevel >= meta.minLevel, needLevel: meta.minLevel, needPrev: 0, havePrev: 0 };
  }
  const prevTier = (tier - 1) as SkillTier;
  const list = kind === "passive" ? PASSIVE_SKILLS : ACTIVE_SKILLS;
  const havePrev = list.filter((s) => s.tier === prevTier && !s.ownedByDefault && owned.has(s.id)).length;
  return {
    unlocked: heroLevel >= meta.minLevel && havePrev >= needPrev,
    needLevel: meta.minLevel,
    needPrev,
    havePrev,
  };
}

export function canUnlockSkill(id: SkillId, heroLevel: number, owned: ReadonlySet<SkillId>): boolean {
  const skill = skillById(id);
  if (skill === undefined || skill.ownedByDefault || owned.has(skill.id)) {
    return false;
  }
  return skillTierStatus(skill.tier, heroLevel, owned, skill.kind).unlocked;
}

/** Goldkosten für das Aufwerten einer gekauften Fähigkeit von `fromLevel` auf `fromLevel + 1` (Lv 1..9 -> 2..10). */
export function skillUpgradeCost(id: SkillId, fromLevel: number): number | null {
  const skill = skillById(id);
  if (skill === undefined || !Number.isInteger(fromLevel) || fromLevel < 1 || fromLevel >= MAX_SKILL_LEVEL) {
    return null;
  }
  const base = SKILL_TIERS[skill.tier].baseUpgradeGold;
  const step = fromLevel - 1;
  return Math.round(base * (1 + step * 0.65 + step * step * 0.14));
}

function hasSkill(skills: ReadonlySet<SkillId> | readonly (string | null)[], id: SkillId): boolean {
  return skills instanceof Set ? skills.has(id) : (skills as readonly (string | null)[]).includes(id);
}

/** Rundet Werte einheitlich auf eine Nachkommastelle (0,1-%-Präzision), sodass jede Skillstufe spürbar wächst. */
function r1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Multiplikative Passiv-Skalierung mit 0,1-%-Präzision (`skillPowerMult` + Stilbonus, gedeckelt auf `cap`). */
export function passiveMultPct(base: number, cap: number, effLevel: number, styleMult = 1): number {
  return Math.min(cap, r1(base * skillPowerMult(effLevel) * styleMult));
}

/** Schrittweise Passiv-Skalierung mit 0,1-%-Präzision (`base + step * (lv - 1)` + Stilbonus, gedeckelt auf `cap`). */
export function passiveStepPct(base: number, step: number, cap: number, effLevel: number, styleMult = 1): number {
  const lv = Number.isFinite(effLevel) ? Math.max(1, Math.floor(effLevel)) : 1;
  return Math.min(cap, r1((base + step * Math.max(0, lv - 1)) * styleMult));
}

/** Passiver Beuteglück-Bonus aus Ausrüstung und Glückspfad (+15 % Grundwert, skaliert mit Skill-Stufe & Stil). */
export function totalMagicFindBonus(
  gearMagicFindPercent: number,
  slotsOrOwned: ReadonlySet<SkillId> | readonly (string | null)[],
  skillLevels?: Readonly<Partial<Record<SkillId, number>>>,
  heroAttrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number },
): number {
  const active = hasSkill(slotsOrOwned, "glueckspfad");
  const effLv = skillLevels?.glueckspfad ?? 1;
  const style = heroAttrs !== undefined ? 1 + skillStyleBonus("glueckspfad", heroAttrs) : 1;
  const passiveMf = active ? passiveMultPct(15, 25, effLv, style) : 0;
  return Math.round((Math.max(0, gearMagicFindPercent) + passiveMf) * 100) / 100;
}

/** 10 Prozent Grundwert auf den Truhenanteil, wenn Glückspfad aktiv ist und ein Schlüssel fiel. */
export function luckyChest(
  chest: number,
  slotsOrOwned: ReadonlySet<SkillId> | readonly (string | null)[],
  skillLevels?: Readonly<Partial<Record<SkillId, number>>>,
  heroAttrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number },
): number {
  const active = hasSkill(slotsOrOwned, "glueckspfad");
  if (chest <= 0 || !active) {
    return 0;
  }
  const effLv = skillLevels?.glueckspfad ?? 1;
  const style = heroAttrs !== undefined ? 1 + skillStyleBonus("glueckspfad", heroAttrs) : 1;
  return Math.round(chest * (passiveMultPct(10, 18, effLv, style) / 100));
}

/** Passiver Gold-Bonus aus Ausrüstung und Kriegsbeute (+25 % Grundwert, skaliert mit Skill-Stufe & Stil). */
export function totalGoldBonus(
  gearGoldPercent: number,
  slotsOrOwned: ReadonlySet<SkillId> | readonly (string | null)[],
  skillLevels?: Readonly<Partial<Record<SkillId, number>>>,
  heroAttrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number },
): number {
  const active = hasSkill(slotsOrOwned, "goldregen");
  const effLv = skillLevels?.goldregen ?? 1;
  const style = heroAttrs !== undefined ? 1 + skillStyleBonus("goldregen", heroAttrs) : 1;
  const passiveGold = active ? passiveMultPct(25, 42, effLv, style) : 0;
  return Math.round((Math.max(0, gearGoldPercent) + passiveGold) * 100) / 100;
}

/** Wiederbelebungs-Prozentsatz von Notfunke (ab St. 1 glatt steigend von 15 % bis 30 %, mit DEF-Stil bis 33 %). */
export function notfunkeRevivePct(effLevel: number, styleMult = 1): number {
  return passiveStepPct(15, 1.25, 33, effLevel, styleMult);
}

export function quellherzRegenPct(effLevel: number, styleMult = 1): number {
  return passiveStepPct(1.2, 0.1, 2.7, effLevel, styleMult);
}

export type PassiveCombatBonus = {
  readonly dmgPct: number;
  readonly hitPct: number;
  readonly critChancePct: number;
  readonly critDmgPct: number;
  readonly dodgePct: number;
  readonly armorPct: number;
  readonly blockPct: number;
  readonly thornsPct: number;
  readonly cdrPct: number;
  readonly lifePct: number;
  readonly skillDmgPct: number;
  readonly healBonusPct: number;
  readonly executeDmgPct: number;
  readonly drPct: number;
  readonly regenPctPer2s: number;
  readonly magicFindPct: number;
  readonly goldPct: number;
  readonly hasNotfunke: boolean;
  readonly hasPhoenixherz: boolean;
};

/** Gebündelte Effekte der bis zu 2 ausgerüsteten Passiv-Fähigkeiten (Null Divergenz zwischen UI, Kampf & Simulator). */
export function passiveCombatBonus(
  passiveSlots: readonly (SkillId | null)[],
  skillLevels?: Readonly<Partial<Record<SkillId, number>>>,
  heroAttrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number },
  hasShield = false,
): PassiveCombatBonus {
  const eff = (id: PassiveSkillId) => Math.max(1, Math.floor(skillLevels?.[id] ?? 1));
  const sty = (id: PassiveSkillId) => (heroAttrs !== undefined ? 1 + skillStyleBonus(id, heroAttrs) : 1);
  const has = (id: PassiveSkillId) => passiveSlots.includes(id);

  let dmgPct = 0;
  let hitPct = 0;
  let critChancePct = 0;
  let critDmgPct = 0;
  let dodgePct = 0;
  let armorPct = 0;
  let blockPct = 0;
  let thornsPct = 0;
  let cdrPct = 0;
  let lifePct = 0;
  let skillDmgPct = 0;
  let healBonusPct = 0;
  let executeDmgPct = 0;
  let drMult = 1;
  let regenPctPer2s = 0;
  let magicFindPct = 0;
  let goldPct = 0;

  if (has("kraftader")) {
    dmgPct += passiveMultPct(6, 12, eff("kraftader"), sty("kraftader"));
  }
  if (has("titanenkraft")) {
    dmgPct += passiveMultPct(10, 18, eff("titanenkraft"), sty("titanenkraft"));
    critDmgPct += passiveMultPct(15, 28, eff("titanenkraft"), sty("titanenkraft"));
  }
  if (has("flinkfuss")) {
    hitPct += passiveMultPct(6, 12, eff("flinkfuss"), sty("flinkfuss"));
  }
  if (has("klingentanz")) {
    hitPct += passiveMultPct(10, 18, eff("klingentanz"), sty("klingentanz"));
    critChancePct += passiveMultPct(6, 11, eff("klingentanz"), sty("klingentanz"));
  }
  if (has("eisenhaut")) {
    const p = passiveMultPct(10, 22, eff("eisenhaut"), sty("eisenhaut"));
    drMult *= 1 - p / 100;
  }
  if (has("bollwerkhaut")) {
    const p = passiveMultPct(12, 22, eff("bollwerkhaut"), sty("bollwerkhaut"));
    drMult *= 1 - p / 100;
    thornsPct += passiveMultPct(20, 38, eff("bollwerkhaut"), sty("bollwerkhaut"));
  }
  if (has("lebensfunke")) {
    healBonusPct += passiveMultPct(10, 20, eff("lebensfunke"), sty("lebensfunke"));
  }
  if (has("wuchtfluss")) {
    skillDmgPct += passiveMultPct(10, 20, eff("wuchtfluss"), sty("wuchtfluss"));
  }
  if (has("adlerauge")) {
    critChancePct += passiveStepPct(4, 0.5, 11, eff("adlerauge"), sty("adlerauge"));
  }
  if (has("schildwacht")) {
    if (hasShield) {
      blockPct += passiveMultPct(6, 12, eff("schildwacht"), sty("schildwacht"));
    }
    armorPct += passiveStepPct(5, 0.5, 12.5, eff("schildwacht"), sty("schildwacht"));
  }
  if (has("schmetterkraft")) {
    executeDmgPct += passiveMultPct(18, 35, eff("schmetterkraft"), sty("schmetterkraft"));
  }
  if (has("reflexblick")) {
    dodgePct += passiveStepPct(5, 0.5, 12.5, eff("reflexblick"), sty("reflexblick"));
    critDmgPct += passiveMultPct(12, 24, eff("reflexblick"), sty("reflexblick"));
  }
  if (has("dornenhaut")) {
    thornsPct += passiveMultPct(20, 40, eff("dornenhaut"), sty("dornenhaut"));
  }
  if (has("zweiteratem")) {
    lifePct += passiveMultPct(15, 30, eff("zweiteratem"), sty("zweiteratem"));
  }
  if (has("windgeist")) {
    cdrPct += passiveMultPct(8, 15, eff("windgeist"), sty("windgeist"));
  }
  if (has("quellherz")) {
    regenPctPer2s += quellherzRegenPct(eff("quellherz"), sty("quellherz"));
  }
  if (has("glueckspfad")) {
    magicFindPct += passiveMultPct(15, 25, eff("glueckspfad"), sty("glueckspfad"));
  }
  if (has("goldregen")) {
    goldPct += passiveMultPct(25, 42, eff("goldregen"), sty("goldregen"));
  }

  return {
    dmgPct,
    hitPct,
    critChancePct,
    critDmgPct,
    dodgePct,
    armorPct,
    blockPct,
    thornsPct,
    cdrPct,
    lifePct,
    skillDmgPct,
    healBonusPct,
    executeDmgPct,
    drPct: Math.min(35, r1((1 - drMult) * 100)),
    regenPctPer2s,
    magicFindPct,
    goldPct,
    hasNotfunke: has("notfunke"),
    hasPhoenixherz: has("phoenixherz"),
  };
}

/** Passiver Schadensschutz im Kampf durch Eisenhaut / Bollwerkhaut (0 wenn nicht aktiv). */
export function passiveEisenhautDrPercent(
  slots: readonly (string | null)[],
  skillLevels?: Readonly<Partial<Record<SkillId, number>>>,
  heroAttrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number },
): number {
  return passiveCombatBonus(slots as readonly (SkillId | null)[], skillLevels, heroAttrs).drPct;
}

/** Passiver Max-LP-Bonus im Kampf durch Zweiter Atem (0 wenn nicht aktiv). */
export function passiveZweiterAtemLifePercent(
  slots: readonly (string | null)[],
  skillLevels?: Readonly<Partial<Record<SkillId, number>>>,
  heroAttrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number },
): number {
  return passiveCombatBonus(slots as readonly (SkillId | null)[], skillLevels, heroAttrs).lifePct;
}

/** Gespeichertes Gold der Runde inkl. Glückspfad, Goldfund-Gear und Kriegsbeute. */
export function paidGold(
  stage: number,
  pay: { readonly gold: number; readonly chest: number },
  slotsOrOwned: ReadonlySet<SkillId> | readonly (string | null)[],
  gearGoldPercent = 0,
  skillLevels?: Readonly<Partial<Record<SkillId, number>>>,
  heroAttrs?: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number },
): { gold: number; chest: number } {
  const extraChest = luckyChest(pay.chest, slotsOrOwned, skillLevels, heroAttrs);
  const goldBonus = totalGoldBonus(gearGoldPercent, slotsOrOwned, skillLevels, heroAttrs);
  const mult = 1 + goldBonus / 100;
  const baseWin = Math.max(0, pay.gold - pay.chest);
  const boostedWin = Math.round(baseWin * mult);
  const boostedChest = Math.round((pay.chest + extraChest) * mult);
  const total = Math.min(goldCap(stage), boostedWin + boostedChest);
  const finalChest = Math.min(total, boostedChest);
  return { gold: total, chest: finalChest };
}

const SKILL_BY_ID = new Map<string, SkillDef>(SKILLS.map((skill) => [skill.id, skill]));

export function skillById(id: string | null | undefined): SkillDef | undefined {
  return id == null ? undefined : SKILL_BY_ID.get(id);
}

/** Stilbonus: +10 % bei eindeutigem Hauptattribut oder +5 % bei Gleichstand zweier/dreier Höchstattribute. */
export function skillStyleBonus(
  id: string,
  hero: { readonly str: number; readonly dex: number; readonly def: number; readonly end: number },
): number {
  const hint = skillById(id)?.styleHint;
  if (hint === undefined) {
    return 0;
  }
  const values = { STR: hero.str, DEX: hero.dex, DEF: hero.def, END: hero.end };
  const list = [values.STR, values.DEX, values.DEF, values.END];
  const top = Math.max(...list);
  if (!Number.isFinite(top) || top <= 0) {
    return 0;
  }
  if (values[hint] !== top) {
    return 0;
  }
  const topCount = list.filter((value) => value === top).length;
  if (topCount === 1) {
    return 0.1;
  }
  if (topCount < 4) {
    return 0.05;
  }
  return 0;
}

const SKILL_EVENT_TYPES = new Set<string>(["SkillUnlocked", "SkillUpgraded", "SkillLoadoutChosen", "PassiveLoadoutChosen"]);

function sortedSkillEvents(events: readonly GameEvent[], personId: string): GameEvent[] {
  const relevant = eventsForPerson(events, personId).filter(
    (event) => event.schemaVersion === 1 && SKILL_EVENT_TYPES.has(event.payload.type),
  );
  return relevant.sort((left, right) => {
    const lt = Date.parse(left.createdAt);
    const rt = Date.parse(right.createdAt);
    if (Number.isFinite(lt) && Number.isFinite(rt) && lt !== rt) {
      return lt - rt;
    }
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
}

type SettledSkills = {
  readonly owned: ReadonlySet<SkillId>;
  readonly levels: Readonly<Record<SkillId, number>>;
  readonly spent: number;
};

const settledCache = new WeakMap<readonly GameEvent[], Map<string, SettledSkills>>();
const loadoutCache = new WeakMap<readonly GameEvent[], Map<string, readonly (SkillId | null)[]>>();
const passiveLoadoutCache = new WeakMap<readonly GameEvent[], Map<string, readonly (SkillId | null)[]>>();

function settleSkills(events: readonly GameEvent[], personId: string): SettledSkills {
  return memoFrozen(settledCache, events, personId, () => {
    const owned = new Set<SkillId>();
    const levels = {} as Record<SkillId, number>;
    for (const skill of SKILLS) {
      if (skill.ownedByDefault) {
        owned.add(skill.id);
        levels[skill.id] = 1;
      } else {
        levels[skill.id] = 0;
      }
    }
    const seenUnlock = new Set<string>();
    let spent = 0;
    for (const event of sortedSkillEvents(events, personId)) {
      if (event.payload.type === "SkillUnlocked") {
        if (seenUnlock.has(event.payload.skillId) || event.payload.goldSpent <= 0) {
          continue;
        }
        seenUnlock.add(event.payload.skillId);
        const skill = skillById(event.payload.skillId);
        if (skill !== undefined && !skill.ownedByDefault) {
          owned.add(skill.id);
          levels[skill.id] = Math.max(1, levels[skill.id]);
          spent += event.payload.goldSpent;
        }
        continue;
      }
      if (event.payload.type === "SkillUpgraded") {
        const skill = skillById(event.payload.skillId);
        if (skill === undefined || !owned.has(skill.id)) {
          continue;
        }
        const cur = levels[skill.id] || 1;
        if (event.payload.toLevel === cur + 1 && event.payload.toLevel <= MAX_SKILL_LEVEL && event.payload.goldSpent > 0) {
          levels[skill.id] = event.payload.toLevel;
          spent += event.payload.goldSpent;
        }
      }
    }
    return { owned, levels, spent };
  });
}

export function ownedSkillIds(events: readonly GameEvent[], personId: string): ReadonlySet<SkillId> {
  return settleSkills(events, personId).owned;
}

/** Gekaufte Grundstufe je Fähigkeit (0 = nicht freigeschaltet, 1..10 = freigeschaltet/aufgewertet). */
export function skillLevelsOf(events: readonly GameEvent[], personId: string): Readonly<Record<SkillId, number>> {
  return settleSkills(events, personId).levels;
}

/** Effektive Skill-Stufen inklusive `+X auf Skill` von angelegter Ausrüstung (max. Level 13, nur für gelernte Skills). */
export function effectiveSkillLevels(
  events: readonly GameEvent[],
  personId: string,
  gearSkillBonus: Readonly<Record<string, number>>,
): Readonly<Record<SkillId, number>> {
  const base = skillLevelsOf(events, personId);
  const owned = ownedSkillIds(events, personId);
  const out = { ...base };
  for (const skill of SKILLS) {
    if (!owned.has(skill.id)) {
      out[skill.id] = 0;
      continue;
    }
    const extra = Math.max(0, Math.floor(gearSkillBonus[skill.id] ?? 0));
    out[skill.id] = Math.min(MAX_EFFECTIVE_SKILL_LEVEL, Math.max(1, base[skill.id]) + extra);
  }
  return out;
}

/** Summe aller gültigen Skill-Käufe und Aufwertungen in Gold. */
export function skillSpend(events: readonly GameEvent[], personId: string): number {
  return settleSkills(events, personId).spent;
}

/** Letztes gültiges Aktiv-Loadout (4 Plätze). Ehemalige Passive aus Altdaten werden sauber zu `null` bereinigt. */
export function loadoutOf(events: readonly GameEvent[], personId: string): readonly (SkillId | null)[] {
  return memoFrozen(loadoutCache, events, personId, () => {
    const owned = ownedSkillIds(events, personId);
    let slots: readonly (SkillId | null)[] = DEFAULT_LOADOUT;
    for (const event of sortedSkillEvents(events, personId)) {
      if (event.payload.type !== "SkillLoadoutChosen") {
        continue;
      }
      const next = chosenSlots(event.payload.slots, owned);
      if (next !== null) {
        slots = next;
      }
    }
    return slots;
  });
}

/**
 * Letztes gültiges Passiv-Loadout (max. 2 Plätze, Platz 2 erst ab Helden-St. 18 aktiv).
 * Ohne `PassiveLoadoutChosen`-Event werden bereits gelernte/eingelegte Bestandspassive automatisch übernommen.
 */
export function passiveLoadoutOf(
  events: readonly GameEvent[],
  personId: string,
  heroLevel = 99,
): readonly (SkillId | null)[] {
  const cap = unlockedPassiveSlots(heroLevel);
  return memoFrozen(passiveLoadoutCache, events, `${personId}|${cap}`, () => {
    const owned = ownedSkillIds(events, personId);
    let chosen: readonly (SkillId | null)[] | null = null;
    let legacyRawSlots: readonly (string | null)[] | null = null;

    for (const event of sortedSkillEvents(events, personId)) {
      if (event.payload.type === "SkillLoadoutChosen") {
        const raw: readonly unknown[] = Array.isArray(event.payload.slots) ? event.payload.slots : [];
        if (raw.length === 4) {
          const parsed = raw.map((slot) => (typeof slot === "string" ? slot : null));
          if (parsed.some((slot) => slot !== null && PASSIVE_ID_SET.has(slot))) {
            legacyRawSlots = parsed;
          }
        }
        continue;
      }
      if (event.payload.type === "PassiveLoadoutChosen") {
        const next = chosenPassiveSlots(event.payload.slots, owned);
        if (next !== null) {
          chosen = next;
        }
      }
    }

    if (chosen !== null) {
      return cap < 2 ? [chosen[0] ?? null, null] : chosen;
    }

    // Bestandsschutz-Auto-Migration für bestehende Spielstände ohne `PassiveLoadoutChosen`
    const migrated: (SkillId | null)[] = [null, null];
    const picked = new Set<SkillId>();
    const pushIfRoom = (id: SkillId) => {
      if (!PASSIVE_ID_SET.has(id) || !owned.has(id) || picked.has(id)) {
        return;
      }
      const idx = migrated[0] === null ? 0 : migrated[1] === null && cap >= 2 ? 1 : -1;
      if (idx >= 0) {
        migrated[idx] = id;
        picked.add(id);
      }
    };
    if (legacyRawSlots !== null) {
      for (const slot of legacyRawSlots) {
        if (slot !== null && PASSIVE_ID_SET.has(slot)) {
          pushIfRoom(slot as SkillId);
        }
      }
    }
    for (const passive of PASSIVE_SKILLS) {
      if (owned.has(passive.id)) {
        pushIfRoom(passive.id);
      }
    }
    return migrated;
  });
}

export function placeSkill(slots: readonly (SkillId | null)[], skillId: SkillId, index: number): (SkillId | null)[] {
  const next = [...slots];
  const from = next.indexOf(skillId);
  if (from === index) {
    next[index] = null;
    return next;
  }
  const displaced = next[index] ?? null;
  next[index] = skillId;
  if (from >= 0) {
    next[from] = displaced;
  }
  return next;
}

export function placePassiveSkill(slots: readonly (SkillId | null)[], skillId: SkillId, index: 0 | 1): (SkillId | null)[] {
  const base: [SkillId | null, SkillId | null] = [slots[0] ?? null, slots[1] ?? null];
  const from = base.indexOf(skillId);
  if (from === index) {
    base[index] = null;
    return base;
  }
  const displaced = base[index];
  base[index] = skillId;
  if (from >= 0) {
    base[from] = displaced;
  }
  return base;
}

function chosenSlots(slots: readonly (string | null)[], owned: ReadonlySet<SkillId>): (SkillId | null)[] | null {
  if (slots.length !== 4) {
    return null;
  }
  const next: (SkillId | null)[] = [];
  const seen = new Set<string>();
  for (const slot of slots) {
    if (slot === null) {
      next.push(null);
      continue;
    }
    const skill = skillById(slot);
    if (skill === undefined || !owned.has(skill.id) || seen.has(skill.id)) {
      return null;
    }
    seen.add(skill.id);
    next.push(ACTIVE_ID_SET.has(skill.id) ? skill.id : null);
  }
  return next;
}

function chosenPassiveSlots(slots: readonly (string | null)[], owned: ReadonlySet<SkillId>): (SkillId | null)[] | null {
  if (slots.length !== PASSIVE_SLOT_COUNT) {
    return null;
  }
  const next: (SkillId | null)[] = [];
  const seen = new Set<string>();
  for (const slot of slots) {
    if (slot === null) {
      next.push(null);
      continue;
    }
    const skill = skillById(slot);
    if (skill === undefined || skill.kind !== "passive" || !owned.has(skill.id) || seen.has(skill.id)) {
      return null;
    }
    seen.add(skill.id);
    next.push(skill.id);
  }
  return next;
}
