import { BONUS_KEYS, capBonus, skillIdFromBonusKey, type BonusName, type BonusTotals } from "../game/bonus-keys";
import { mergeCompanionAura, type CompanionAuraBonus } from "../game/companions";
import { boostHero, heroDps, heroEhp, heroStats, type HeroStats } from "../game/hero";
import { MAX_EFFECTIVE_SKILL_LEVEL, totalGoldBonus, totalMagicFindBonus, type SkillId } from "../game/skills";
import { MAX_ITEM_SKILL_BONUS, bonusFromGear, itemLevelScale, weaponSpeedProfile, type Worn } from "../game/worn";
import { EQUIP_SLOTS, type EquipSlot, type LootItem } from "../engine/types";
import type { DerivedStatKey } from "./stat-icon";

const LABELS: Record<EquipSlot, string> = {
  waffe: "Haupthand",
  nebenhand: "Nebenhand",
  umhang: "Umhang",
  ruestung: "Rüstung",
  beine: "Beine",
  schuhe: "Schuhe",
  handschuhe: "Handschuhe",
  ring1: "Ring 1",
  ring2: "Ring 2",
  amulett: "Amulett",
};

export function slotLabel(slot: EquipSlot): string {
  return LABELS[slot];
}

export type AffixLine = { key: string; percent: number; asleep: boolean };

export function affixLines(item: LootItem): AffixLine[] {
  return Object.entries(item.bonus ?? {}).map(([key, percent]) => ({
    key,
    percent,
    asleep: !isActive(key),
  }));
}

/** Findet den belegten Platz eines getragenen Gegenstands. */
export function wornSlotOf(item: LootItem, worn: Worn): EquipSlot | null {
  for (const slot of EQUIP_SLOTS) {
    if (worn[slot]?.itemId === item.itemId) {
      return slot;
    }
  }
  return null;
}

/** Alle wählbaren Zielplätze für diesen Gegenstand (z. B. Haupthand & Nebenhand bei zwei Einhandwaffen). */
export function equipChoices(item: LootItem, worn: Worn, _level?: number): EquipSlot[] {
  if (item.slot === "waffe" && worn.waffe === null && worn.nebenhand?.itemId === item.itemId) {
    return ["waffe"];
  }
  if (wornSlotOf(item, worn) !== null) {
    return [];
  }
  if (item.slot === "waffe") {
    if (worn.waffe === null || worn.waffe.slot === "zweihand") {
      return ["waffe"];
    }
    if (worn.nebenhand === null) {
      return ["nebenhand", "waffe"];
    }
    return ["waffe", "nebenhand"];
  }
  if (item.slot === "zweihand") {
    return ["waffe"];
  }
  if (item.slot === "schild") {
    return ["nebenhand"];
  }
  if (item.slot === "ring") {
    if (worn.ring1 === null) {
      return ["ring1"];
    }
    if (worn.ring2 === null) {
      return ["ring2"];
    }
    return ["ring1", "ring2"];
  }
  return [item.slot];
}

/** Bevorzugter Zielplatz. Bei freier Nebenhand wird diese vorgeschlagen (Dual-Wield), bei zwei belegten Plätzen der schwächere Platz. */
export function equipTarget(
  item: LootItem,
  worn: Worn,
  level: number,
  baseHero?: HeroStats,
  companionAura?: CompanionAuraBonus | null,
): EquipSlot | null {
  const [first, second] = equipChoices(item, worn, level);
  if (first === undefined) {
    return null;
  }
  if (second === undefined) {
    return first;
  }
  if (item.slot === "waffe" && worn.nebenhand === null) {
    return "nebenhand";
  }
  // Bei Schwert + Schild vergleicht eine neue Einhandwaffe gegen die Waffe (nicht gegen den Schild).
  if (item.slot === "waffe" && worn.nebenhand?.slot === "schild") {
    return "waffe";
  }
  return weakerSlot(worn, first, second, level, baseHero, companionAura);
}

function weakerSlot(
  worn: Worn,
  first: EquipSlot,
  second: EquipSlot,
  level: number,
  baseHero?: HeroStats,
  companionAura?: CompanionAuraBonus | null,
): EquipSlot {
  const hero = resolveBaseHero(level, baseHero);
  const withoutFirst = evalLoadout(simulateUnequipWorn(worn, first), level, hero, companionAura);
  const withoutSecond = evalLoadout(simulateUnequipWorn(worn, second), level, hero, companionAura);
  const diff = withoutFirst.combatPower - withoutSecond.combatPower;
  if (Math.abs(diff) > 1e-6) {
    return diff > 0 ? first : second;
  }
  return withoutFirst.lootScore > withoutSecond.lootScore ? first : second;
}

const AFFIX_WEIGHT: Record<BonusName, number> = {
  dmg: 1.3,
  life: 1.2,
  armor: 1.25,
  block: 1.1,
  dodge: 1.1,
  cdr: 1.15,
  thorns: 0.9,
  hit: 1.0,
  critChance: 1.0,
  critDmg: 0.4,
  gold: 0.35,
  magicFind: 0.35,
};

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Effektiver skalierter Bonus eines Gegenstands auf der aktuellen Heldenstufe (`+X auf Skill` skaliert nicht mit Stufe). */
export function effectiveBonus(item: LootItem | null, level: number): Record<string, number> {
  if (item === null) {
    return {};
  }
  const factor = itemLevelScale(item.ilvl, level);
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(item.bonus ?? {})) {
    out[key] = skillIdFromBonusKey(key) !== null ? Math.round(value) : roundTenth(value * factor);
  }
  return out;
}

function effectiveScore(bonuses: Readonly<Record<string, number>>, blockActive = true): number {
  let score = 0;
  for (const [key, value] of Object.entries(bonuses)) {
    if (!isActive(key) || (key === "block" && !blockActive)) {
      continue;
    }
    const weight = skillIdFromBonusKey(key) !== null ? 4.5 : (AFFIX_WEIGHT[key as BonusName] ?? 0);
    score += value * weight;
  }
  return score;
}

function defaultHeroForLevel(level: number): HeroStats {
  const safeLevel = Number.isFinite(level) ? Math.max(1, level) : 1;
  const stat = Math.max(5, Math.round(5 + safeLevel * 1.1));
  return heroStats({
    level: safeLevel,
    attributes: {
      STR: { total: stat },
      DEX: { total: stat },
      DEF: { total: stat },
      END: { total: stat },
    },
  });
}

function resolveBaseHero(level: number, baseHero?: HeroStats): HeroStats {
  return baseHero ?? defaultHeroForLevel(level);
}

/** Summiert aktive Ausrüstungsboni inkl. Schildregel & Soft-Cap (ohne `countOk`-Verwerfung für Vergleichstests). */
function gearBonusesForEval(items: readonly LootItem[], level: number): BonusTotals {
  const hasShield = items.some((entry) => entry.slot === "schild");
  const raw: Partial<Record<BonusName, number>> = {};
  for (const entry of items) {
    const scale = itemLevelScale(entry.ilvl, level);
    for (const [key, value] of Object.entries(entry.bonus ?? {})) {
      if (!Object.prototype.hasOwnProperty.call(BONUS_KEYS, key)) {
        continue;
      }
      const bKey = key as BonusName;
      if (!BONUS_KEYS[bKey].active || !Number.isFinite(value) || value <= 0) {
        continue;
      }
      if (bKey === "block" && !hasShield) {
        continue;
      }
      raw[bKey] = (raw[bKey] ?? 0) + value * scale;
    }
  }
  return capBonus(raw);
}

function evalLoadout(w: Worn, level: number, baseHero: HeroStats, companionAura?: CompanionAuraBonus | null) {
  const items = Object.values(w).filter((entry): entry is LootItem => entry !== null);
  const b = mergeCompanionAura(gearBonusesForEval(items, level), companionAura, w.nebenhand?.slot === "schild");
  const p = weaponSpeedProfile(w, level);
  const h = boostHero(baseHero, {
    ...b,
    weaponSpeed: p.speedMult,
    weaponDamage: p.damageMult,
    weaponSkillMult: p.skillDamageMult,
    weaponFlat: p.baseDamage,
    weaponMin: p.baseMin,
    weaponMax: p.baseMax,
  });
  const dpsBase = heroDps(h) * (1 + 0.22 * ((h.skillDamageMult ?? 1) - 1));
  const ehpBase = heroEhp(h);
  const uniqueIds = new Set(items.map((entry) => entry.uniqueId).filter((u): u is string => u !== undefined));
  let dps = dpsBase;
  let ehp = ehpBase;
  if (uniqueIds.has("vulkanbrecher")) {
    dps *= 1.25;
  }
  if (uniqueIds.has("spiegelbollwerk") && w.nebenhand?.slot === "schild") {
    dps *= 1 + Math.max(0.20, h.block * 0.85);
    ehp *= 1.22;
  }
  if (uniqueIds.has("glutherz")) {
    ehp *= 1 + Math.min(0.50, 0.29 + Math.min(0.83, h.critChance * h.rate) * 0.25);
  }
  const skills = skillBonusFromItems(items);
  let skillTotal = 0;
  for (const val of Object.values(skills)) {
    skillTotal += val;
  }
  const cdrFactor = 1 + 0.55 * (h.cdr ?? 0);
  const thornsFactor = 1 + 0.28 * (h.thorns ?? 0);
  const combatPower = Math.sqrt(Math.max(0.01, dps) * Math.max(0.01, ehp)) * cdrFactor * thornsFactor * (1 + 0.035 * skillTotal);
  const lootScore = b.magicFind + b.gold;
  return { dps, ehp, cdrFactor, thornsFactor, skillTotal, combatPower, lootScore };
}

/** Prüft, ob nach dem Anlegen von `item` in `slot` ein Schild getragen wird (Blockchance aktiv). */
export function hasShieldAfterEquip(item: LootItem, worn: Worn, slot: EquipSlot): boolean {
  if (item.slot === "schild") {
    return true;
  }
  if (item.slot === "zweihand" || slot === "nebenhand") {
    return false;
  }
  return worn.nebenhand?.slot === "schild";
}

/** Pfeil gegen das angelegte Build auf Basis realer Kampf- (DPS × EHP × Skills) und Beutewerte. */
export function compareArrow(
  item: LootItem,
  worn: Worn,
  level: number,
  preferredSlot?: EquipSlot | null,
  baseHero?: HeroStats,
  companionAura?: CompanionAuraBonus | null,
): "up" | "down" | null {
  const choices = equipChoices(item, worn, level);
  if (choices.length === 0) {
    return null;
  }
  const hero = resolveBaseHero(level, baseHero);
  const slot =
    preferredSlot !== undefined && preferredSlot !== null && choices.includes(preferredSlot)
      ? preferredSlot
      : equipTarget(item, worn, level, hero, companionAura);
  if (slot === null) {
    return null;
  }
  const before = evalLoadout(worn, level, hero, companionAura);
  const after = evalLoadout(simulateEquipWorn(item, worn, slot), level, hero, companionAura);
  const dpsPct = ((after.dps - before.dps) / Math.max(0.01, before.dps)) * 100;
  const ehpPct = ((after.ehp - before.ehp) / Math.max(0.01, before.ehp)) * 100;
  const cdrPct = ((after.cdrFactor - before.cdrFactor) / Math.max(0.01, before.cdrFactor)) * 100;
  const thornsPct = ((after.thornsFactor - before.thornsFactor) / Math.max(0.01, before.thornsFactor)) * 100;
  const skillPct = (after.skillTotal - before.skillTotal) * 3.5;
  const lootDelta = after.lootScore - before.lootScore;

  // 1. Eindeutige Pareto-Verbesserung / -Verschlechterung (kein Trade-off)
  const paretoSum = dpsPct + ehpPct + cdrPct + thornsPct + skillPct + lootDelta;
  if (
    dpsPct >= -1e-4 &&
    ehpPct >= -1e-4 &&
    cdrPct >= -1e-4 &&
    thornsPct >= -1e-4 &&
    skillPct >= 0 &&
    lootDelta >= -1e-4 &&
    paretoSum > 0.01
  ) {
    return "up";
  }
  if (
    dpsPct <= 1e-4 &&
    ehpPct <= 1e-4 &&
    cdrPct <= 1e-4 &&
    thornsPct <= 1e-4 &&
    skillPct <= 0 &&
    lootDelta <= 1e-4 &&
    paretoSum < -0.01
  ) {
    return "down";
  }

  // 2. Einheitlicher Gesamtwert für gemischte Gegenstände (kein blinder Trade-off-Graubereich)
  const totalScore = dpsPct + ehpPct + cdrPct + thornsPct + skillPct + 0.48 * lootDelta;
  if (totalScore >= 0.12) {
    return "up";
  }
  if (totalScore <= -0.12) {
    return "down";
  }
  return null;
}

export type CompareTone = "up" | "down" | "same";

export type CompareStat = {
  key: string;
  mine: number;
  rawMine?: number;
  theirs: number;
  delta: number;
  asleep: boolean;
  tone: CompareTone;
};

function fmtSpoken(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
}

/** Gesprochener Wert. Das getragene Stück vergleicht sich nicht mit sich selbst. */
export function statSpoken(label: string, row: CompareStat, worn: boolean): string {
  const mineText = fmtSpoken(row.mine);
  if (row.asleep) {
    return `${label} ${mineText}, schläft noch`;
  }
  if (worn) {
    return `${label} ${mineText}`;
  }
  if (row.tone === "up") {
    return `${label} ${mineText}, besser um ${fmtSpoken(row.delta)}`;
  }
  if (row.tone === "down") {
    return `${label} ${mineText}, schlechter um ${fmtSpoken(Math.abs(row.delta))}`;
  }
  return `${label} ${mineText}, gleich`;
}

/** Zielplatz, auch wenn der Gegenstand gesperrt oder schon dort liegt. */
export function compareSlot(
  item: LootItem,
  worn: Worn,
  preferred?: EquipSlot | null,
  level = Number.POSITIVE_INFINITY,
  baseHero?: HeroStats,
  companionAura?: CompanionAuraBonus | null,
): EquipSlot {
  const existing = wornSlotOf(item, worn);
  if (existing !== null) {
    return existing;
  }
  if (preferred) {
    if (item.slot === "waffe" && (preferred === "waffe" || preferred === "nebenhand")) {
      return preferred;
    }
    if (item.slot === "ring" && (preferred === "ring1" || preferred === "ring2")) {
      return preferred;
    }
  }
  if (item.slot === "schild") {
    return "nebenhand";
  }
  if (item.slot === "zweihand") {
    return "waffe";
  }
  if (item.slot === "waffe") {
    if (worn.waffe === null || worn.waffe.slot === "zweihand") {
      return "waffe";
    }
    if (worn.nebenhand === null) {
      return "nebenhand";
    }
    if (worn.nebenhand.slot === "schild") {
      return "waffe";
    }
    return weakerSlot(worn, "waffe", "nebenhand", level, baseHero, companionAura);
  }
  if (item.slot === "ring") {
    if (worn.ring1 === null) {
      return "ring1";
    }
    if (worn.ring2 === null) {
      return "ring2";
    }
    return weakerSlot(worn, "ring1", "ring2", level, baseHero, companionAura);
  }
  return item.slot;
}

/** Differenz der effektiv skalierten Prozente (bonus × itemLevelScale(ilvl, level)). */
export function compareStats(item: LootItem, worn: Worn, level: number, preferred?: EquipSlot | null): CompareStat[] {
  const slot = compareSlot(item, worn, preferred, level);
  const mineMap = effectiveBonus(item, level);
  const displacedSameUnique =
    item.uniqueId === undefined
      ? null
      : (EQUIP_SLOTS.map((s) =>
          s !== slot && worn[s]?.uniqueId === item.uniqueId && worn[s]?.itemId !== item.itemId ? worn[s] : null,
        ).find((entry) => entry !== null) ?? null);
  const theirs =
    item.slot === "zweihand"
      ? mergedEffective(worn.waffe, worn.nebenhand, level)
      : item.slot === "schild" && worn.waffe?.slot === "zweihand"
        ? effectiveBonus(worn.waffe, level)
        : displacedSameUnique !== null
          ? mergedEffective(worn[slot], displacedSameUnique, level)
          : effectiveBonus(worn[slot], level);
  const keys = [...new Set([...Object.keys(mineMap), ...Object.keys(theirs)])];
  return keys.map((key) => {
    const mine = mineMap[key] ?? 0;
    const rawMine = item.bonus?.[key] ?? 0;
    const other = theirs[key] ?? 0;
    const delta = roundTenth(mine - other);
    const asleep = !isActive(key);
    const tone: CompareTone = delta > 0 ? "up" : delta < 0 ? "down" : "same";
    return { key, mine, rawMine, theirs: other, delta, asleep, tone };
  });
}

/** Sortiert den Rucksack: effektive Upgrades (↑) zuerst, dann Seltenheit, dann Gegenstandsstufe. */
export function sortBackpack(
  items: readonly LootItem[],
  worn: Worn,
  level: number,
  baseHero?: HeroStats,
  companionAura?: CompanionAuraBonus | null,
): LootItem[] {
  const hero = resolveBaseHero(level, baseHero);
  const rank = (item: LootItem): number => {
    const arrow = compareArrow(item, worn, level, undefined, hero, companionAura);
    if (arrow === "up") {
      return 3;
    }
    if (arrow === null) {
      return 2;
    }
    return 0;
  };
  return [...items].sort((a, b) => {
    const diff = rank(b) - rank(a);
    if (diff !== 0) {
      return diff;
    }
    if (b.quality !== a.quality) {
      return b.quality - a.quality;
    }
    if (b.ilvl !== a.ilvl) {
      return b.ilvl - a.ilvl;
    }
    return b.itemId < a.itemId ? -1 : b.itemId > a.itemId ? 1 : 0;
  });
}

/** Gegenstände für den sicheren Sammelverkauf: ungetragene, nicht-einzigartige, strikt schwächere Teile (nie Selten/Episch/Legendär, nie Sidegrades, nie Upgrades für Zweitslots oder 1H/Schild unter angelegter 2H-Waffe). */
export function sellableJunk(
  items: readonly LootItem[],
  worn: Worn,
  level: number,
  baseHero?: HeroStats,
  companionAura?: CompanionAuraBonus | null,
): LootItem[] {
  const hero = resolveBaseHero(level, baseHero);
  const wearingTwoHand = worn.waffe?.slot === "zweihand";
  return items.filter((item) => {
    if (item.uniqueId !== undefined || item.quality >= 3) {
      return false;
    }
    const choices = equipChoices(item, worn, level);
    if (choices.length === 0) {
      return false;
    }
    if (wearingTwoHand && (item.slot === "waffe" || item.slot === "schild")) {
      const twoHandEff = effectiveBonus(worn.waffe, level);
      const halfTwoHandScore = effectiveScore(twoHandEff, false) * 0.5;
      const halfTwoHandLoot = ((twoHandEff.magicFind ?? 0) + (twoHandEff.gold ?? 0)) * 0.5;
      const mineEff = effectiveBonus(item, level);
      const mineScore = effectiveScore(mineEff, item.slot === "schild");
      const mineLoot = (mineEff.magicFind ?? 0) + (mineEff.gold ?? 0);
      return mineScore - halfTwoHandScore < -0.05 && mineLoot <= halfTwoHandLoot + 0.05;
    }
    if (choices.length === 2) {
      if (item.slot === "waffe" && worn.nebenhand?.slot === "schild") {
        if (compareArrow(item, worn, level, "waffe", hero, companionAura) !== "down") {
          return false;
        }
        return !(item.ilvl > level && item.quality >= 2) || compareArrow(item, worn, item.ilvl, "waffe", resolveBaseHero(item.ilvl), companionAura) === "down";
      }
      const downAtCurrent = choices.every((slot) => compareArrow(item, worn, level, slot, hero, companionAura) === "down");
      if (!downAtCurrent) {
        return false;
      }
      if ((item.slot === "waffe" || item.slot === "zweihand") && item.ilvl > level && item.quality >= 2) {
        const capHero = resolveBaseHero(item.ilvl);
        return choices.every((slot) => compareArrow(item, worn, item.ilvl, slot, capHero, companionAura) === "down");
      }
      return true;
    }
    if (compareArrow(item, worn, level, undefined, hero, companionAura) !== "down") {
      return false;
    }
    if ((item.slot === "waffe" || item.slot === "zweihand") && item.ilvl > level && item.quality >= 2) {
      return compareArrow(item, worn, item.ilvl, undefined, resolveBaseHero(item.ilvl), companionAura) === "down";
    }
    return true;
  });
}

function mergedEffective(main: LootItem | null, off: LootItem | null, level: number): Record<string, number> {
  const out = effectiveBonus(main, level);
  for (const [key, value] of Object.entries(effectiveBonus(off, level))) {
    out[key] = roundTenth((out[key] ?? 0) + value);
  }
  return out;
}

function isActive(key: string): boolean {
  if (skillIdFromBonusKey(key) !== null) {
    return true;
  }
  if (!Object.prototype.hasOwnProperty.call(BONUS_KEYS, key)) {
    return false;
  }
  return BONUS_KEYS[key as BonusName].active;
}

export type EquipStatDelta = {
  readonly stat: DerivedStatKey;
  readonly label: string;
  readonly text: string;
  readonly tone: "up" | "down";
};

/** Simuliert das Anlegen eines Gegenstands inklusive 2H-/Schild-/Unique-Verdrängung und Umzug zwischen Zwei-Slot-Plätzen. */
export function simulateEquipWorn(item: LootItem, worn: Worn, slot: EquipSlot): Worn {
  const next: Worn = { ...worn };
  for (const s of EQUIP_SLOTS) {
    if (s !== slot && (next[s]?.itemId === item.itemId || (item.uniqueId !== undefined && next[s]?.uniqueId === item.uniqueId))) {
      next[s] = null;
    }
  }
  next[slot] = item;
  if (item.slot === "zweihand") {
    next.nebenhand = null;
  } else if (slot === "nebenhand" && worn.waffe?.slot === "zweihand") {
    next.waffe = null;
  }
  return next;
}

/** Simuliert das Ablegen eines Gegenstands aus einem Slot. */
export function simulateUnequipWorn(worn: Worn, slot: EquipSlot): Worn {
  return { ...worn, [slot]: null };
}

function formatSignedDelta(delta: number, decimals: number, suffix: string, trimZero = false): string {
  const sign = delta > 0 ? "+" : "−";
  const abs = Math.abs(delta);
  let num: string;
  if (decimals === 0) {
    num = String(Math.round(abs));
  } else if (trimZero) {
    const factor = 10 ** decimals;
    const rounded = Math.round(abs * factor) / factor;
    num = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(decimals).replace(".", ",");
  } else {
    num = abs.toFixed(decimals).replace(".", ",");
  }
  return `${sign}${num}${suffix}`;
}

function skillBonusFromItems(items: readonly LootItem[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) {
    for (const [key, value] of Object.entries(item.bonus ?? {})) {
      const skillId = skillIdFromBonusKey(key);
      if (skillId !== null && value > 0) {
        out[skillId] = Math.min(MAX_ITEM_SKILL_BONUS, (out[skillId] ?? 0) + Math.round(value));
      }
    }
  }
  return out;
}

/** Berechnet alle sichtbaren Abweichungen der abgeleiteten Kampf- und Beutewerte beim Anlegen/Ablegen. */
export function computeWornDeltas(input: {
  readonly baseHero: HeroStats;
  readonly beforeWorn: Worn;
  readonly afterWorn: Worn;
  readonly level: number;
  readonly skillSlots: readonly (SkillId | null)[];
  readonly effSkillLevels?: Readonly<Partial<Record<SkillId, number>>>;
  readonly companionAura?: CompanionAuraBonus | null;
}): EquipStatDelta[] {
  const { baseHero, beforeWorn, afterWorn, level, skillSlots, effSkillLevels, companionAura } = input;
  const evalState = (w: Worn) => {
    const items = Object.values(w).filter((entry): entry is LootItem => entry !== null);
    const b = bonusFromGear(items, level);
    const merged = mergeCompanionAura(b, companionAura, w.nebenhand?.slot === "schild");
    const skills = skillBonusFromItems(items);
    const p = weaponSpeedProfile(w, level);
    const h = boostHero(baseHero, {
      ...merged,
      weaponSpeed: p.speedMult,
      weaponDamage: p.damageMult,
      weaponSkillMult: p.skillDamageMult,
      weaponFlat: p.baseDamage,
      weaponMin: p.baseMin,
      weaponMax: p.baseMax,
    });
    return { bonus: b, skills, hero: h, dps: heroDps(h) };
  };
  const before = evalState(beforeWorn);
  const after = evalState(afterWorn);
  const afterSkillLevels: Partial<Record<SkillId, number>> = { ...(effSkillLevels ?? {}) };
  for (const id of new Set([...Object.keys(before.skills), ...Object.keys(after.skills)])) {
    const skillId = id as SkillId;
    const prevKnown = effSkillLevels?.[skillId];
    if (effSkillLevels !== undefined && (prevKnown ?? 0) <= 0) {
      continue;
    }
    const baseLv = prevKnown ?? 1;
    const diff = (after.skills[skillId] ?? 0) - (before.skills[skillId] ?? 0);
    if (diff !== 0) {
      afterSkillLevels[skillId] = Math.min(MAX_EFFECTIVE_SKILL_LEVEL, Math.max(1, baseLv + diff));
    }
  }
  const out: EquipStatDelta[] = [];
  const push = (stat: DerivedStatKey, label: string, delta: number, decimals: number, minAbs: number, suffix: string, trimZero = false) => {
    const factor = 10 ** decimals;
    const rounded = Math.round(delta * factor) / factor;
    if (Math.abs(rounded) < minAbs) {
      return;
    }
    out.push({
      stat,
      label,
      text: formatSignedDelta(rounded, decimals, suffix, trimZero),
      tone: rounded > 0 ? "up" : "down",
    });
  };
  push("life", "Leben", Math.round(after.hero.life) - Math.round(before.hero.life), 0, 1, "");
  push("dps", "Schaden/s", after.dps - before.dps, 1, 0.1, "/s");
  push("damage", "Schaden", after.hero.damage - before.hero.damage, 1, 0.1, "");
  push("rate", "Angriffsgeschw.", after.hero.rate - before.hero.rate, 2, 0.01, "/s");
  push("armor", "Schutz", (after.hero.armor - before.hero.armor) * 100, 1, 0.1, " %", true);
  push("dodge", "Ausweichen", (after.hero.dodge - before.hero.dodge) * 100, 1, 0.1, " %", true);
  push("block", "Block", (after.hero.block - before.hero.block) * 100, 1, 0.1, " %", true);
  push("thorns", "Dornen", ((after.hero.thorns ?? 0) - (before.hero.thorns ?? 0)) * 100, 1, 0.1, " %", true);
  const cdrDelta = Math.round((((after.hero.cdr ?? 0) - (before.hero.cdr ?? 0)) * 100) * 10) / 10;
  if (Math.abs(cdrDelta) >= 0.1) {
    const absCdr = Math.abs(cdrDelta);
    const cdrNum = Number.isInteger(absCdr) ? String(absCdr) : absCdr.toFixed(1).replace(".", ",");
    out.push({
      stat: "cdr",
      label: "Abklingzeit",
      text: cdrDelta > 0 ? `−${cdrNum} %` : `+${cdrNum} %`,
      tone: cdrDelta > 0 ? "up" : "down",
    });
  }
  push("critChance", "Krit", (after.hero.critChance - before.hero.critChance) * 100, 1, 0.1, " %", true);
  push("critDmg", "Krit-Schaden", (after.hero.critMult - before.hero.critMult) * 100, 1, 0.1, " %", true);
  const mfDiff =
    totalMagicFindBonus(after.bonus.magicFind, skillSlots, afterSkillLevels, baseHero) -
    totalMagicFindBonus(before.bonus.magicFind, skillSlots, effSkillLevels, baseHero);
  push("magicFind", "Beuteglück", mfDiff, 1, 0.1, " %", true);
  const goldDiff =
    totalGoldBonus(after.bonus.gold, skillSlots, afterSkillLevels, baseHero) -
    totalGoldBonus(before.bonus.gold, skillSlots, effSkillLevels, baseHero);
  push("gold", "Goldfund", goldDiff, 1, 0.1, " %", true);
  return out;
}
