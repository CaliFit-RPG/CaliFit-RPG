import { monsterLevel } from "../game/areas";
import { CONTACT, HERO_X, LOGICAL_W, type FightCompanionConfig } from "../game/fight";
import { simulateLoadout } from "../game/fight-skills";
import type { HeroStats } from "../game/hero";
import type { SkillId } from "../game/skills";

const TILE = 420;

/** Parallaxe bleibt im Kachelausschnitt, damit der Weg keine Lücke zeigt. */
export function parallaxOffset(travel: number, factor: number, reduced: boolean): number {
  if (reduced) {
    return 0;
  }
  return -Math.round(((travel * factor) % TILE + TILE) % TILE);
}

export function foeLeftPercent(gap: number): number {
  return ((HERO_X * LOGICAL_W + gap + CONTACT) / LOGICAL_W) * 100;
}

export function shownGold(winGold: number, chest: number, open: boolean): number {
  return open ? winGold + chest : winGold;
}

export function playStage(offered: number, picked: number | null, forced: number | null): number {
  if (forced !== null && forced >= 1 && forced <= 500) {
    return Math.floor(forced);
  }
  const choice = picked ?? offered;
  return Math.min(offered, Math.max(1, choice));
}

export function durationSeconds(elapsed: number): number {
  return Math.min(1800, Math.max(1, Math.round(elapsed)));
}

export type SkillSlot = {
  readonly id: "charge" | "breath";
  readonly label: string;
  readonly aria: string;
  readonly testId: "skill-1" | "skill-2";
};

/** Vier Plätze. Leer bleibt gesperrt, bis eine Auswahl die Liste füllt. */
export const SKILL_SLOTS: readonly (SkillSlot | null)[] = [
  { id: "charge", label: "Ansturm", aria: "Ansturm", testId: "skill-1" },
  { id: "breath", label: "Heilung", aria: "Heilung", testId: "skill-2" },
  null,
  null,
];

/** Drei Beutelgrößen am Wochenvorrat: klein, mittel, voll. */
export function pouchSize(gold: number, weekly: number): 1 | 2 | 3 {
  if (weekly <= 0 || gold * 3 <= weekly) {
    return 1;
  }
  if (gold * 3 <= weekly * 2) {
    return 2;
  }
  return 3;
}

/** Pfad von Etappe 1 bis zum weiter entfernten von Wand und Angebot. */
export function trailFlags(wallStage: number, offered: number): { end: number; sleep: number; hero: number } {
  const end = Math.max(1, wallStage, offered);
  const sleep = trailPercent(Math.max(1, wallStage), end);
  let hero = trailPercent(offered, end);
  if (wallStage >= 1 && Math.abs(hero - sleep) < 18) {
    hero = sleep > 50 ? Math.max(0, sleep - 18) : Math.min(100, sleep + 18);
  }
  return { end, sleep, hero };
}

function trailPercent(stage: number, end: number): number {
  if (end <= 1) {
    return 0;
  }
  const clamped = Math.min(end, Math.max(1, stage));
  return ((clamped - 1) / (end - 1)) * 100;
}

/** Schätzt die Schwierigkeit aus drei deterministischen Loadout-Simulationen. */
export function estimateMissionDifficulty(params: {
  readonly hero: HeroStats;
  readonly stage: number;
  readonly boss: boolean;
  readonly slots: readonly (SkillId | null)[];
  readonly passiveSlots?: readonly (SkillId | null)[];
  readonly skillLevels?: Readonly<Partial<Record<SkillId, number>>>;
  readonly uniques?: readonly string[];
  readonly winterSeason?: boolean;
  readonly companion?: FightCompanionConfig | null;
  readonly extraRunSpeedPct?: number;
}): "easy" | "fair" | "hard" {
  let wins = 0;
  const opts = {
    uniques: params.uniques,
    winterSeason: params.winterSeason,
    companion: params.companion,
    extraRunSpeedPct: params.extraRunSpeedPct,
    passiveSlots: params.passiveSlots,
  };
  for (const seed of [11, 22, 33]) {
    if (simulateLoadout(params.hero, params.stage, seed, params.boss, params.slots, params.skillLevels, opts).won) {
      wins += 1;
    }
  }
  if (wins >= 3 || (!params.boss && params.hero.level >= monsterLevel(params.stage) + 5 && wins >= 2)) {
    return "easy";
  }
  if (wins >= 1) {
    return "fair";
  }
  return "hard";
}

/** Liefert nach Niederlage eine gezielte Diagnose + Verbesserungstipp. */
export function diagnoseMissionDefeat(params: {
  readonly heroLevel: number;
  readonly stage: number;
  readonly waveIndex: number;
  readonly totalWaves: number;
  readonly foeHp: number;
  readonly foeMax: number;
  readonly durationS: number;
}): { readonly summary: string; readonly tip: string } {
  const foeLv = monsterLevel(params.stage);
  const foePct = params.foeMax > 0 ? Math.max(1, Math.round((params.foeHp / params.foeMax) * 100)) : 0;
  const onBoss = params.waveIndex >= params.totalWaves;
  const shownWave = Math.max(1, Math.min(params.totalWaves, params.waveIndex));
  const summary = onBoss
    ? `Boss (${foePct}% LP übrig) · Welle ${params.totalWaves}/${params.totalWaves}`
    : `Welle ${shownWave}/${params.totalWaves} (${foePct}% LP) · St. ${params.heroLevel} vs St. ${foeLv}`;
  let tip: string;
  if (params.heroLevel + 2 < foeLv) {
    tip = `Training & Heldenstufe erhöhen (Gegner St. ${foeLv}).`;
  } else if (params.durationS < 12) {
    tip = "Mehr Leben (Ausdauer) & Schutz (Verteidigung/Rüstung) für längeres Durchhalten.";
  } else if (onBoss && foePct <= 25) {
    tip = "Knapp! Heilung oder Schild im Kampf gezielt auslösen oder Waffe stärken.";
  } else {
    tip = "Waffe oder Fähigkeiten aufwerten — oder frühere Missionen spielen.";
  }
  return { summary, tip };
}
