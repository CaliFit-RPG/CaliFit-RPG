import { ATTRIBUTE_ORDER, displayXp, type Attribute, type CharacterView } from "../engine";
import { freePoints } from "./capture";
import { STAT_ABBREV, type StatTone } from "./stil/stat-text";

const ATTR_NAME: Record<Attribute, string> = {
  STR: "Stärke",
  DEX: "Geschick",
  DEF: "Verteidigung",
  END: "Ausdauer",
};

const ATTR_TONE: Record<Attribute, StatTone> = {
  STR: "sta",
  DEX: "ges",
  DEF: "ver",
  END: "aus",
};

export type RewardStat = {
  readonly id: Attribute;
  readonly tone: StatTone;
  readonly swatch: string;
  readonly valueText: string;
  readonly spoken: string;
};

export type RewardSummary = {
  readonly xp: number;
  readonly xpTenths: number;
  readonly levelBefore: number;
  readonly levelAfter: number;
  readonly levelUp: boolean;
  readonly attributeDeltas: { readonly [A in Attribute]: number };
  readonly stats: readonly RewardStat[];
  readonly freeBefore: number;
  readonly freeAfter: number;
  readonly newPoints: number;
  readonly keysEarned?: number;
  readonly label: string;
};

/** Freie Punkte aus der Projektion. Dieselbe Formel wie die Charakterseite. */
export function openPoints(view: CharacterView): number {
  const spent = ATTRIBUTE_ORDER.reduce((sum, id) => sum + view.attributes[id].points, 0);
  return freePoints(view.level, spent);
}

/** Zwölf Strahlen, fest, ohne Animation. */
export function rayCrown(): string {
  const rays: string[] = [];
  for (let index = 0; index < 12; index += 1) {
    rays.push(`<polygon points="100,100 109,6 91,6" transform="rotate(${index * 30} 100 100)" />`);
  }
  return rays.join("");
}

/**
 * Unterschied zweier Projektionen. Keine zweite Rechnung:
 * XP, Eigenschaften, Stufe und neue freie Punkte kommen nur aus before/after.
 */
export function rewardSummary(before: CharacterView, after: CharacterView): RewardSummary {
  const xpTenths = after.lifetimeTenths - before.lifetimeTenths;
  const attributeDeltas = {} as { [A in Attribute]: number };
  for (const id of ATTRIBUTE_ORDER) {
    attributeDeltas[id] = after.attributes[id].total - before.attributes[id].total;
  }
  const stats = ATTRIBUTE_ORDER.filter((id) => attributeDeltas[id] !== 0).map((id) => statCopy(id, attributeDeltas[id]));
  const freeBefore = openPoints(before);
  const freeAfter = openPoints(after);
  const levelUp = after.level > before.level;
  const xp = displayXp(xpTenths);
  const newPoints = freeAfter - freeBefore;
  return {
    xp,
    xpTenths,
    levelBefore: before.level,
    levelAfter: after.level,
    levelUp,
    attributeDeltas,
    stats,
    freeBefore,
    freeAfter,
    newPoints,
    label: rewardLabel(levelUp, xp, stats, after.level, newPoints),
  };
}

function statCopy(id: Attribute, delta: number): RewardStat {
  const tone = ATTR_TONE[id];
  const word = delta < 0 ? "minus" : "plus";
  return {
    id,
    tone,
    swatch: STAT_ABBREV[tone],
    valueText: delta > 0 ? `+${delta}` : String(delta),
    spoken: `${ATTR_NAME[id]} ${word} ${Math.abs(delta)}`,
  };
}

function rewardLabel(levelUp: boolean, xp: number, stats: readonly RewardStat[], level: number, newPoints: number): string {
  const banner = levelUp ? "Level up" : "Geschafft";
  const middle = stats.length > 0 ? `, ${stats.map((row) => row.spoken).join(", ")}` : "";
  const tail = levelUp ? `, Level ${level}, ${pointWord(newPoints)}` : "";
  return `${banner}. ${xp} XP${middle}${tail}.`;
}

function pointWord(count: number): string {
  return count === 1 ? "ein Punkt" : `${count} Punkte`;
}
