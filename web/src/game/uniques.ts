import type { LootSlot } from "../engine/types";
import { eventItemById, isWinterMonth, type EventItemDef, type LegendaryPower, type LegendaryPowerId } from "./events-constants";

export { isWinterMonth, type LegendaryPower, type LegendaryPowerId };

/** Handgestaltete Trophäe. Eine je sichtbarem Gebiet, fest im Ereignis (inkl. unveränderlicher Legendärer Eigenschaft). */

export type UniqueItem = {
  readonly uniqueId: string;
  readonly name: string;
  readonly slot: LootSlot;
  readonly bonus: Readonly<Record<string, number>>;
  readonly areaId: 1 | 2 | 3 | 4 | 5;
  readonly bossStage: 20 | 40 | 60 | 80 | 100;
  readonly ilvl: number;
  readonly legendaryPower: LegendaryPower;
};

export type WorldUniqueItem = {
  readonly uniqueId: string;
  readonly name: string;
  readonly slot: LootSlot;
  readonly bonus: Readonly<Record<string, number>>;
  readonly ilvl: number;
  readonly legendaryPower: LegendaryPower;
};

export type AnyUniqueItem = UniqueItem | WorldUniqueItem;

export const UNIQUES: readonly UniqueItem[] = [
  {
    uniqueId: "laubwacht",
    name: "Laubwacht",
    slot: "umhang",
    areaId: 1,
    bossStage: 20,
    ilvl: 10,
    bonus: { life: 8, dmg: 4 },
    legendaryPower: {
      id: "laubwacht_idle_gold",
      title: "Waldläufer-Gold",
      icon: "🍃",
      summary: "+100 % Idle-Gold gegen Gegner aus dem Räuberwald.",
    },
  },
  {
    uniqueId: "wellenschild",
    name: "Wellenpanzer",
    slot: "ruestung",
    areaId: 2,
    bossStage: 40,
    ilvl: 18,
    bonus: { life: 10, magicFind: 8 },
    legendaryPower: {
      id: "wellenschild_puddle",
      title: "Rutschige Pfütze",
      icon: "💧",
      summary: "Bei Treffer 10 % Chance auf eine Pfütze: Gegner hat 5 s lang −50 % Trefferchance.",
    },
  },
  {
    uniqueId: "sturmherz",
    name: "Sturmherz",
    slot: "amulett",
    areaId: 3,
    bossStage: 60,
    ilvl: 25,
    bonus: { dmg: 12, life: 10, critChance: 6, magicFind: 8 },
    legendaryPower: {
      id: "sturmherz_lightning",
      title: "Himmelsblitz",
      icon: "⚡",
      summary: "Jeder Angriff hat 5 % Chance auf einen Blitz vom Himmel (10 % max. Gegner-LP Schaden).",
    },
  },
  {
    uniqueId: "moorlaeufer",
    name: "Moorläufer-Stiefel",
    slot: "schuhe",
    areaId: 4,
    bossStage: 80,
    ilvl: 28,
    bonus: { life: 10, dodge: 6, dmg: 6 },
    legendaryPower: {
      id: "moorlaeufer_jump",
      title: "Moor-Sprung",
      icon: "🐸",
      summary: "Alle 8 s im Kampf: Blubber-Sprung weicht dem nächsten Treffer sicher aus und verstärkt deinen nächsten Angriff um +40 % Schaden.",
    },
  },
  {
    uniqueId: "vulkanbrecher",
    name: "Vulkanbrecher",
    slot: "zweihand",
    areaId: 5,
    bossStage: 100,
    ilvl: 32,
    bonus: { dmg: 16, critDmg: 14, life: 12 },
    legendaryPower: {
      id: "vulkanbrecher_wave",
      title: "Vulkanschlag",
      icon: "🌋",
      summary: "Jeder 4. Angriff entfesselt eine Magma-Welle (+55 % Schaden + 3 s Verbrennung).",
    },
  },
];

/** Gebiets- & gegnerunabhängige Welt-Uniques mit sehr seltener Grunddropchance. */
export const WORLD_UNIQUES: readonly WorldUniqueItem[] = [
  {
    uniqueId: "donnerkeil",
    name: "Donnerkeil",
    slot: "waffe",
    ilvl: 15,
    bonus: { dmg: 10, critChance: 6, hit: 6 },
    legendaryPower: {
      id: "donnerkeil_stun",
      title: "Betäubender Schlag",
      icon: "💫",
      summary: "10 % Chance, Gegner bei Schlag 1,5 s zu betäuben (bei Bossen 2 %).",
    },
  },
  {
    uniqueId: "seelenfinder",
    name: "Seelenfinder",
    slot: "ring",
    ilvl: 12,
    bonus: {},
    legendaryPower: {
      id: "seelenfinder_drop",
      title: "Schatzresonanz",
      icon: "🔮",
      summary: "Lädt sich bei jedem im aktiven Kampf besiegten Monster auf (100/100). Das nächste Monster lässt garantiert einen Gegenstand mit +50 % Beuteglück fallen (ohne Truhe/Schlüssel).",
    },
  },
  {
    uniqueId: "zeitgreifer",
    name: "Zeitgreifer",
    slot: "handschuhe",
    ilvl: 16,
    bonus: { dmg: 7, dodge: 5, critChance: 4 },
    legendaryPower: {
      id: "zeitgreifer_skill",
      title: "5. Skill: Zeitsprung",
      icon: "⏳",
      summary: "Fügt einen 5. Skill über dem Helden hinzu: Friert den Gegner 2,5 s ein und halbiert sofort alle Skill-Abklingzeiten (18 s CD).",
    },
  },
  {
    uniqueId: "spiegelbollwerk",
    name: "Spiegelbollwerk",
    slot: "schild",
    ilvl: 24,
    bonus: { block: 14, armor: 5, thorns: 10 },
    legendaryPower: {
      id: "spiegelbollwerk_counter",
      title: "Gegenschlag-Aegis",
      icon: "🪞",
      summary: "Jeder erfolgreiche Block kontert sofort (70 % Helden-Schaden) und verstärkt deinen nächsten Treffer um +25 %.",
    },
  },
  {
    uniqueId: "glutherz",
    name: "Glutherz-Beinschienen",
    slot: "beine",
    ilvl: 28,
    bonus: { life: 11, critChance: 6, dodge: 5 },
    legendaryPower: {
      id: "glutherz_leech",
      title: "Lebensfunke",
      icon: "❤️‍🔥",
      summary: "Kritische Treffer heilen 3,5 % deiner max. LP (max. alle 1,2 s, im Boss-Zorn gedämpft).",
    },
  },
];

export const ALL_STANDARD_UNIQUES: readonly AnyUniqueItem[] = [...UNIQUES, ...WORLD_UNIQUES];

export function uniqueById(uniqueId: string | undefined): (AnyUniqueItem | EventItemDef) | undefined {
  return ALL_STANDARD_UNIQUES.find((item) => item.uniqueId === uniqueId) ?? eventItemById(uniqueId);
}

export function uniqueForStage(stage: number): UniqueItem | undefined {
  return UNIQUES.find((item) => item.bossStage === stage);
}
