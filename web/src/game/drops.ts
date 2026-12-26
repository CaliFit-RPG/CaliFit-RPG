import { newUlid } from "../engine/ulid";
import { LOOT_SLOTS, type LootItem, type LootSlot } from "../engine/types";
import { tierForLevel } from "./areas";
import { BONUS_KEYS, skillBonusKey, skillIdFromBonusKey, type BonusName } from "./bonus-keys";
import { mulberry32, type Rng } from "./fight";
import { SKILLS, SKILL_TIERS, type SkillId } from "./skills";

/**
 * Droptabelle in Hundertstel Prozent (100 % = 10 000).
 * 6 Seltenheitsstufen:
 * - Normal (0, Weiß): aktiv 60,0 % (Boss 45,0 %, Idle 75,0 %)
 * - Ungewöhnlich (1, Grün): aktiv 25,0 % (Boss 30,0 %, Idle 18,0 %)
 * - Magisch (2, Blau): aktiv 10,0 % (Boss 15,0 %, Idle 5,0 %)
 * - Selten (3, Gelb): aktiv 4,5 % (Boss 8,0 %, Idle 1,8 %)
 * - Episch (4, Lila): aktiv 0,4 % (Boss 1,6 %, Idle 0,17 %)
 * - Legendär (5, Orange/Gold): aktiv 0,1 % (Boss 0,4 %, Idle 0,03 %)
 * Innerhalb jeder Seltenheitsstufe gilt strikt: je mehr Eigenschaften (n), desto seltener.
 */
export const DROP_CELLS = [
  { quality: 0 as const, n: 1, normal: 6000, boss: 4500, idle: 7500 },
  { quality: 1 as const, n: 2, normal: 2000, boss: 2250, idle: 1440 },
  { quality: 1 as const, n: 3, normal: 500, boss: 750, idle: 360 },
  { quality: 2 as const, n: 2, normal: 650, boss: 900, idle: 330 },
  { quality: 2 as const, n: 3, normal: 280, boss: 450, idle: 135 },
  { quality: 2 as const, n: 4, normal: 70, boss: 150, idle: 35 },
  { quality: 3 as const, n: 3, normal: 280, boss: 460, idle: 112 },
  { quality: 3 as const, n: 4, normal: 125, boss: 240, idle: 50 },
  { quality: 3 as const, n: 5, normal: 45, boss: 100, idle: 18 },
  { quality: 4 as const, n: 4, normal: 26, boss: 96, idle: 11 },
  { quality: 4 as const, n: 5, normal: 11, boss: 48, idle: 5 },
  { quality: 4 as const, n: 6, normal: 3, boss: 16, idle: 1 },
  { quality: 5 as const, n: 5, normal: 7, boss: 28, idle: 2 },
  { quality: 5 as const, n: 6, normal: 3, boss: 12, idle: 1 },
] as const;

const HOUR_MS = 3_600_000;
const FULL_SET: readonly LootSlot[] = ["waffe", "schild", "umhang", "ruestung", "beine", "schuhe", "handschuhe", "ring", "ring", "amulett"];

/** Slot-Identität je Gegenstandskategorie (kein totes Blocken auf Nicht-Schilden). */
export const SLOT_SIDE_POOL: Readonly<Record<LootSlot, readonly BonusName[]>> = {
  waffe: ["hit", "critChance", "critDmg", "cdr", "gold", "magicFind", "life"],
  zweihand: ["critChance", "critDmg", "hit", "life", "cdr", "thorns", "gold"],
  schild: ["life", "armor", "thorns", "dodge", "cdr", "gold", "magicFind"],
  ruestung: ["armor", "thorns", "dodge", "dmg", "cdr", "gold", "magicFind"],
  beine: ["armor", "dodge", "thorns", "hit", "dmg", "gold", "magicFind"],
  schuhe: ["dodge", "hit", "armor", "cdr", "gold", "magicFind", "dmg"],
  handschuhe: ["hit", "critChance", "critDmg", "armor", "thorns", "cdr", "life"],
  umhang: ["armor", "dodge", "cdr", "thorns", "gold", "magicFind", "life", "dmg"],
  ring: ["critChance", "critDmg", "hit", "cdr", "life", "gold", "magicFind"],
  amulett: ["cdr", "critChance", "critDmg", "armor", "thorns", "gold", "magicFind", "life", "dmg"],
};

export function slotSidePool(slot: LootSlot, excludeKey?: string): BonusName[] {
  return SLOT_SIDE_POOL[slot].filter((key) => key !== excludeKey);
}

export type DropMode = boolean | "idle";

/** Gewicht je Zelle. Common füllt auf 100 % auf. Über 100 % werden die anderen anteilig gekürzt. Idle halbiert Magic Find. */
export function dropWeights(mode: DropMode, magicFindPercent: number): number[] {
  const mf = Number.isFinite(magicFindPercent) ? Math.max(0, magicFindPercent) : 0;
  const effMf = mode === "idle" ? mf * 0.5 : mf;
  const weights: number[] = [];
  let rest = 0;
  for (const cell of DROP_CELLS) {
    if (cell.n === 1) {
      weights.push(0);
      continue;
    }
    const factor = 10000 + effMf * (cell.n - 1) * 50;
    const base = mode === "idle" ? cell.idle : mode ? cell.boss : cell.normal;
    const weight = Math.round((base * factor) / 10000);
    weights.push(weight);
    rest += weight;
  }
  if (rest > 10000) {
    const exactShares: number[] = [0];
    const floored: number[] = [0];
    const remainders: { idx: number; rem: number }[] = [];
    let used = 0;
    for (let index = 1; index < weights.length; index += 1) {
      const exact = ((weights[index] ?? 0) * 10000) / rest;
      const base = Math.floor(exact);
      exactShares.push(exact);
      floored.push(base);
      used += base;
      remainders.push({ idx: index, rem: exact - base });
    }
    remainders.sort((left, right) => right.rem - left.rem || left.idx - right.idx);
    let leftover = 10000 - used;
    for (let i = 0; i < remainders.length && leftover > 0; i += 1) {
      const item = remainders[i];
      if (item !== undefined) {
        floored[item.idx] = (floored[item.idx] ?? 0) + 1;
        leftover -= 1;
      }
    }
    return floored;
  }
  weights[0] = 10000 - rest;
  return weights;
}

export function rollDrop(rng: Rng, mode: DropMode, magicFindPercent: number): { quality: LootItem["quality"]; n: number } {
  const weights = dropWeights(mode, magicFindPercent);
  let ticket = Math.floor(rng() * 10000);
  let chosen: (typeof DROP_CELLS)[number] = DROP_CELLS[0];
  for (let index = 0; index < DROP_CELLS.length; index += 1) {
    const weight = weights[index] ?? 0;
    const cell = DROP_CELLS[index];
    if (cell !== undefined && ticket < weight) {
      chosen = cell;
      break;
    }
    ticket -= weight;
  }
  return { quality: chosen.quality, n: chosen.n };
}

/** Anzahl gedroppter Teile pro einzelnem Gegner (0..7: je 10 %, Anführer/Boss 8: 1 + 20 % + 20 %). */
export function mobDropCounts(rng: Rng): readonly number[] {
  const counts: number[] = [];
  for (let foe = 0; foe < 8; foe += 1) {
    counts.push(rng() < 0.1 ? 1 : 0);
  }
  let leaderDrops = 1;
  if (rng() < 0.2) {
    leaderDrops += 1;
    if (rng() < 0.2) {
      leaderDrops += 1;
    }
  }
  counts.push(leaderDrops);
  return counts;
}

export function mobDropCountsForSeed(seed: number): readonly number[] {
  return mobDropCounts(mulberry32(seed));
}

export type MobDropPreview = {
  readonly slot: LootSlot;
  readonly ilvl: number;
};

/** Bestimmt deterministisch je Welle die späteren Item-Symbole (ohne Seltenheitsfarbe), synchron zu `rollChest`. */
export function mobDropSlotsForSeed(input: {
  seed: number;
  boss: boolean;
  magicFindPercent: number;
  level: number;
  ilvl: number;
  waves?: number;
}): readonly (readonly MobDropPreview[])[] {
  const counts = mobDropCountsForSeed(input.seed);
  const items = rollChest({
    won: true,
    keyed: true,
    boss: input.boss,
    magicFindPercent: input.magicFindPercent,
    level: input.level,
    ilvl: input.ilvl,
    seed: input.seed,
    nowMs: 1,
  });
  let offset = 0;
  const perRawWave = counts.map((count) => {
    const slice = items.slice(offset, offset + count).map((item) => ({
      slot: item.slot,
      ilvl: item.ilvl,
    }));
    offset += count;
    return slice;
  });
  if (input.waves === 5) {
    return [
      [...(perRawWave[0] ?? []), ...(perRawWave[1] ?? [])],
      [...(perRawWave[2] ?? []), ...(perRawWave[3] ?? [])],
      [...(perRawWave[4] ?? []), ...(perRawWave[5] ?? [])],
      [...(perRawWave[6] ?? []), ...(perRawWave[7] ?? [])],
      [...(perRawWave[8] ?? [])],
    ];
  }
  return perRawWave;
}

/** Acht normale Gegner je 10 %, der Anführer sicher einen, dann 20 % und noch einmal 20 %. */
export function chestPlan(rng: Rng, boss: boolean): boolean[] {
  const counts = mobDropCounts(rng);
  const planned: boolean[] = [];
  for (let foe = 0; foe < counts.length; foe += 1) {
    const count = counts[foe] ?? 0;
    const isLeader = foe === counts.length - 1;
    for (let k = 0; k < count; k += 1) {
      planned.push(isLeader ? boss : false);
    }
  }
  return planned;
}

export function chestCount(rng: Rng): number {
  return chestPlan(rng, false).length;
}

export function rollChest(input: {
  won: boolean;
  keyed: boolean;
  boss: boolean;
  magicFindPercent: number;
  level: number;
  ilvl: number;
  seed: number;
  nowMs: number;
}): LootItem[] {
  if (!input.won || !input.keyed) {
    return [];
  }
  const rng = mulberry32(input.seed);
  return chestPlan(rng, input.boss).map((boss, index) =>
    makeItem(rng, {
      slot: randomSlot(rng),
      drop: rollDrop(rng, boss, input.magicFindPercent),
      ilvl: input.ilvl,
      heroLevel: input.level,
      nowMs: input.nowMs + index,
    }),
  );
}

/** Gekaufte Gold-Truhe: garantiert 1–3 reguläre Gegenstände (30 % 1, 55 % 2, 15 % 3). */
export function rollBoughtChest(input: {
  magicFindPercent: number;
  level?: number;
  ilvl: number;
  seed: number;
  nowMs: number;
}): LootItem[] {
  const rng = mulberry32(input.seed);
  const roll = rng();
  const count = roll < 0.3 ? 1 : roll < 0.85 ? 2 : 3;
  return Array.from({ length: count }, (_, index) =>
    makeItem(rng, {
      slot: randomSlot(rng),
      drop: rollDrop(rng, false, input.magicFindPercent),
      ilvl: input.ilvl,
      heroLevel: input.level,
      nowMs: input.nowMs + index,
    }),
  );
}

/** Garantiert genau einen regulären Gegenstand mit +50 % Beuteglück-Bonus (Seelenfinder bei 100/100 Ladungen). */
export function rollRingBonusItem(input: {
  boss: boolean;
  magicFindPercent: number;
  level?: number;
  ilvl: number;
  seed: number;
  nowMs: number;
}): LootItem {
  const rng = mulberry32(((input.seed ^ 0x4f1bbcdc) >>> 0));
  return makeItem(rng, {
    slot: randomSlot(rng),
    drop: rollDrop(rng, input.boss, Math.max(0, input.magicFindPercent) + 50),
    ilvl: Math.max(1, input.ilvl),
    heroLevel: input.level,
    nowMs: input.nowMs,
  });
}

/** Garantierte Wochenboss-Belohnung: 1 magischer (65 %), seltener (30 %) oder epischer (5 %) Gegenstand auf Gebiets-/Heldenstufe (+Skill begrenzt durch Heldenlevel). */
export function rollFamilyBossLoot(input: { ilvl: number; level?: number; seed: number; nowMs: number }): LootItem {
  const rng = mulberry32(((input.seed ^ 0x9e3779b1) >>> 0));
  const roll = rng();
  const quality: 2 | 3 | 4 = roll < 0.05 ? 4 : roll < 0.35 ? 3 : 2;
  const n = affixCount(quality, rng);
  return makeItem(rng, {
    slot: randomSlot(rng),
    drop: { quality, n },
    ilvl: Math.max(1, Math.min(500, input.ilvl)),
    heroLevel: input.level,
    nowMs: input.nowMs,
  });
}

/** Tatsächlich vergangene volle Stunden seit `fromMs` (unabhängig vom UTC-Stundenwechsel). */
export function fullHours(fromMs: number, toMs: number): number[] {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) {
    return [];
  }
  const count = Math.floor((toMs - fromMs) / HOUR_MS);
  if (count <= 0) {
    return [];
  }
  const start = Math.floor(fromMs / HOUR_MS);
  const hours: number[] = [];
  for (let index = 0; index < count; index += 1) {
    hours.push(start + index);
  }
  return hours;
}

export function hourSeed(personId: string, hour: number): number {
  let hash = 2166136261 ^ (hour >>> 0);
  for (let index = 0; index < personId.length; index += 1) {
    hash ^= personId.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export const IDLE_DROP_CHANCE = 0.05;
/** Spätestens nach 35 leeren vollen Stunden greift der Pity-Schutz (garantierter Drop in Stunde 36 -> ~5,9 % Ø-Rate, seltener & schlichter als aktives Spielen). */
export const IDLE_PITY_HOURS = 36;

export function rollIdle(input: {
  personId: string;
  fromMs: number;
  toMs: number;
  level: number;
  ilvl: number;
  magicFindPercent: number;
  priorDryHours?: number;
}): LootItem[] {
  const found: LootItem[] = [];
  let dryHours = Number.isFinite(input.priorDryHours) ? Math.max(0, Math.floor(input.priorDryHours ?? 0)) : 0;
  for (const hour of fullHours(input.fromMs, input.toMs)) {
    const rng = mulberry32(hourSeed(input.personId, hour));
    const rolled = rng();
    const pity = dryHours + 1 >= IDLE_PITY_HOURS;
    if (rolled >= IDLE_DROP_CHANCE && !pity) {
      dryHours += 1;
      continue;
    }
    dryHours = 0;
    found.push(
      makeItem(rng, {
        slot: randomSlot(rng),
        drop: rollDrop(rng, "idle", input.magicFindPercent),
        ilvl: input.ilvl,
        heroLevel: input.level,
        nowMs: hour * HOUR_MS,
      }),
    );
  }
  return found;
}

export function welcomeItems(personId: string, nowMs: number): LootItem[] {
  const rng = mulberry32(hourSeed(`welcome:${personId}`, 1));
  const items: LootItem[] = [];
  for (let index = 0; index < 3; index += 1) {
    items.push(
      makeItem(rng, {
        slot: randomSlot(rng),
        drop: { quality: 0, n: 1 },
        ilvl: 1,
        nowMs: nowMs + index,
      }),
    );
  }
  return items;
}

/** Zehn Teile, Schild-Satz. Anzahl der Eigenschaften nach der normalen Spalte. */
export function rollFullSet(quality: LootItem["quality"], rng: Rng, level: number): LootItem[] {
  return FULL_SET.map((slot, index) =>
    makeItem(rng, {
      slot,
      drop: { quality, n: affixCount(quality, rng) },
      ilvl: level,
      nowMs: index + 1,
    }),
  );
}

/** Anzahl innerhalb der Seltenheit, normale Spalte. Der volle Satz folgt ihr, nicht der Boss-Spalte. */
function affixCount(quality: LootItem["quality"], rng: Rng): number {
  if (quality === 0) {
    return 1;
  }
  if (quality === 1) {
    return pick(rng, [
      [2, 8000],
      [3, 2000],
    ]);
  }
  if (quality === 2) {
    return pick(rng, [
      [2, 6500],
      [3, 2800],
      [4, 700],
    ]);
  }
  if (quality === 3) {
    return pick(rng, [
      [3, 6222],
      [4, 2778],
      [5, 1000],
    ]);
  }
  if (quality === 4) {
    return pick(rng, [
      [4, 6500],
      [5, 2750],
      [6, 750],
    ]);
  }
  return pick(rng, [
    [5, 7000],
    [6, 3000],
  ]);
}

/** Ein Gegenstand mit festem Platz. Zweihand verdoppelt die gewürfelten Prozent. */
export function rollPiece(seed: number, slot: LootSlot, quality: LootItem["quality"], n: number, ilvl: number): LootItem {
  return makeItem(mulberry32(seed), { slot, drop: { quality, n }, ilvl, nowMs: 1 });
}

/** Seltene Chance je geeignetem Neben-Roll ab Blau (n >= 3), eine bereits gewürfelte Eigenschaft (ohne Block/Skills) doppelt zu rollen und zu summieren. */
export const DOUBLE_ROLL_CHANCE = 0.06;

/** Alle Fähigkeiten, deren Skillbaum auf dieser Gegenstandsstufe bereits erreichbar ist. */
export function eligibleSkillAffixIds(ilvl: number): readonly SkillId[] {
  const safeLevel = Number.isFinite(ilvl) ? Math.max(1, Math.floor(ilvl)) : 1;
  const allowed = SKILLS.filter((skill) => safeLevel >= SKILL_TIERS[skill.tier].minLevel).map((skill) => skill.id);
  return allowed.length > 0 ? allowed : ["charge"];
}

function statUpperBound(key: string): number {
  const cap = BONUS_KEYS[key as BonusName]?.cap;
  return cap !== null && cap !== undefined ? Math.min(100, cap) : 100;
}

function makeItem(
  rng: Rng,
  input: { slot: LootSlot; drop: { quality: LootItem["quality"]; n: number }; ilvl: number; heroLevel?: number; nowMs: number },
): LootItem {
  const ilvl = Math.max(1, input.ilvl);
  const tier = tierForLevel(ilvl);
  const main = mainKey(input.slot, rng);
  // Höhere Tiers haben garantiert mindestens 1 Eigenschaft ihres eigenen Tiers; alle übrigen würfeln frei bis zum Item-Tier.
  const guaranteedIndex = tier > 1 ? Math.floor(rng() * input.drop.n) : -1;
  const bonus: Record<string, number> = {};
  bonus[main] = Math.min(statUpperBound(main), doubled(input.slot, rollTierStat(tier, main, true, rng, guaranteedIndex === 0 ? tier : undefined)));
  if (input.slot === "schild" && input.drop.quality >= 2 && bonus.block !== undefined) {
    bonus.block = Math.min(statUpperBound("block"), bonus.block + (input.drop.quality - 1));
  }
  const pool = slotSidePool(input.slot, main);
  const doubleRolledKeys = new Set<string>();
  let skillAffixAdded = false;
  for (let index = 1; index < input.drop.n; index += 1) {
    if (input.drop.quality >= 2 && input.drop.n >= 3 && index >= 2 && index !== guaranteedIndex && !skillAffixAdded && rng() < 0.14) {
      skillAffixAdded = true;
      const skillLevelCap = input.heroLevel !== undefined ? Math.min(ilvl, Math.max(1, input.heroLevel)) : ilvl;
      const skillPool = eligibleSkillAffixIds(skillLevelCap);
      const skillId = skillPool[Math.floor(rng() * skillPool.length)] ?? "charge";
      const maxRoll = tier >= 11 ? 3 : tier >= 4 ? 2 : 1;
      bonus[skillBonusKey(skillId)] = 1 + Math.floor(rng() * maxRoll);
      continue;
    }
    if (input.drop.quality >= 2 && input.drop.n >= 3) {
      const minExtraTier = guaranteedIndex === index ? tier : Math.max(1, tier - 2);
      const repeatCandidates = Object.keys(bonus).filter((k) => {
        if (k === "block" || skillIdFromBonusKey(k) !== null || doubleRolledKeys.has(k)) {
          return false;
        }
        const minExtra = doubled(input.slot, tierSpan(minExtraTier, k, false)[0]);
        return (bonus[k] ?? 0) + minExtra <= statUpperBound(k);
      });
      if (repeatCandidates.length > 0 && rng() < DOUBLE_ROLL_CHANCE) {
        const pickedRepeat = repeatCandidates[Math.floor(rng() * repeatCandidates.length)] ?? repeatCandidates[0];
        if (pickedRepeat !== undefined) {
          const extra = doubled(input.slot, rollTierStat(tier, pickedRepeat, false, rng, guaranteedIndex === index ? tier : undefined));
          bonus[pickedRepeat] = Math.min(statUpperBound(pickedRepeat), (bonus[pickedRepeat] ?? 0) + extra);
          doubleRolledKeys.add(pickedRepeat);
          continue;
        }
      }
    }
    const pickAt = Math.floor(rng() * pool.length);
    const key = pool.splice(pickAt, 1)[0] ?? "gold";
    bonus[key] = Math.min(statUpperBound(key), doubled(input.slot, rollTierStat(tier, key, false, rng, guaranteedIndex === index ? tier : undefined)));
  }
  return {
    itemId: noiseUlid(rng, input.nowMs),
    slot: input.slot,
    ilvl,
    quality: input.drop.quality,
    bonus,
  };
}

/** Alle zehn Klassen. Der Nachtrag sagt „zufällig aus 9“ und nennt die fehlende nicht. */
function randomSlot(rng: Rng): LootSlot {
  return LOOT_SLOTS[Math.floor(rng() * LOOT_SLOTS.length)] ?? "waffe";
}

function mainKey(slot: LootSlot, rng: Rng): "dmg" | "life" | "block" {
  if (slot === "schild") {
    return "block";
  }
  if (slot === "waffe" || slot === "zweihand" || slot === "handschuhe" || slot === "ring") {
    return "dmg";
  }
  if (slot === "ruestung" || slot === "beine" || slot === "schuhe") {
    return "life";
  }
  return rng() < 0.5 ? "dmg" : "life";
}

/**
 * Min- und Max-Spanne einer Eigenschaft je Tier (T1 = Räuberwald, T2 = Piratenküste, T3 = Windgebirge, T4 = Modder-Moor, ..., T25).
 * Streng monoton über alle 25 Tiers mit sanfter sublinearer Steigung ab T4 (`step^0.78`), damit kein T4-Plateau und kein T15+-Cap-Stau entsteht.
 */
export function tierSpan(tier: number, key: string, isMain: boolean): readonly [number, number] {
  const t = Math.max(1, Math.min(25, Math.floor(tier)));
  const step = Math.max(0, t - 3);
  const curve = step === 0 ? 0 : Math.pow(step, 0.78);
  if (key === "block") {
    if (isMain) {
      if (t === 1) return [6, 10];
      if (t === 2) return [10, 15];
      if (t === 3) return [15, 20];
      return [15 + Math.round(curve * 1.35), 20 + Math.round(curve * 1.65)];
    }
    if (t === 1) return [1, 2];
    if (t === 2) return [2, 3];
    if (t === 3) return [3, 5];
    return [3 + Math.max(1, Math.round(curve * 0.5)), 5 + Math.max(1, Math.round(curve * 0.55))];
  }
  if (key === "armor") {
    if (t === 1) return [1, 2];
    if (t === 2) return [2, 4];
    if (t === 3) return [4, 6];
    return [4 + Math.max(1, Math.round(curve * 0.65)), 6 + Math.max(1, Math.round(curve * 0.9))];
  }
  if (key === "cdr") {
    if (t === 1) return [1, 2];
    if (t === 2) return [2, 4];
    if (t === 3) return [4, 6];
    return [4 + Math.max(1, Math.round(curve * 0.68)), 6 + Math.max(1, Math.round(curve * 0.9))];
  }
  if (key === "thorns") {
    if (t === 1) return [3, 6];
    if (t === 2) return [6, 10];
    if (t === 3) return [10, 14];
    return [10 + Math.round(curve * 1.4), 14 + Math.round(curve * 1.8)];
  }
  if (key === "magicFind") {
    if (t === 1) return [2, 6];
    if (t === 2) return [6, 10];
    if (t === 3) return [10, 14];
    return [10 + Math.round(curve * 1.5), 14 + Math.round(curve * 1.9)];
  }
  if (key === "critDmg") {
    if (t === 1) return [3, 6];
    if (t === 2) return [6, 10];
    if (t === 3) return [10, 15];
    return [10 + Math.round(curve * 1.65), 15 + Math.round(curve * 2.05)];
  }
  if (key === "dodge" || key === "hit") {
    if (t === 1) return [1, 3];
    if (t === 2) return [3, 5];
    if (t === 3) return [5, 7];
    return [5 + Math.max(1, Math.round(curve * 0.72)), 7 + Math.max(1, Math.round(curve * 0.9))];
  }
  if (key === "critChance") {
    if (t === 1) return [1, 3];
    if (t === 2) return [3, 5];
    if (t === 3) return [5, 8];
    return [5 + Math.max(1, Math.round(curve * 0.8)), 8 + Math.max(1, Math.round(curve * 0.9))];
  }
  if (key === "gold") {
    if (t === 1) return [2, 5];
    if (t === 2) return [5, 8];
    if (t === 3) return [8, 12];
    return [8 + Math.round(curve * 1.25), 12 + Math.round(curve * 1.6)];
  }
  if (isMain) {
    if (t === 1) return [1, 4];
    if (t === 2) return [4, 7];
    if (t === 3) return [7, 10];
    return [7 + Math.round(curve * 1.15), 10 + Math.round(curve * 1.55)];
  }
  if (t === 1) return [1, 3];
  if (t === 2) return [3, 5];
  if (t === 3) return [5, 8];
  return [5 + Math.max(1, Math.round(curve * 0.9)), 8 + Math.max(1, Math.round(curve * 1.1))];
}

/**
 * Würfelt das Tier einer einzelnen Eigenschaft aus dem Fenster [max(1, T-2) .. T].
 * Hält den Anteil des eigenen Tiers auf allen Stufen stabil bei ~65 % (keine Verwässerung bei T10+).
 */
export function rollAffixTier(itemTier: number, rng: Rng): number {
  const maxTier = Math.max(1, Math.floor(itemTier));
  if (maxTier <= 1) {
    return 1;
  }
  if (maxTier === 2) {
    return pick(rng, [
      [2, 65],
      [1, 35],
    ]);
  }
  return pick(rng, [
    [maxTier, 65],
    [maxTier - 1, 25],
    [maxTier - 2, 10],
  ]);
}

/** Würfelt einen zufälligen Wert im [min, max]-Rahmen eines für dieses Item zulässigen Eigenschafts-Tiers. */
export function rollTierStat(itemTier: number, key: string, isMain: boolean, rng: Rng, forcedTier?: number): number {
  const affixTier = forcedTier ?? rollAffixTier(itemTier, rng);
  const [min, max] = tierSpan(affixTier, key, isMain);
  return Math.max(1, span(rng, min, max));
}

function doubled(slot: LootSlot, value: number): number {
  return slot === "zweihand" ? Math.min(100, Math.round(value * 2.05)) : value;
}

function span(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick(rng: Rng, table: readonly (readonly [number, number])[]): number {
  const total = table.reduce((sum, entry) => sum + entry[1], 0);
  let ticket = Math.floor(rng() * total);
  let chosen = table[0]?.[0] ?? 3;
  for (const [value, weight] of table) {
    if (ticket < weight) {
      chosen = value;
      break;
    }
    ticket -= weight;
  }
  return chosen;
}

function noiseUlid(rng: Rng, nowMs: number): string {
  const noise = new Uint8Array(10);
  for (let index = 0; index < noise.length; index += 1) {
    noise[index] = Math.floor(rng() * 256);
  }
  return newUlid(Math.max(0, nowMs), noise);
}
