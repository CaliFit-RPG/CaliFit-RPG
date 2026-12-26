import { envelopeAccepted, livingEntries, type Exercise, type GameEvent } from "../engine";
import { eventsForPerson, memoFrozen } from "../engine/memo";

export const COMPANION_IDS = ["glutloewe", "silberluchs", "schildkroete", "sterneneule", "phoenixkueken"] as const;
export type CompanionId = (typeof COMPANION_IDS)[number];
export type CompanionStage = 1 | 2 | 3 | 4;

export const COMPANION_STAGE_LABELS: Readonly<Record<CompanionStage, string>> = {
  1: "Jungtier",
  2: "Gefährte",
  3: "Wächter",
  4: "Meister",
};

export const MAX_COMPANION_LEVEL = 99;
export const MAX_COMPANION_SKILL_LEVEL = 5;
export const COMPANION_ROW_UNLOCK_LEVELS: Readonly<Record<1 | 2 | 3 | 4, number>> = {
  1: 1,
  2: 8,
  3: 18,
  4: 32,
};

export const COMPANION_ROW_TITLES: Readonly<Record<1 | 2 | 3 | 4, string>> = {
  1: "St. 1 · Grund-Aura",
  2: "St. 8 · Begleiter-Zauber",
  3: "St. 18 · Spezialisierung",
  4: "St. 32 · Meister-Segen",
};

export type CompanionSkillIcon =
  | "sword"
  | "fury"
  | "roar"
  | "spark"
  | "crit"
  | "speed"
  | "crown"
  | "dodge"
  | "armor"
  | "thorns"
  | "shield"
  | "cdr"
  | "heart"
  | "clock"
  | "gold"
  | "chest"
  | "wind"
  | "sun";

export type CompanionAuraBonus = {
  readonly dmg?: number;
  readonly life?: number;
  readonly armor?: number;
  readonly dodge?: number;
  readonly block?: number;
  readonly cdr?: number;
  readonly thorns?: number;
  readonly hit?: number;
  readonly critChance?: number;
  readonly critDmg?: number;
  readonly gold?: number;
  readonly magicFind?: number;
  readonly runSpeed?: number;
};

export type CompanionSpellKind =
  | "dmgBuff"
  | "nextHit"
  | "rateBuff"
  | "critBuff"
  | "shield"
  | "drBuff"
  | "healPct"
  | "cdTrim"
  | "tailwind"
  | "ashHeal";

export type CompanionSpellSpec = {
  readonly id: string;
  readonly kind: CompanionSpellKind;
  readonly label: string;
  readonly cdS: number;
  readonly durationS?: number;
  readonly value: number;
  readonly secondary?: number;
};

export type CompanionSkillDef = {
  readonly id: string;
  readonly companionId: CompanionId;
  readonly row: 1 | 2 | 3 | 4;
  readonly kind: "aura" | "spell";
  readonly name: string;
  readonly icon: CompanionSkillIcon;
  readonly tradeoff?: boolean;
  readonly penaltySummary?: string;
  readonly aura?: (lv: number) => CompanionAuraBonus;
  readonly spell?: (lv: number, powerMult: number) => CompanionSpellSpec;
  readonly spellPowerPct?: (lv: number) => number;
  readonly effectSummary: (lv: number, levelMult?: number) => string;
};

export type CompanionDef = {
  readonly id: CompanionId;
  readonly name: string;
  readonly exercise: Exercise;
  readonly exerciseLabel: string;
  readonly unitLabel: string;
  readonly accent: string;
  readonly roleLabel: string;
  readonly milestones: readonly number[];
};

const MILESTONE_MULT: Readonly<Record<Exercise, number>> = {
  PUSHUP: 1.0,
  SQUAT: 1.33,
  SITUP: 1.33,
  PLANK: 2.67,
  JOG: 0.333,
};

/** Baut 99 kumulierte Meilensteine passend zur Langzeit-XP-Kurve des Helden bis Stufe 99. */
function buildCompanionMilestones(exercise: Exercise): readonly number[] {
  const mult = MILESTONE_MULT[exercise];
  const minStep = exercise === "JOG" ? 5 : 10;
  const out: number[] = [0];
  for (let lv = 2; lv <= MAX_COMPANION_LEVEL; lv += 1) {
    const s = lv - 1;
    const basePushups = 28 * Math.pow(s, 1.85) + 12 * Math.pow(s, 1.1) + 45 * (Math.exp(0.068 * s) - 1);
    const raw = basePushups * mult;
    const step =
      exercise === "PLANK"
        ? raw < 300
          ? 15
          : raw < 1800
            ? 30
            : raw < 10_000
              ? 60
              : 300
        : exercise === "JOG"
          ? raw < 50
            ? 5
            : raw < 500
              ? 10
              : raw < 3000
                ? 25
                : 50
          : raw < 200
            ? 10
            : raw < 1500
              ? 25
              : raw < 10_000
                ? 50
                : 100;
    const val = Math.max(out[out.length - 1] + minStep, Math.round(raw / step) * step);
    out.push(val);
  }
  return out;
}

export const COMPANIONS: readonly CompanionDef[] = [
  {
    id: "glutloewe",
    name: "Glutlöwe",
    exercise: "PUSHUP",
    exerciseLabel: "Liegestütze",
    unitLabel: "Wdh.",
    accent: "#e05a2b",
    roleLabel: "Kraft & Feuer",
    milestones: buildCompanionMilestones("PUSHUP"),
  },
  {
    id: "silberluchs",
    name: "Silberluchs",
    exercise: "SQUAT",
    exerciseLabel: "Kniebeugen",
    unitLabel: "Wdh.",
    accent: "#5b8fd9",
    roleLabel: "Angriffsgeschw., Krit & Geschick",
    milestones: buildCompanionMilestones("SQUAT"),
  },
  {
    id: "schildkroete",
    name: "Kristall-Schildkröte",
    exercise: "SITUP",
    exerciseLabel: "Situps",
    unitLabel: "Wdh.",
    accent: "#2ca58d",
    roleLabel: "Schutz, Block & Dornen",
    milestones: buildCompanionMilestones("SITUP"),
  },
  {
    id: "sterneneule",
    name: "Sternen-Eule",
    exercise: "PLANK",
    exerciseLabel: "Plank",
    unitLabel: "s",
    accent: "#845ef7",
    roleLabel: "Abklingzeit & Heilung",
    milestones: buildCompanionMilestones("PLANK"),
  },
  {
    id: "phoenixkueken",
    name: "Phönix-Küken",
    exercise: "JOG",
    exerciseLabel: "Laufen",
    unitLabel: "Min.",
    accent: "#f08c00",
    roleLabel: "Lauftempo, Ausdauer, Gold & Beute",
    milestones: buildCompanionMilestones("JOG"),
  },
];

function lvLerp(minVal: number, maxVal: number, lv: number): number {
  const clamped = Math.max(1, Math.min(MAX_COMPANION_SKILL_LEVEL, Math.round(lv)));
  return minVal + ((maxVal - minVal) * (clamped - 1)) / (MAX_COMPANION_SKILL_LEVEL - 1);
}

function r1(value: number): number {
  return Math.round(value * 10) / 10;
}

function r0(value: number): number {
  return Math.round(value);
}

/** Degressive Kraft-Skalierung über das Begleiter-Level (St. 1 = 0 %, St. 50 = +15,0 %, St. 99 = +20,0 %). */
export function companionLevelPowerPct(level: number): number {
  const lv = Number.isFinite(level) ? Math.max(1, Math.min(MAX_COMPANION_LEVEL, Math.floor(level))) : 1;
  const s = lv - 1;
  return Math.round(((30 * s) / (s + 49)) * 10) / 10;
}

export function companionLevelMult(level: number): number {
  return 1 + companionLevelPowerPct(level) / 100;
}

function pctFmt(value: number): string {
  const rounded = r1(value);
  return Number.isInteger(rounded) ? `${rounded} %` : `${rounded.toFixed(1).replace(".", ",")} %`;
}

function fmtScaledInt(val: number, m = 1): string {
  return pctFmt(m <= 1 ? r0(val) : r1(r0(val) * m));
}

function fmtScaledR1(val: number, m = 1): string {
  return pctFmt(m <= 1 ? r1(val) : r1(r1(val) * m));
}

function spellScaledInt(val: number, m = 1): number {
  return r0(val * m);
}

export const COMPANION_SKILLS: readonly CompanionSkillDef[] = [
  // === Glutlöwe ===
  {
    id: "gl_staerke",
    companionId: "glutloewe",
    row: 1,
    kind: "aura",
    name: "Löwenstärke",
    icon: "sword",
    aura: (lv) => ({ dmg: r0(lvLerp(2, 6, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(2, 6, lv), m)} Schaden`,
  },
  {
    id: "gl_berserker",
    companionId: "glutloewe",
    row: 1,
    kind: "aura",
    name: "Berserkerzauber",
    icon: "fury",
    tradeoff: true,
    penaltySummary: "Geringeres max. Leben",
    aura: (lv) => ({ dmg: r0(lvLerp(5, 13, lv)), life: -r1(lvLerp(5, 8, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(5, 13, lv), m)} Schaden · −${pctFmt(lvLerp(5, 8, lv))} Leben`,
  },
  {
    id: "gl_bruellen",
    companionId: "glutloewe",
    row: 2,
    kind: "spell",
    name: "Mutgebrüll",
    icon: "roar",
    spell: (lv, mult) => ({
      id: "gl_bruellen",
      kind: "dmgBuff",
      label: "Gebrüll!",
      cdS: 13,
      durationS: 4,
      value: r0(lvLerp(10, 22, lv) * mult),
    }),
    effectSummary: (lv, m = 1) => `Alle 13 s: 4 s +${spellScaledInt(lvLerp(10, 22, lv), m)} % Schaden`,
  },
  {
    id: "gl_funken",
    companionId: "glutloewe",
    row: 2,
    kind: "spell",
    name: "Glutfunken",
    icon: "spark",
    spell: (lv, mult) => ({
      id: "gl_funken",
      kind: "nextHit",
      label: "Glutfunken!",
      cdS: 13,
      value: r0(lvLerp(35, 75, lv) * mult),
    }),
    effectSummary: (lv, m = 1) => `Alle 13 s: Nächster Schlag +${spellScaledInt(lvLerp(35, 75, lv), m)} % Schaden`,
  },
  {
    id: "gl_wucht",
    companionId: "glutloewe",
    row: 3,
    kind: "aura",
    name: "Löwenwucht",
    icon: "spark",
    aura: (lv) => ({ dmg: r0(lvLerp(3, 8, lv)) }),
    spellPowerPct: (lv) => r0(lvLerp(10, 25, lv)),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(3, 8, lv), m)} Schaden · +${r0(lvLerp(10, 25, lv))} % Löwen-Zauber`,
  },
  {
    id: "gl_blutrausch",
    companionId: "glutloewe",
    row: 3,
    kind: "aura",
    name: "Kampfesglut",
    icon: "fury",
    tradeoff: true,
    penaltySummary: "Geringeres Ausweichen",
    aura: (lv) => ({ dmg: r0(lvLerp(6, 15, lv)), dodge: -r1(lvLerp(4, 7, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(6, 15, lv), m)} Schaden · −${pctFmt(lvLerp(4, 7, lv))} Ausweichen`,
  },
  {
    id: "gl_koenig",
    companionId: "glutloewe",
    row: 4,
    kind: "aura",
    name: "König der Flammen",
    icon: "crown",
    aura: (lv) => ({ dmg: r1(lvLerp(5, 12, lv)), life: r1(lvLerp(3, 8, lv)) }),
    spellPowerPct: () => 25,
    effectSummary: (lv, m = 1) => `+${fmtScaledR1(lvLerp(5, 12, lv), m)} Schaden · +${fmtScaledR1(lvLerp(3, 8, lv), m)} Leben · +25 % Löwen-Zauber`,
  },

  // === Silberluchs ===
  {
    id: "sl_flink",
    companionId: "silberluchs",
    row: 1,
    kind: "aura",
    name: "Samtpfoten",
    icon: "speed",
    aura: (lv) => ({ hit: r0(lvLerp(2, 6, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(2, 6, lv), m)} Angriffsgeschw.`,
  },
  {
    id: "sl_jaeger",
    companionId: "silberluchs",
    row: 1,
    kind: "aura",
    name: "Luchsblick",
    icon: "crit",
    tradeoff: true,
    penaltySummary: "Weniger Rüstungsschutz",
    aura: (lv) => ({ critChance: r0(lvLerp(2, 6, lv)), critDmg: r0(lvLerp(6, 16, lv)), armor: -r1(lvLerp(2, 4, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(2, 6, lv), m)} Krit · +${fmtScaledInt(lvLerp(6, 16, lv), m)} Krit.-Sch. · −${pctFmt(lvLerp(2, 4, lv))} Schutz`,
  },
  {
    id: "sl_sprint",
    companionId: "silberluchs",
    row: 2,
    kind: "spell",
    name: "Silberhauch",
    icon: "wind",
    spell: (lv, mult) => ({
      id: "sl_sprint",
      kind: "rateBuff",
      label: "Silberhauch!",
      cdS: 12,
      durationS: 4,
      value: r0(lvLerp(14, 28, lv) * mult),
    }),
    effectSummary: (lv, m = 1) => `Alle 12 s: 4 s +${spellScaledInt(lvLerp(14, 28, lv), m)} % Angriffsgeschw.`,
  },
  {
    id: "sl_fokus",
    companionId: "silberluchs",
    row: 2,
    kind: "spell",
    name: "Mondfokus",
    icon: "crit",
    spell: (lv, mult) => ({
      id: "sl_fokus",
      kind: "critBuff",
      label: "Mondfokus!",
      cdS: 12,
      durationS: 4,
      value: r0(lvLerp(12, 26, lv) * mult),
    }),
    effectSummary: (lv, m = 1) => `Alle 12 s: 4 s +${spellScaledInt(lvLerp(12, 26, lv), m)} % Krit. Chance`,
  },
  {
    id: "sl_schatten",
    companionId: "silberluchs",
    row: 3,
    kind: "aura",
    name: "Ausweichsprung",
    icon: "dodge",
    aura: (lv) => ({ dodge: r0(lvLerp(2, 6, lv)), critDmg: r0(lvLerp(6, 18, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(2, 6, lv), m)} Ausweichen · +${fmtScaledInt(lvLerp(6, 18, lv), m)} Krit. Schaden`,
  },
  {
    id: "sl_klinge",
    companionId: "silberluchs",
    row: 3,
    kind: "aura",
    name: "Schnellfeuer",
    icon: "sword",
    tradeoff: true,
    penaltySummary: "Geringeres max. Leben",
    aura: (lv) => ({ hit: r1(lvLerp(5, 12, lv)), life: -r1(lvLerp(4, 7, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledR1(lvLerp(5, 12, lv), m)} Angriffsgeschw. · −${pctFmt(lvLerp(4, 7, lv))} Leben`,
  },
  {
    id: "sl_stern",
    companionId: "silberluchs",
    row: 4,
    kind: "aura",
    name: "Silberner Schatten",
    icon: "crown",
    aura: (lv) => ({ critChance: r1(lvLerp(2, 5, lv)), dodge: r1(lvLerp(2, 5, lv)), hit: r1(lvLerp(2, 6, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledR1(lvLerp(2, 5, lv), m)} Krit · +${fmtScaledR1(lvLerp(2, 5, lv), m)} Ausw. · +${fmtScaledR1(lvLerp(2, 6, lv), m)} Angriffsgeschw.`,
  },

  // === Kristall-Schildkröte ===
  {
    id: "ks_panzer",
    companionId: "schildkroete",
    row: 1,
    kind: "aura",
    name: "Kristallpanzer",
    icon: "armor",
    aura: (lv) => ({ armor: r1(lvLerp(1.5, 4.5, lv)), life: r0(lvLerp(2, 6, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledR1(lvLerp(1.5, 4.5, lv), m)} Schutz · +${fmtScaledInt(lvLerp(2, 6, lv), m)} Leben`,
  },
  {
    id: "ks_stachel",
    companionId: "schildkroete",
    row: 1,
    kind: "aura",
    name: "Quarzstacheln",
    icon: "thorns",
    tradeoff: true,
    penaltySummary: "Geringeres Ausweichen",
    aura: (lv) => ({ thorns: r0(lvLerp(6, 18, lv)), dodge: -r1(lvLerp(2, 4, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(6, 18, lv), m)} Dornen · −${pctFmt(lvLerp(2, 4, lv))} Ausweichen`,
  },
  {
    id: "ks_schild",
    companionId: "schildkroete",
    row: 2,
    kind: "spell",
    name: "Kristallschild",
    icon: "shield",
    spell: (lv, mult) => ({
      id: "ks_schild",
      kind: "shield",
      label: "Kristallschild!",
      cdS: 14,
      value: r0(lvLerp(6, 14, lv) * mult),
    }),
    effectSummary: (lv, m = 1) => `Alle 14 s: Schutzschild (${spellScaledInt(lvLerp(6, 14, lv), m)} % max. LP)`,
  },
  {
    id: "ks_schimmer",
    companionId: "schildkroete",
    row: 2,
    kind: "spell",
    name: "Schutzschimmer",
    icon: "armor",
    spell: (lv, mult) => ({
      id: "ks_schimmer",
      kind: "drBuff",
      label: "Schimmer!",
      cdS: 14,
      durationS: 5,
      value: Math.min(35, r0(lvLerp(12, 24, lv) * mult)),
    }),
    effectSummary: (lv, m = 1) => `Alle 14 s: 5 s −${Math.min(35, spellScaledInt(lvLerp(12, 24, lv), m))} % erlittener Schaden`,
  },
  {
    id: "ks_bollwerk",
    companionId: "schildkroete",
    row: 3,
    kind: "aura",
    name: "Bollwerk-Aura",
    icon: "shield",
    aura: (lv) => ({ block: r0(lvLerp(2, 6, lv)), life: r1(lvLerp(3, 8, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(2, 6, lv), m)} Block (mit Schild) · +${fmtScaledR1(lvLerp(3, 8, lv), m)} Leben`,
  },
  {
    id: "ks_spiegel",
    companionId: "schildkroete",
    row: 3,
    kind: "aura",
    name: "Spiegelpanzer",
    icon: "thorns",
    aura: (lv) => ({ thorns: r0(lvLerp(5, 15, lv)), armor: r1(lvLerp(1, 3, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(5, 15, lv), m)} Dornen · +${fmtScaledR1(lvLerp(1, 3, lv), m)} Schutz`,
  },
  {
    id: "ks_bastion",
    companionId: "schildkroete",
    row: 4,
    kind: "aura",
    name: "Ewiger Kristall",
    icon: "crown",
    aura: (lv) => ({ armor: r1(lvLerp(2, 5, lv)), life: r0(lvLerp(4, 10, lv)), thorns: r0(lvLerp(4, 10, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledR1(lvLerp(2, 5, lv), m)} Schutz · +${fmtScaledInt(lvLerp(4, 10, lv), m)} Leben · +${fmtScaledInt(lvLerp(4, 10, lv), m)} Dornen`,
  },

  // === Sternen-Eule ===
  {
    id: "se_fokus",
    companionId: "sterneneule",
    row: 1,
    kind: "aura",
    name: "Sternenfokus",
    icon: "cdr",
    aura: (lv) => ({ cdr: r0(lvLerp(2, 6, lv)) }),
    effectSummary: (lv, m = 1) => `−${fmtScaledInt(lvLerp(2, 6, lv), m)} Abklingzeit`,
  },
  {
    id: "se_weisheit",
    companionId: "sterneneule",
    row: 1,
    kind: "aura",
    name: "Eulenweisheit",
    icon: "clock",
    tradeoff: true,
    penaltySummary: "Leicht geringerer Grundschaden",
    aura: (lv) => ({ cdr: r1(lvLerp(4, 10, lv)), dmg: -r1(lvLerp(2, 4, lv)) }),
    effectSummary: (lv, m = 1) => `−${fmtScaledR1(lvLerp(4, 10, lv), m)} Abklingzeit · −${pctFmt(lvLerp(2, 4, lv))} Schaden`,
  },
  {
    id: "se_licht",
    companionId: "sterneneule",
    row: 2,
    kind: "spell",
    name: "Sternenlicht",
    icon: "heart",
    spell: (lv, mult) => ({
      id: "se_licht",
      kind: "healPct",
      label: "Sternenlicht",
      cdS: 14,
      value: r0(lvLerp(5, 11, lv) * mult),
    }),
    effectSummary: (lv, m = 1) => `Alle 14 s: Heilt ${spellScaledInt(lvLerp(5, 11, lv), m)} % max. LP`,
  },
  {
    id: "se_zeit",
    companionId: "sterneneule",
    row: 2,
    kind: "spell",
    name: "Zeitfeder",
    icon: "clock",
    spell: (lv, mult) => ({
      id: "se_zeit",
      kind: "cdTrim",
      label: "Zeitfeder!",
      cdS: 14,
      value: r1(lvLerp(0.8, 1.8, lv) * mult),
    }),
    effectSummary: (lv, m = 1) => `Alle 14 s: Verkürzt Skill-CD um ${r1(lvLerp(0.8, 1.8, lv) * m).toFixed(1).replace(".", ",")} s`,
  },
  {
    id: "se_ruhe",
    companionId: "sterneneule",
    row: 3,
    kind: "aura",
    name: "Nachtruhe",
    icon: "heart",
    aura: (lv) => ({ life: r1(lvLerp(5, 12, lv)) }),
    spellPowerPct: (lv) => r0(lvLerp(15, 35, lv)),
    effectSummary: (lv, m = 1) => `+${fmtScaledR1(lvLerp(5, 12, lv), m)} Leben · +${r0(lvLerp(15, 35, lv))} % Eulen-Zauber`,
  },
  {
    id: "se_segen",
    companionId: "sterneneule",
    row: 3,
    kind: "aura",
    name: "Sternensegen",
    icon: "sun",
    aura: (lv) => ({ cdr: r1(lvLerp(3, 7, lv)) }),
    spellPowerPct: (lv) => r0(lvLerp(10, 25, lv)),
    effectSummary: (lv, m = 1) => `−${fmtScaledR1(lvLerp(3, 7, lv), m)} Abklingzeit · +${r0(lvLerp(10, 25, lv))} % Eulen-Zauber`,
  },
  {
    id: "se_kosmos",
    companionId: "sterneneule",
    row: 4,
    kind: "aura",
    name: "Hüterin der Sterne",
    icon: "crown",
    aura: (lv) => ({ cdr: r0(lvLerp(4, 8, lv)), life: r0(lvLerp(5, 12, lv)) }),
    spellPowerPct: () => 25,
    effectSummary: (lv, m = 1) => `−${fmtScaledInt(lvLerp(4, 8, lv), m)} Abklingzeit · +${fmtScaledInt(lvLerp(5, 12, lv), m)} Leben · +25 % Eulen-Zauber`,
  },

  // === Phönix-Küken ===
  {
    id: "pk_gold",
    companionId: "phoenixkueken",
    row: 1,
    kind: "aura",
    name: "Goldfeder",
    icon: "gold",
    aura: (lv) => ({ gold: r0(lvLerp(5, 15, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(5, 15, lv), m)} Goldfund`,
  },
  {
    id: "pk_glueck",
    companionId: "phoenixkueken",
    row: 1,
    kind: "aura",
    name: "Glücksfunken",
    icon: "chest",
    aura: (lv) => ({ magicFind: r0(lvLerp(5, 15, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(5, 15, lv), m)} Beuteglück`,
  },
  {
    id: "pk_wind",
    companionId: "phoenixkueken",
    row: 2,
    kind: "spell",
    name: "Rückenwind",
    icon: "wind",
    spell: (lv, mult) => ({
      id: "pk_wind",
      kind: "tailwind",
      label: "Rückenwind!",
      cdS: 12,
      durationS: 5,
      value: r0(lvLerp(50, 75, lv) * mult),
      secondary: r0(lvLerp(3, 7, lv) * mult),
    }),
    effectSummary: (lv, m = 1) => `Alle 12 s: 5 s +${spellScaledInt(lvLerp(50, 75, lv), m)} % Lauftempo & heilt ${spellScaledInt(lvLerp(3, 7, lv), m)} % LP`,
  },
  {
    id: "pk_asche",
    companionId: "phoenixkueken",
    row: 2,
    kind: "spell",
    name: "Warme Asche",
    icon: "heart",
    spell: (lv, mult) => ({
      id: "pk_asche",
      kind: "ashHeal",
      label: "Warme Asche",
      cdS: 13,
      value: r0(lvLerp(6, 13, lv) * mult),
    }),
    effectSummary: (lv, m = 1) => `Alle 13 s: Heilt ${spellScaledInt(lvLerp(6, 13, lv), m)} % max. LP`,
  },
  {
    id: "pk_lauf",
    companionId: "phoenixkueken",
    row: 3,
    kind: "aura",
    name: "Ausdauerflug",
    icon: "speed",
    aura: (lv) => ({ life: r0(lvLerp(3, 9, lv)), runSpeed: r0(lvLerp(25, 55, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(3, 9, lv), m)} Leben · +${fmtScaledInt(lvLerp(25, 55, lv), m)} Lauftempo`,
  },
  {
    id: "pk_schatz",
    companionId: "phoenixkueken",
    row: 3,
    kind: "aura",
    name: "Schatzsucher",
    icon: "chest",
    tradeoff: true,
    penaltySummary: "Leicht geringerer Grundschaden",
    aura: (lv) => ({ gold: r0(lvLerp(8, 20, lv)), magicFind: r0(lvLerp(6, 16, lv)), dmg: -r1(lvLerp(3, 5, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(8, 20, lv), m)} Gold · +${fmtScaledInt(lvLerp(6, 16, lv), m)} Beute · −${pctFmt(lvLerp(3, 5, lv))} Schaden`,
  },
  {
    id: "pk_sonne",
    companionId: "phoenixkueken",
    row: 4,
    kind: "aura",
    name: "Sonnenschwinge",
    icon: "sun",
    aura: (lv) => ({ gold: r0(lvLerp(8, 18, lv)), magicFind: r0(lvLerp(8, 18, lv)), runSpeed: r0(lvLerp(20, 45, lv)), life: r1(lvLerp(4, 10, lv)) }),
    effectSummary: (lv, m = 1) => `+${fmtScaledInt(lvLerp(8, 18, lv), m)} Gold/Beute · +${fmtScaledInt(lvLerp(20, 45, lv), m)} Lauftempo · +${fmtScaledR1(lvLerp(4, 10, lv), m)} Leben`,
  },
];

export function companionById(id: string | null | undefined): CompanionDef | undefined {
  return COMPANIONS.find((c) => c.id === id);
}

export function companionSkillById(id: string | null | undefined): CompanionSkillDef | undefined {
  return COMPANION_SKILLS.find((s) => s.id === id);
}

export function companionSkillsFor(companionId: CompanionId): readonly CompanionSkillDef[] {
  return COMPANION_SKILLS.filter((s) => s.companionId === companionId);
}

const ROW_BASE_GOLD: Readonly<Record<1 | 2 | 3 | 4, number>> = {
  1: 180,
  2: 420,
  3: 950,
  4: 2200,
};

/** Goldkosten für das Freischalten (toLevel = 1) oder Aufwerten (toLevel = 2..5) eines Begleiterskills. */
export function companionSkillCost(row: 1 | 2 | 3 | 4, toLevel: number): number | null {
  if (!Number.isInteger(toLevel) || toLevel < 1 || toLevel > MAX_COMPANION_SKILL_LEVEL) {
    return null;
  }
  const base = ROW_BASE_GOLD[row];
  const step = toLevel - 1;
  return Math.round((base * (1 + step * 0.62 + step * step * 0.21)) / 10) * 10;
}

export type SportTotals = Readonly<Record<Exercise, number>>;

const totalsCache = new WeakMap<readonly GameEvent[], Map<string, SportTotals>>();

/** Kumulierte Trainingsmengen je Übung unter Berücksichtigung von Korrekturen und Stornos. */
export function cumulativeSportTotals(events: readonly GameEvent[], personId: string, day: string): SportTotals {
  const key = `${personId}:${day}`;
  return memoFrozen(totalsCache, events, key, () => {
    const out: Record<Exercise, number> = { PUSHUP: 0, SQUAT: 0, SITUP: 0, PLANK: 0, JOG: 0 };
    for (const entry of livingEntries(events, personId, day)) {
      out[entry.exercise] += entry.amount;
    }
    return out;
  });
}

export type CompanionProgress = {
  readonly level: number;
  readonly rawLevel: number;
  readonly amount: number;
  readonly prevMilestone: number;
  readonly nextMilestone: number | null;
  readonly pct: number;
  readonly stage: CompanionStage;
};

export function companionStageOf(level: number): CompanionStage {
  if (level >= COMPANION_ROW_UNLOCK_LEVELS[4]) return 4;
  if (level >= COMPANION_ROW_UNLOCK_LEVELS[3]) return 3;
  if (level >= COMPANION_ROW_UNLOCK_LEVELS[2]) return 2;
  return 1;
}

/** Berechnet Meilenstein-Fortschritt und Stufe (stets <= Heldenstufe) eines Begleiters. */
export function companionProgress(
  companionId: CompanionId,
  totals: SportTotals,
  heroLevel: number,
): CompanionProgress {
  const def = companionById(companionId);
  if (def === undefined) {
    return { level: 1, rawLevel: 1, amount: 0, prevMilestone: 0, nextMilestone: 150, pct: 0, stage: 1 };
  }
  const amount = Math.max(0, totals[def.exercise] ?? 0);
  let rawLevel = 1;
  for (let idx = 1; idx < def.milestones.length; idx += 1) {
    if (amount >= def.milestones[idx]) {
      rawLevel = idx + 1;
    }
  }
  const level = Math.max(1, Math.min(MAX_COMPANION_LEVEL, rawLevel, Math.max(1, Math.floor(heroLevel))));
  const prevMilestone = def.milestones[level - 1] ?? 0;
  const nextMilestone = level < MAX_COMPANION_LEVEL ? (def.milestones[level] ?? null) : null;
  let pct = 100;
  if (nextMilestone !== null) {
    const span = Math.max(1, nextMilestone - prevMilestone);
    pct = Math.max(0, Math.min(100, Math.round(((amount - prevMilestone) / span) * 100)));
  }
  return {
    level,
    rawLevel,
    amount,
    prevMilestone,
    nextMilestone,
    pct,
    stage: companionStageOf(level),
  };
}

export function formatCompanionAmount(exercise: Exercise, amount: number): string {
  const rounded = Math.max(0, Math.round(amount));
  if (exercise === "PLANK") {
    const mins = Math.floor(rounded / 60);
    const secs = rounded % 60;
    if (mins === 0) return `${secs} s`;
    const mStr = mins.toLocaleString("de-DE");
    return secs === 0 ? `${mStr} Min.` : `${mStr} Min. ${secs} s`;
  }
  if (exercise === "JOG") {
    return `${Math.round(amount).toLocaleString("de-DE")} Min.`;
  }
  return `${rounded.toLocaleString("de-DE")}`;
}

export function formatCompanionGoal(exercise: Exercise, amount: number): string {
  if (exercise === "PLANK") {
    return formatCompanionAmount("PLANK", amount);
  }
  if (exercise === "JOG") {
    return `${Math.round(amount).toLocaleString("de-DE")} Min.`;
  }
  return `${Math.round(amount).toLocaleString("de-DE")} Wdh.`;
}

function compareTimeId(leftMs: number, leftId: string, rightMs: number, rightId: string): number {
  const a = Number.isFinite(leftMs) ? leftMs : 0;
  const b = Number.isFinite(rightMs) ? rightMs : 0;
  if (a !== b) return a - b;
  return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
}

export type CompanionSelectionByRow = {
  readonly 1: string | null;
  readonly 2: string | null;
  readonly 3: string | null;
  readonly 4: string | null;
};

export type CompanionState = {
  readonly activeId: CompanionId | null;
  readonly skillLevels: Readonly<Record<string, number>>;
  readonly selectedByCompanion: Readonly<Record<CompanionId, CompanionSelectionByRow>>;
  readonly spent: number;
  readonly hasAnyEvent: boolean;
};

function emptySelections(): Record<CompanionId, { 1: string | null; 2: string | null; 3: string | null; 4: string | null }> {
  return {
    glutloewe: { 1: null, 2: null, 3: null, 4: null },
    silberluchs: { 1: null, 2: null, 3: null, 4: null },
    schildkroete: { 1: null, 2: null, 3: null, 4: null },
    sterneneule: { 1: null, 2: null, 3: null, 4: null },
    phoenixkueken: { 1: null, 2: null, 3: null, 4: null },
  };
}

const settledCache = new WeakMap<readonly GameEvent[], Map<string, CompanionState>>();
const activityCache = new WeakMap<readonly GameEvent[], Map<string, boolean>>();

/** Prüft memoisiert, ob eine Person bereits eigene Aktivitäts-Ereignisse (Training, Mission, Idle) hat (H-01). */
export function hasPersonActivity(events: readonly GameEvent[], personId: string): boolean {
  return memoFrozen(activityCache, events, personId, () => {
    for (const event of eventsForPerson(events, personId)) {
      if (event.personId !== personId) {
        continue;
      }
      const type = event.payload.type;
      if (type !== "ExerciseLogged" && type !== "MissionCompleted" && type !== "IdleCollected") {
        continue;
      }
      if (envelopeAccepted(event)) {
        return true;
      }
    }
    return false;
  });
}

/** Deterministische Projektion der gewählten Begleiter und ihrer Skillbäume inkl. Meilenstein- & Gold-Schutz. */
export function settleCompanions(
  events: readonly GameEvent[],
  personId: string,
  _day?: string,
  _heroLevel?: number,
): CompanionState {
  return memoFrozen(settledCache, events, personId, () => {
    const personEvents = eventsForPerson(events, personId);
    const seen = new Set<string>();
    const relevant: GameEvent[] = [];
    for (const event of personEvents) {
      if (event.personId !== personId || seen.has(event.id)) {
        continue;
      }
      const t = event.payload.type;
      if (t !== "CompanionChosen" && t !== "CompanionSkillUpgraded" && t !== "CompanionSkillSelected") {
        continue;
      }
      if (!envelopeAccepted(event)) {
        continue;
      }
      seen.add(event.id);
      relevant.push(event);
    }
    relevant.sort((l, r) => compareTimeId(Date.parse(l.createdAt), l.id, Date.parse(r.createdAt), r.id));

    let activeId: CompanionId | null = null;
    const skillLevels: Record<string, number> = {};
    const selectedByCompanion = emptySelections();
    let spent = 0;

    for (const event of relevant) {
      if (event.payload.type === "CompanionChosen") {
        const cid = event.payload.companionId;
        activeId = cid === null ? null : (companionById(cid)?.id ?? activeId);
        continue;
      }
      if (event.payload.type === "CompanionSkillUpgraded") {
        const { companionId, skillId, toLevel, goldSpent } = event.payload;
        const skill = companionSkillById(skillId);
        if (skill === undefined || skill.companionId !== companionId) {
          continue;
        }
        const expected = companionSkillCost(skill.row, toLevel);
        if (expected === null || goldSpent < expected) {
          continue;
        }
        const cur = skillLevels[skill.id] ?? 0;
        if (toLevel === cur + 1 && toLevel >= 1 && toLevel <= MAX_COMPANION_SKILL_LEVEL) {
          skillLevels[skill.id] = toLevel;
          spent += goldSpent;
          if (toLevel === 1 && selectedByCompanion[skill.companionId][skill.row] === null) {
            selectedByCompanion[skill.companionId][skill.row] = skill.id;
          }
        }
        continue;
      }
      if (event.payload.type === "CompanionSkillSelected") {
        const { companionId, row, skillId } = event.payload;
        const comp = companionById(companionId);
        if (comp === undefined) {
          continue;
        }
        if (skillId === null) {
          selectedByCompanion[comp.id][row] = null;
          continue;
        }
        const skill = companionSkillById(skillId);
        if (skill === undefined || skill.companionId !== comp.id || skill.row !== row) {
          continue;
        }
        if ((skillLevels[skill.id] ?? 0) >= 1) {
          selectedByCompanion[comp.id][row] = skill.id;
        }
      }
    }

    return {
      activeId,
      skillLevels,
      selectedByCompanion,
      spent,
      hasAnyEvent: relevant.length > 0,
    };
  });
}

const spendCache = new WeakMap<readonly GameEvent[], Map<string, number>>();
const activeCombatCache = new WeakMap<readonly GameEvent[], Map<string, ActiveCompanionCombat | null>>();

/** Gesamte Gold-Ausgaben einer Person für Begleiter-Skills (unabhängig vom aktuellen Stichtags-Level). */
export function companionSpend(events: readonly GameEvent[], personId: string): number {
  return memoFrozen(spendCache, events, personId, () => {
    const personEvents = eventsForPerson(events, personId);
    const seen = new Set<string>();
    const relevant: GameEvent[] = [];
    for (const event of personEvents) {
      if (
        event.personId === personId &&
        event.payload.type === "CompanionSkillUpgraded" &&
        !seen.has(event.id) &&
        envelopeAccepted(event)
      ) {
        seen.add(event.id);
        relevant.push(event);
      }
    }
    relevant.sort((l, r) => compareTimeId(Date.parse(l.createdAt), l.id, Date.parse(r.createdAt), r.id));
    const levels: Record<string, number> = {};
    let spent = 0;
    for (const event of relevant) {
      if (event.payload.type !== "CompanionSkillUpgraded") continue;
      const skill = companionSkillById(event.payload.skillId);
      if (skill === undefined || skill.companionId !== event.payload.companionId) continue;
      const expected = companionSkillCost(skill.row, event.payload.toLevel);
      if (expected === null || event.payload.goldSpent < expected) continue;
      const cur = levels[skill.id] ?? 0;
      if (
        event.payload.toLevel === cur + 1 &&
        event.payload.toLevel >= 1 &&
        event.payload.toLevel <= MAX_COMPANION_SKILL_LEVEL
      ) {
        levels[skill.id] = event.payload.toLevel;
        spent += event.payload.goldSpent;
      }
    }
    return spent;
  });
}

export type ActiveCompanionCombat = {
  readonly companionId: CompanionId;
  readonly level: number;
  readonly levelBonusPct: number;
  readonly stage: CompanionStage;
  readonly aura: CompanionAuraBonus;
  readonly spell: CompanionSpellSpec | null;
  readonly runSpeedPct: number;
};

export function activeCompanionCombat(
  events: readonly GameEvent[],
  personId: string,
  day: string,
  heroLevel: number,
): ActiveCompanionCombat | null {
  return memoFrozen(activeCombatCache, events, `${personId}|${day}|${heroLevel}`, () => {
    const settled = settleCompanions(events, personId, day, heroLevel);
    if (settled.activeId === null) {
      return null;
    }
    const totals = cumulativeSportTotals(events, personId, day);
    const prog = companionProgress(settled.activeId, totals, heroLevel);
    const levelBonusPct = companionLevelPowerPct(prog.level);
    const levelMult = 1 + levelBonusPct / 100;
    const selection = settled.selectedByCompanion[settled.activeId];
    const auraSum: Record<keyof CompanionAuraBonus, number> = {
      dmg: 0,
      life: 0,
      armor: 0,
      dodge: 0,
      block: 0,
      cdr: 0,
      thorns: 0,
      hit: 0,
      critChance: 0,
      critDmg: 0,
      gold: 0,
      magicFind: 0,
      runSpeed: 0,
    };
    let row2SpellDef: { def: CompanionSkillDef; lv: number } | null = null;
    let spellPowerMult = 1;

    for (const row of [1, 2, 3, 4] as const) {
      if (prog.level < COMPANION_ROW_UNLOCK_LEVELS[row]) {
        continue;
      }
      const chosenId = selection[row];
      if (chosenId === null) {
        continue;
      }
      const skill = companionSkillById(chosenId);
      const lv = settled.skillLevels[chosenId] ?? 0;
      if (skill === undefined || skill.companionId !== settled.activeId || skill.row !== row || lv < 1) {
        continue;
      }
      if (skill.spellPowerPct) {
        spellPowerMult += skill.spellPowerPct(lv) / 100;
      }
      if (skill.aura) {
        const part = skill.aura(lv);
        for (const k of Object.keys(part) as (keyof CompanionAuraBonus)[]) {
          const val = part[k] ?? 0;
          auraSum[k] += val > 0 ? val * levelMult : val;
        }
      }
      if (skill.spell) {
        row2SpellDef = { def: skill, lv };
      }
    }

    const aura: CompanionAuraBonus = {
      ...(auraSum.dmg !== 0 ? { dmg: r1(auraSum.dmg) } : {}),
      ...(auraSum.life !== 0 ? { life: r1(auraSum.life) } : {}),
      ...(auraSum.armor !== 0 ? { armor: r1(auraSum.armor) } : {}),
      ...(auraSum.dodge !== 0 ? { dodge: r1(auraSum.dodge) } : {}),
      ...(auraSum.block !== 0 ? { block: r1(auraSum.block) } : {}),
      ...(auraSum.cdr !== 0 ? { cdr: r1(auraSum.cdr) } : {}),
      ...(auraSum.thorns !== 0 ? { thorns: r1(auraSum.thorns) } : {}),
      ...(auraSum.hit !== 0 ? { hit: r1(auraSum.hit) } : {}),
      ...(auraSum.critChance !== 0 ? { critChance: r1(auraSum.critChance) } : {}),
      ...(auraSum.critDmg !== 0 ? { critDmg: r1(auraSum.critDmg) } : {}),
      ...(auraSum.gold !== 0 ? { gold: r1(auraSum.gold) } : {}),
      ...(auraSum.magicFind !== 0 ? { magicFind: r1(auraSum.magicFind) } : {}),
      ...(auraSum.runSpeed !== 0 ? { runSpeed: r1(auraSum.runSpeed) } : {}),
    };

    const spell = row2SpellDef?.def.spell ? row2SpellDef.def.spell(row2SpellDef.lv, spellPowerMult * levelMult) : null;
    return {
      companionId: settled.activeId,
      level: prog.level,
      levelBonusPct,
      stage: prog.stage,
      aura,
      spell,
      runSpeedPct: Math.max(0, Math.min(100, r1(auraSum.runSpeed))),
    };
  });
}

/** Prüft, ob mindestens eine Begleiter-Aura aktiv (ungleich 0) wirkt. */
export function hasActiveCompanionAura(aura: CompanionAuraBonus | null | undefined): boolean {
  if (!aura) {
    return false;
  }
  return Object.values(aura).some((value) => typeof value === "number" && value !== 0);
}

/** Kombiniert Ausrüstungs-Boni mit aktiven Begleiter-Auren (Block nur mit Schild; Schutz gegen negative LP-Untergrenze). */
export function mergeCompanionAura<
  T extends {
    dmg: number;
    life: number;
    block?: number;
    dodge?: number;
    armor?: number;
    cdr?: number;
    thorns?: number;
    hit?: number;
    critChance?: number;
    critDmg?: number;
  },
>(gearBonus: T, aura: CompanionAuraBonus | null | undefined, hasShield: boolean): T {
  if (!aura) {
    return gearBonus;
  }
  return {
    ...gearBonus,
    dmg: (gearBonus.dmg ?? 0) + (aura.dmg ?? 0),
    life: Math.max(-50, (gearBonus.life ?? 0) + (aura.life ?? 0)),
    armor: (gearBonus.armor ?? 0) + (aura.armor ?? 0),
    dodge: (gearBonus.dodge ?? 0) + (aura.dodge ?? 0),
    block: hasShield ? Math.max(0, (gearBonus.block ?? 0) + (aura.block ?? 0)) : (gearBonus.block ?? 0),
    cdr: Math.max(0, (gearBonus.cdr ?? 0) + (aura.cdr ?? 0)),
    thorns: Math.max(0, (gearBonus.thorns ?? 0) + (aura.thorns ?? 0)),
    hit: (gearBonus.hit ?? 0) + (aura.hit ?? 0),
    critChance: Math.max(0, (gearBonus.critChance ?? 0) + (aura.critChance ?? 0)),
    critDmg: (gearBonus.critDmg ?? 0) + (aura.critDmg ?? 0),
  };
}
