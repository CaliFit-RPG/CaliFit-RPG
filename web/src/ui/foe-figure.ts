import { markupPeakY } from "../bilderbuch/foe-kit";
import { foeMarkup } from "../bilderbuch/foe-draw";
import type { FamilyBossId } from "../game/boss-skills";
import { kindFor, speciesById, type FoeMove, type FoeRole } from "../game/monsters";

const SLIMES = ["#5bc95b", "#4aa3e0", "#e07a3a"] as const;
const LEADER_COLOR = "#7a4bb8";

export type FoeFigure = {
  readonly html: string | null;
  readonly color: string;
  readonly kindId: string;
  readonly move: FoeMove;
  readonly role: FoeRole | "slime";
  readonly crownPx: number | null;
};

/** Lebensleiste über der Zeichnung: (Boxhöhe der Grafik − top) · Maßstab + 2 px. */
export function crownPx(top: number, role: FoeRole): number {
  if (role === "boss") {
    return Math.round((((220 - top) * 300) / 220 + 2) * 10) / 10;
  }
  const scale = role === "leader" ? 1.6 : 1;
  return Math.round(((100 - top) * scale + 2) * 10) / 10;
}

/** Leiste aus der echten Oberkante, mit einem kleinen Puffer gegen Rundung. */
export function figureCrown(html: string, role: FoeRole): number {
  const peak = markupPeakY(html);
  const safe = Number.isFinite(peak) ? Math.max(0, peak - 0.25) : 0;
  return crownPx(safe, role);
}

export function foeFigure(stage: number, index: number): FoeFigure {
  const color = index === 9 ? LEADER_COLOR : (SLIMES[(index - 1) % SLIMES.length] ?? SLIMES[0]);
  const kind = kindFor(stage, index);
  if (!kind) {
    return { html: null, color, kindId: "slime", move: "wobble", role: "slime", crownPx: null };
  }
  const species = speciesById(kind.kindId);
  const visualVariant = kind.role === "leader" ? 2 : kind.variant;
  const html = foeMarkup(kind.kindId, visualVariant, kind.role);
  return {
    html,
    color,
    kindId: kind.kindId,
    move: species?.move ?? "wobble",
    role: kind.role,
    crownPx: html ? figureCrown(html, kind.role) : null,
  };
}

const WINTER_WAVES: readonly { kindId: string; move: FoeMove; role: FoeRole }[] = [
  { kindId: "schneewicht", move: "hop", role: "normal" },
  { kindId: "lebkuchen", move: "wobble", role: "normal" },
  { kindId: "geschenkwicht", move: "hop", role: "normal" },
  { kindId: "eiszapfen", move: "sway", role: "normal" },
  { kindId: "frostbart", move: "sway", role: "boss" },
];

export function winterFoeFigure(index: number, goldenWave4 = false): FoeFigure {
  const wave =
    index === 4 && goldenWave4
      ? { kindId: "goldschneemann", move: "wobble" as const, role: "normal" as const }
      : WINTER_WAVES[Math.max(0, Math.min(WINTER_WAVES.length - 1, index - 1))] ?? WINTER_WAVES[0];
  const html = foeMarkup(wave.kindId, ((index - 1) % 3) as 0 | 1 | 2, wave.role);
  return {
    html,
    color: wave.role === "boss" ? "#d94e4e" : goldenWave4 && index === 4 ? "#ffd859" : "#4aa3e0",
    kindId: wave.kindId,
    move: wave.move,
    role: wave.role,
    crownPx: html ? figureCrown(html, wave.role) : null,
  };
}

const FAMILY_BOSS_MOVES: Record<FamilyBossId, FoeMove> = {
  borkengolem: "wobble",
  flutkrake: "sway",
  donnergreif: "hop",
  sumpfhydra: "sway",
  magmakoloss: "wobble",
};

export function familyBossFigure(bossId: FamilyBossId): FoeFigure {
  const html = foeMarkup(bossId, 0, "boss");
  return {
    html,
    color: "#d94e4e",
    kindId: bossId,
    move: FAMILY_BOSS_MOVES[bossId] ?? "wobble",
    role: "boss",
    crownPx: html ? figureCrown(html, "boss") : null,
  };
}
