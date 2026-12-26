import type { LootItem } from "../engine/types";

export type WeaponStyleIndex = 0 | 1 | 2;

export type WeaponGenreId =
  | "schwert"
  | "streitaxt"
  | "morgenstern"
  | "grossschwert"
  | "kriegshammer"
  | "doppelaxt";

export type WeaponArchetype = {
  readonly id: WeaponGenreId;
  readonly slot: "waffe" | "zweihand";
  readonly style: WeaponStyleIndex;
  readonly name: string;
  readonly handLabel: "Einhand" | "Zweihand";
  readonly tagline: string;
  readonly speedMult: number;
  readonly damageMult: number;
  readonly skillMult: number;
  readonly spread: number;
};

export type WeaponDamageRange = {
  readonly min: number;
  readonly max: number;
  readonly avg: number;
};

/**
 * Deterministischer Stil-Index (0, 1 oder 2) aus der Item-ID via FNV-1a.
 * Identisch mit der SVGs-Auswahl in `art.ts`, damit Optik und Waffengattung immer deckungsgleich sind.
 */
export function itemStyleIndex(id?: string): WeaponStyleIndex {
  if (!id) {
    return 0;
  }
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (Math.abs(hash) % 3) as WeaponStyleIndex;
}

function saltedHash(id: string, salt: number): number {
  let hash = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

/** Deterministische Min-/Max-Roll-Multiplikatoren je Item-ID in `[0.92, 1.08]`. */
export function weaponRollFactors(id?: string): { readonly minRoll: number; readonly maxRoll: number } {
  if (!id) {
    return { minRoll: 1, maxRoll: 1 };
  }
  const h1 = saltedHash(id, 0x9e3779b9);
  const h2 = saltedHash(id, 0x85ebca6b);
  return {
    minRoll: 0.92 + (h1 % 17) * 0.01,
    maxRoll: 0.92 + (h2 % 17) * 0.01,
  };
}

export const WEAPON_ARCHETYPES: Readonly<{
  waffe: readonly [WeaponArchetype, WeaponArchetype, WeaponArchetype];
  zweihand: readonly [WeaponArchetype, WeaponArchetype, WeaponArchetype];
}> = {
  waffe: [
    {
      id: "schwert",
      slot: "waffe",
      style: 0,
      name: "Schwert",
      handLabel: "Einhand",
      tagline: "Schnell & wendig",
      speedMult: 1.08,
      damageMult: 0.95,
      skillMult: 1.1,
      spread: 0.1,
    },
    {
      id: "streitaxt",
      slot: "waffe",
      style: 1,
      name: "Streitaxt",
      handLabel: "Einhand",
      tagline: "Ausgewogen & kräftig",
      speedMult: 0.98,
      damageMult: 1.06,
      skillMult: 1.03,
      spread: 0.18,
    },
    {
      id: "morgenstern",
      slot: "waffe",
      style: 2,
      name: "Morgenstern",
      handLabel: "Einhand",
      tagline: "Schwerer Einhand-Schlag",
      speedMult: 0.9,
      damageMult: 1.15,
      skillMult: 1,
      spread: 0.24,
    },
  ],
  zweihand: [
    {
      id: "grossschwert",
      slot: "zweihand",
      style: 0,
      name: "Großschwert",
      handLabel: "Zweihand",
      tagline: "Zügige Zweihandwaffe",
      speedMult: 0.88,
      damageMult: 1.2,
      skillMult: 1.1,
      spread: 0.14,
    },
    {
      id: "kriegshammer",
      slot: "zweihand",
      style: 1,
      name: "Kriegshammer",
      handLabel: "Zweihand",
      tagline: "Maximaler Einzelschlag",
      speedMult: 0.74,
      damageMult: 1.44,
      skillMult: 1,
      spread: 0.28,
    },
    {
      id: "doppelaxt",
      slot: "zweihand",
      style: 2,
      name: "Doppelaxt",
      handLabel: "Zweihand",
      tagline: "Wuchtig & starker Schaden/s",
      speedMult: 0.82,
      damageMult: 1.3,
      skillMult: 1.04,
      spread: 0.22,
    },
  ],
};

const DONNERKEIL_ARCHETYPE: WeaponArchetype = {
  id: "morgenstern",
  slot: "waffe",
  style: 2,
  name: "Donnerkeil",
  handLabel: "Einhand",
  tagline: "Wuchtiger Betäubungs-Hammer",
  speedMult: 0.96,
  damageMult: 1.12,
  skillMult: 1,
  spread: 0.16,
};

const VULKANBRECHER_ARCHETYPE: WeaponArchetype = {
  id: "kriegshammer",
  slot: "zweihand",
  style: 1,
  name: "Vulkanbrecher",
  handLabel: "Zweihand",
  tagline: "Glühender Vulkan-Schmiedehammer",
  speedMult: 0.8,
  damageMult: 1.38,
  skillMult: 1.06,
  spread: 0.18,
};

/** Waffengattung einer Ein- oder Zweihandwaffe anhand Slot und Item-ID. */
export function weaponArchetypeOf(item: Pick<LootItem, "itemId" | "slot" | "uniqueId"> | null | undefined): WeaponArchetype | null {
  if (!item || (item.slot !== "waffe" && item.slot !== "zweihand")) {
    return null;
  }
  if (item.uniqueId === "donnerkeil") {
    return DONNERKEIL_ARCHETYPE;
  }
  if (item.uniqueId === "vulkanbrecher") {
    return VULKANBRECHER_ARCHETYPE;
  }
  const idx = itemStyleIndex(item.itemId);
  return WEAPON_ARCHETYPES[item.slot][idx];
}

/**
 * Inhärenter Von–Bis-Grundschaden einer Waffe (ohne Doppel-Bestrafung bei niedrigerem Item-Level,
 * gekappt auf Heldenstufe gegen Hochlevel-Twinking, inkl. deterministischer Min-/Max-Rolls je Waffe).
 */
export function weaponDamageRange(
  item: Pick<LootItem, "itemId" | "slot" | "ilvl" | "uniqueId">,
  heroLevel: number,
): WeaponDamageRange {
  const arch = weaponArchetypeOf(item);
  if (arch === null || (heroLevel !== Number.POSITIVE_INFINITY && (!Number.isFinite(heroLevel) || heroLevel <= 0))) {
    return { min: 0, max: 0, avg: 0 };
  }
  const effLevel =
    heroLevel === Number.POSITIVE_INFINITY
      ? Math.max(1, item.ilvl)
      : Math.min(Math.max(1, item.ilvl), Math.max(1, heroLevel));
  const center = (2.6 + 0.58 * effLevel) * arch.damageMult;
  const { minRoll, maxRoll } = weaponRollFactors(item.itemId);
  const rawMin = center * (1 - arch.spread) * minRoll;
  const rawMax = center * (1 + arch.spread) * maxRoll;
  const lo = Math.min(rawMin, rawMax);
  const hi = Math.max(rawMin, rawMax);
  const min = Math.round(Math.max(0.5, lo) * 10) / 10;
  const max = Math.round(Math.max(min + 0.4, hi) * 10) / 10;
  const avg = Math.round(((min + max) / 2) * 10) / 10;
  return { min, max, avg };
}

/** Durchschnittlicher Grund-Waffenschaden einer Waffe. */
export function weaponBaseDamage(item: Pick<LootItem, "itemId" | "slot" | "ilvl" | "uniqueId">, heroLevel: number): number {
  return weaponDamageRange(item, heroLevel).avg;
}

/** Formatiert einen Von–Bis-Schadensbereich kompakt auf Deutsch. */
export function formatDamageRange(min: number, max: number): string {
  const safeMin = Number.isFinite(min) ? Math.max(0, min) : 0;
  const safeMax = Number.isFinite(max) ? Math.max(safeMin, max) : safeMin;
  if (safeMax >= 20) {
    return `${Math.round(safeMin)}–${Math.round(safeMax)}`;
  }
  return `${safeMin.toFixed(1).replace(".", ",")}–${safeMax.toFixed(1).replace(".", ",")}`;
}

/** Relativer DPS-Faktor der Gattung (`damageMult × speedMult`). */
export function weaponBaseDpsFactor(arch: WeaponArchetype): number {
  return Math.round(arch.damageMult * arch.speedMult * 1000) / 1000;
}
