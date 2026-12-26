import type { GameEvent } from "../engine";
import { goldOf } from "./project-game";
import {
  MAX_EFFECTIVE_SKILL_LEVEL,
  canUnlockSkill,
  loadoutOf,
  notfunkeRevivePct,
  ownedSkillIds,
  passiveLoadoutOf,
  passiveMultPct,
  passiveStepPct,
  quellherzRegenPct,
  skillById,
  skillCdMult,
  skillPowerMult,
  unlockedPassiveSlots,
  type SkillId,
} from "./skills";

/** Zeichen der Fähigkeiten-Karte. Schwert, Herz, Truhe und Schwung sind die Bonus-Motive. */
export type SkillIconName =
  | "clock"
  | "tempo"
  | "sword"
  | "heart"
  | "shield"
  | "hourglass"
  | "swoosh"
  | "eye"
  | "pause"
  | "chest"
  | "crossed"
  | "coin"
  | "lock"
  | "crit"
  | "poison"
  | "thorns"
  | "leech";

export type SkillLine =
  | { icon: "clock" }
  | { icon: "sword"; form: "hits"; n: number; pct: number; label?: string }
  | { icon: Exclude<SkillIconName, "clock" | "lock" | "sword"> | "sword"; form: "mul" | "plus" | "minus" | "sec" | "count"; n: number; label?: string };

export const SKILL_FACTS: Record<SkillId, readonly SkillLine[]> = {
  charge: [
    { icon: "clock" },
    { icon: "tempo", form: "mul", n: 4 },
    { icon: "sword", form: "mul", n: 3 },
  ],
  breath: [
    { icon: "clock" },
    { icon: "heart", form: "plus", n: 20 },
  ],
  standfest: [
    { icon: "clock" },
    { icon: "shield", form: "minus", n: 50 },
    { icon: "hourglass", form: "sec", n: 3 },
  ],
  wirbel: [
    { icon: "clock" },
    { icon: "sword", form: "hits", n: 4, pct: 75 },
  ],
  wachschild: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 1.4 },
    { icon: "shield", form: "plus", n: 10, label: "Lichtschild" },
    { icon: "hourglass", form: "sec", n: 3.5 },
  ],
  spurt: [
    { icon: "clock" },
    { icon: "tempo", form: "mul", n: 2 },
    { icon: "tempo", form: "plus", n: 35, label: "Angriffsgeschw. (4s)" },
    { icon: "sword", form: "mul", n: 1.8, label: "Erstschlag (Lauf)" },
  ],
  mutsprung: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 1.6, label: "Aufprall" },
    { icon: "pause", form: "sec", n: 0.6 },
    { icon: "sword", form: "plus", n: 25 },
    { icon: "hourglass", form: "sec", n: 4 },
  ],
  felsblick: [
    { icon: "clock" },
    { icon: "eye", form: "count", n: 2 },
  ],
  donnerschlag: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 2 },
    { icon: "pause", form: "sec", n: 1 },
  ],
  ruhepol: [
    { icon: "clock" },
    { icon: "heart", form: "plus", n: 26, label: "Sofort" },
    { icon: "heart", form: "plus", n: 14, label: "Über 4s" },
  ],
  notfunke: [
    { icon: "crossed", form: "count", n: 1 },
    { icon: "heart", form: "count", n: 15, label: "Kehrt zurück mit" },
    { icon: "shield", form: "minus", n: 50, label: "Not-Barriere" },
    { icon: "hourglass", form: "sec", n: 2.5 },
  ],
  glueckspfad: [
    { icon: "chest", form: "plus", n: 15 },
    { icon: "coin", form: "plus", n: 10, label: "Truhenbonus" },
  ],
  schleichen: [
    { icon: "swoosh", form: "count", n: 1, label: "Gegner vorbei" },
    { icon: "sword", form: "plus", n: 50, label: "Nächster Schlag" },
    { icon: "swoosh", form: "plus", n: 20, label: "Ausweichen (3s)" },
  ],
  lichtfunke: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 1.5 },
    { icon: "shield", form: "plus", n: 14, label: "Lichtschild" },
    { icon: "hourglass", form: "sec", n: 4 },
  ],
  kraftschub: [
    { icon: "clock" },
    { icon: "heart", form: "plus", n: 14 },
    { icon: "sword", form: "plus", n: 20 },
    { icon: "hourglass", form: "sec", n: 4 },
  ],
  heilnebel: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 1.8 },
    { icon: "heart", form: "plus", n: 24, label: "Über 5s" },
  ],
  scharfblick: [
    { icon: "clock" },
    { icon: "crit", form: "plus", n: 45 },
    { icon: "sword", form: "plus", n: 50, label: "Krit. Schaden" },
    { icon: "hourglass", form: "sec", n: 6 },
  ],
  giftklinge: [
    { icon: "clock" },
    { icon: "poison", form: "mul", n: 7.1 },
    { icon: "hourglass", form: "sec", n: 4.5 },
  ],
  kampfrausch: [
    { icon: "clock" },
    { icon: "sword", form: "plus", n: 35 },
    { icon: "tempo", form: "plus", n: 45 },
    { icon: "hourglass", form: "sec", n: 6 },
  ],
  dornenschild: [
    { icon: "clock" },
    { icon: "thorns", form: "plus", n: 85 },
    { icon: "shield", form: "minus", n: 15 },
    { icon: "hourglass", form: "sec", n: 5 },
  ],
  blutdurst: [
    { icon: "clock" },
    { icon: "heart", form: "plus", n: 12 },
    { icon: "leech", form: "plus", n: 45 },
    { icon: "hourglass", form: "sec", n: 6 },
  ],
  goldregen: [{ icon: "chest", form: "plus", n: 25 }],
  sternenkomet: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 4.8 },
    { icon: "sword", form: "plus", n: 35, label: "Gegner verwundbar" },
    { icon: "hourglass", form: "sec", n: 5 },
  ],
  schattenzwilling: [
    { icon: "clock" },
    { icon: "sword", form: "plus", n: 50, label: "Schatten-Echo" },
    { icon: "hourglass", form: "sec", n: 6 },
  ],
  titanenbollwerk: [
    { icon: "clock" },
    { icon: "shield", form: "plus", n: 32, label: "Kristallschild" },
    { icon: "thorns", form: "plus", n: 135, label: "Schockwelle (max. 5×)" },
    { icon: "hourglass", form: "sec", n: 5 },
  ],
  phoenixherz: [
    { icon: "crossed", form: "count", n: 1, label: "Wiedergeburt" },
    { icon: "heart", form: "plus", n: 35 },
    { icon: "sword", form: "mul", n: 2.5, label: "Flammennova" },
  ],
  eisenhaut: [{ icon: "shield", form: "minus", n: 10, label: "Schutz im Kampf" }],
  lebensquell: [
    { icon: "clock" },
    { icon: "heart", form: "plus", n: 30 },
    { icon: "hourglass", form: "sec", n: 6 },
  ],
  wuchthieb: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 2.3 },
    { icon: "crit", form: "plus", n: 100, label: "Garantierter Krit" },
  ],
  flinkstich: [
    { icon: "clock" },
    { icon: "sword", form: "hits", n: 2, pct: 140 },
    { icon: "tempo", form: "plus", n: 30 },
    { icon: "hourglass", form: "sec", n: 3 },
  ],
  zweiteratem: [{ icon: "heart", form: "plus", n: 15, label: "Max-LP im Kampf" }],
  spaltklinge: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 3.4 },
    { icon: "sword", form: "mul", n: 4.8, label: "Unter 50% LP" },
  ],
  klingensturm: [
    { icon: "clock" },
    { icon: "sword", form: "hits", n: 5, pct: 75 },
    { icon: "swoosh", form: "plus", n: 20 },
    { icon: "hourglass", form: "sec", n: 3 },
  ],
  schildstoss: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 1.6 },
    { icon: "pause", form: "sec", n: 1.2 },
    { icon: "shield", form: "minus", n: 25 },
    { icon: "hourglass", form: "sec", n: 4 },
  ],
  kraftwelle: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 2.5 },
    { icon: "heart", form: "plus", n: 22 },
  ],
  erdbeben: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 3.6 },
    { icon: "pause", form: "sec", n: 1.5 },
  ],
  schattenhieb: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 2.8 },
    { icon: "crit", form: "plus", n: 100, label: "Garantierter Krit" },
    { icon: "swoosh", form: "plus", n: 25 },
    { icon: "hourglass", form: "sec", n: 4 },
  ],
  frostpanzer: [
    { icon: "clock" },
    { icon: "shield", form: "minus", n: 40 },
    { icon: "tempo", form: "minus", n: 35, label: "Gegner-Angriffsgeschw." },
    { icon: "hourglass", form: "sec", n: 5 },
  ],
  brechhieb: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 3.5 },
    { icon: "sword", form: "plus", n: 25, label: "Gegner verwundbar" },
    { icon: "hourglass", form: "sec", n: 4 },
  ],
  spiegelwall: [
    { icon: "clock" },
    { icon: "shield", form: "plus", n: 30, label: "Spiegelschild" },
    { icon: "thorns", form: "plus", n: 60 },
    { icon: "hourglass", form: "sec", n: 4 },
  ],
  seelenfeuer: [
    { icon: "clock" },
    { icon: "heart", form: "plus", n: 18 },
    { icon: "sword", form: "plus", n: 25 },
    { icon: "hourglass", form: "sec", n: 6 },
  ],
  berserkerzorn: [
    { icon: "clock" },
    { icon: "sword", form: "plus", n: 55 },
    { icon: "tempo", form: "plus", n: 75 },
    { icon: "hourglass", form: "sec", n: 6 },
  ],
  zeitklinge: [
    { icon: "clock" },
    { icon: "sword", form: "hits", n: 3, pct: 145 },
    { icon: "hourglass", form: "sec", n: 3, label: "Abklingzeit −" },
  ],
  aegislicht: [
    { icon: "clock" },
    { icon: "heart", form: "plus", n: 20 },
    { icon: "shield", form: "minus", n: 40 },
    { icon: "thorns", form: "plus", n: 100 },
    { icon: "hourglass", form: "sec", n: 5 },
  ],
  weltenbaum: [
    { icon: "clock" },
    { icon: "heart", form: "plus", n: 16, label: "Sofort" },
    { icon: "heart", form: "plus", n: 30, label: "Über 6s" },
    { icon: "shield", form: "minus", n: 20 },
    { icon: "hourglass", form: "sec", n: 6 },
  ],
  sonnensturm: [
    { icon: "clock" },
    { icon: "sword", form: "mul", n: 3.8 },
    { icon: "heart", form: "plus", n: 24 },
  ],
  // === 20 Passive Fähigkeiten (4×5 symmetrisch nach Attributen) ===
  kraftader: [{ icon: "sword", form: "plus", n: 6, label: "Schaden im Kampf" }],
  flinkfuss: [{ icon: "tempo", form: "plus", n: 6, label: "Angriffsgeschw." }],
  lebensfunke: [{ icon: "heart", form: "plus", n: 10, label: "Heilwirkung" }],
  wuchtfluss: [{ icon: "sword", form: "plus", n: 10, label: "Fähigkeiten-Schaden" }],
  adlerauge: [{ icon: "crit", form: "plus", n: 4, label: "Krit. Chance" }],
  schildwacht: [
    { icon: "shield", form: "plus", n: 6, label: "Block (mit Schild)" },
    { icon: "shield", form: "plus", n: 5, label: "Schutz im Kampf" },
  ],
  schmetterkraft: [{ icon: "sword", form: "plus", n: 18, label: "Unter 40 % Gegner-LP" }],
  reflexblick: [
    { icon: "swoosh", form: "plus", n: 5, label: "Ausweichen" },
    { icon: "crit", form: "plus", n: 12, label: "Krit. Schaden" },
  ],
  dornenhaut: [{ icon: "thorns", form: "plus", n: 20, label: "Dornen im Kampf" }],
  windgeist: [{ icon: "hourglass", form: "minus", n: 8, label: "Abklingzeit" }],
  quellherz: [{ icon: "heart", form: "plus", n: 1.2, label: "Heilung alle 2 s" }],
  titanenkraft: [
    { icon: "sword", form: "plus", n: 10, label: "Schaden im Kampf" },
    { icon: "crit", form: "plus", n: 15, label: "Krit. Schaden" },
  ],
  klingentanz: [
    { icon: "tempo", form: "plus", n: 10, label: "Angriffsgeschw." },
    { icon: "crit", form: "plus", n: 6, label: "Krit. Chance" },
  ],
  bollwerkhaut: [
    { icon: "shield", form: "minus", n: 12, label: "Schutz im Kampf" },
    { icon: "thorns", form: "plus", n: 20, label: "Dornen im Kampf" },
  ],
};

export function isPassiveSkill(id: SkillId): boolean {
  return skillById(id)?.kind === "passive";
}

export function skillLineLabel(line: SkillLine): string {
  if ("label" in line && line.label !== undefined) {
    return line.label;
  }
  switch (line.icon) {
    case "clock":
      return "Abklingzeit";
    case "tempo":
      return line.form === "plus" ? "Angriffsgeschw." : "Lauftempo";
    case "sword":
      return line.form === "hits" ? "Schläge" : "Schaden";
    case "heart":
      return line.form === "count" ? "Bleibt mit Leben" : "Heilung";
    case "shield":
      return "Gegner-Schaden";
    case "hourglass":
      return "Dauer";
    case "swoosh":
      return "Ausweichen";
    case "eye":
      return "Blockt Treffer";
    case "pause":
      return "Betäubt Gegner";
    case "chest":
      return line.n === 25 ? "Alle Goldfunde" : "Beuteglück";
    case "coin":
      return "Truhenbonus";
    case "crossed":
      return "Rettet im Kampf";
    case "crit":
      return "Krit. Chance";
    case "poison":
      return "Giftschaden";
    case "thorns":
      return "Schaden zurück";
    case "leech":
      return "Lebensraub";
  }
}

export type SkillCardKind = "buy" | "poor" | "tier" | "slot" | "swap" | "placed";

export function skillCardState(events: readonly GameEvent[], personId: string, id: string, heroLevel = 99): { kind: SkillCardKind; aim: number | null } {
  const skill = skillById(id);
  const owned = ownedSkillIds(events, personId);
  if (skill === undefined || !owned.has(skill.id)) {
    if (skill !== undefined && !canUnlockSkill(skill.id, heroLevel, owned)) {
      return { kind: "tier", aim: null };
    }
    return { kind: skill !== undefined && goldOf(events, personId) >= skill.gold ? "buy" : "poor", aim: null };
  }
  if (skill.kind === "passive") {
    const cap = unlockedPassiveSlots(heroLevel);
    const pSlots = passiveLoadoutOf(events, personId, heroLevel);
    const at = pSlots.indexOf(skill.id);
    if (at >= 0 && at < cap) {
      return { kind: "placed", aim: at };
    }
    const free = pSlots.slice(0, cap).indexOf(null);
    return free >= 0 ? { kind: "slot", aim: free } : { kind: "swap", aim: 0 };
  }
  const slots = loadoutOf(events, personId);
  const at = slots.indexOf(skill.id);
  if (at >= 0) {
    return { kind: "placed", aim: at };
  }
  const free = slots.indexOf(null);
  return free >= 0 ? { kind: "slot", aim: free } : { kind: "swap", aim: 0 };
}

function roundDecimals(value: number, decimals: 1 | 2): number {
  const factor = decimals === 2 ? 100 : 10;
  return Math.round(value * factor) / factor;
}

function fmtSkillNum(value: number, decimals: 1 | 2 = 1): string {
  const rounded = roundDecimals(value, decimals);
  if (decimals === 2) {
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(".", ",");
  }
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
}

export function skillLineText(line: SkillLine, cdS: number | null, effLevel = 1, skillId?: SkillId, precision: 1 | 2 = 1): string {
  const mult = skillPowerMult(effLevel);
  if (line.icon === "clock") {
    const baseCd = cdS ?? 0;
    const effCd = Math.max(1, roundDecimals(baseCd * skillCdMult(effLevel), precision));
    return `${fmtSkillNum(effCd, precision)}s`;
  }
  if (line.form === "hits") {
    return `${line.n}×${Math.round(line.pct * mult)}%`;
  }
  if (line.form === "mul") {
    const scales = line.icon === "sword" || line.icon === "poison";
    const val = roundDecimals(line.n * (scales ? mult : 1), precision);
    return `×${fmtSkillNum(val, scales ? precision : 1)}`;
  }
  if (line.form === "plus") {
    let scaled: number;
    if (
      line.label === "Gegner verwundbar" ||
      line.label === "Schockwelle" ||
      line.label === "Schockwelle (max. 5×)" ||
      line.label === "Garantierter Krit" ||
      line.label === "Angriffsgeschw. (4s)"
    ) {
      scaled = line.n;
    } else if (skillId === "quellherz") {
      return `+${fmtSkillNum(quellherzRegenPct(effLevel), 1)}%`;
    } else if (skillId === "kraftader") {
      scaled = passiveMultPct(6, 12, effLevel);
    } else if (skillId === "flinkfuss") {
      scaled = passiveMultPct(6, 12, effLevel);
    } else if (skillId === "lebensfunke") {
      scaled = passiveMultPct(10, 20, effLevel);
    } else if (skillId === "wuchtfluss") {
      scaled = passiveMultPct(10, 20, effLevel);
    } else if (skillId === "adlerauge") {
      scaled = passiveStepPct(4, 0.5, 11, effLevel);
    } else if (skillId === "schildwacht") {
      scaled = line.label === "Schutz im Kampf" ? passiveStepPct(5, 0.5, 12.5, effLevel) : passiveMultPct(6, 12, effLevel);
    } else if (skillId === "glueckspfad") {
      scaled = line.icon === "coin" ? passiveMultPct(10, 18, effLevel) : passiveMultPct(15, 25, effLevel);
    } else if (skillId === "schmetterkraft") {
      scaled = passiveMultPct(18, 35, effLevel);
    } else if (skillId === "reflexblick") {
      scaled = line.icon === "swoosh" ? passiveStepPct(5, 0.5, 12.5, effLevel) : passiveMultPct(12, 24, effLevel);
    } else if (skillId === "dornenhaut") {
      scaled = passiveMultPct(20, 40, effLevel);
    } else if (skillId === "zweiteratem") {
      scaled = passiveMultPct(15, 30, effLevel);
    } else if (skillId === "goldregen") {
      scaled = passiveMultPct(25, 42, effLevel);
    } else if (skillId === "titanenkraft") {
      scaled = line.icon === "sword" ? passiveMultPct(10, 18, effLevel) : passiveMultPct(15, 28, effLevel);
    } else if (skillId === "klingentanz") {
      scaled = line.icon === "tempo" ? passiveMultPct(10, 18, effLevel) : passiveMultPct(6, 11, effLevel);
    } else if (skillId === "bollwerkhaut") {
      scaled = passiveMultPct(20, 38, effLevel);
    } else if (skillId === "phoenixherz" && line.icon === "heart") {
      scaled = passiveMultPct(line.n, 60, effLevel);
    } else if ((skillId === "klingensturm" || skillId === "schattenhieb") && line.icon === "swoosh") {
      scaled = line.n;
    } else if (skillId === "flinkstich" && line.icon === "tempo") {
      scaled = line.n;
    } else if (skillId === "schleichen" && line.icon === "sword") {
      scaled = Math.min(100, roundDecimals(50 + Math.max(0, effLevel - 1) * 4.2, 1));
    } else if (skillId === "schleichen" && line.icon === "swoosh") {
      scaled = Math.min(45, roundDecimals(20 + Math.max(0, effLevel - 1) * 2.1, 1));
    } else if (line.icon === "swoosh") {
      scaled = Math.min(35, roundDecimals(line.n * mult, precision));
    } else if (line.icon === "crit") {
      scaled = Math.min(65, roundDecimals(line.n * mult, precision));
    } else if (line.icon === "leech") {
      scaled = Math.min(65, roundDecimals(line.n * mult, precision));
    } else {
      scaled = roundDecimals(line.n * mult, precision);
    }
    return `+${fmtSkillNum(scaled, precision)}%`;
  }
  if (line.form === "minus") {
    const scaled =
      skillId === "standfest" && line.icon === "shield" && line.n === 50
        ? Math.min(60, roundDecimals(100 * (1 - Math.max(0.4, 0.5 / Math.sqrt(mult))), precision))
        : skillId === "frostpanzer" && line.icon === "shield"
          ? Math.min(50, roundDecimals(40 * Math.sqrt(mult), precision))
          : skillId === "eisenhaut" || skillId === "bollwerkhaut"
            ? passiveMultPct(line.n, 22, effLevel)
            : skillId === "windgeist"
              ? passiveMultPct(8, 15, effLevel)
              : line.n;
    return `−${fmtSkillNum(scaled, precision)}%`;
  }
  if (line.form === "sec") {
    let val = line.n;
    if (skillId === "standfest") {
      val = Math.min(5, line.n * mult);
    } else if (skillId === "felsblick" && cdS !== null) {
      val = line.n;
    }
    val = roundDecimals(val, skillId === "standfest" ? precision : 1);
    return `${fmtSkillNum(val, skillId === "standfest" ? precision : 1)}s`;
  }
  if (line.icon === "heart") {
    const pct = notfunkeRevivePct(effLevel, 1);
    return pct <= 0 ? String(line.n) : `${fmtSkillNum(pct, 1)}%`;
  }
  return `${line.n}×`;
}

export type SkillPreviewLine = {
  readonly line: SkillLine;
  readonly label: string;
  readonly current: string;
  readonly next: string;
  readonly changed: boolean;
};

/** Liefert für jede Werte-Zeile einer Fähigkeit die Vorher/Nachher-Werte für eine Zielstufe (mit automatischem 2-Nachkomma-Fallback bei feinen Stufen). */
export function skillUpgradePreview(
  id: SkillId,
  effLevel: number,
  targetEffLevel?: number,
): SkillPreviewLine[] {
  const skill = skillById(id);
  const lines = SKILL_FACTS[id];
  const curLv = Math.max(1, Math.floor(effLevel));
  const nextLv = Math.min(
    MAX_EFFECTIVE_SKILL_LEVEL,
    Math.max(curLv + 1, Math.floor(targetEffLevel ?? curLv + 1)),
  );
  const build = (precision: 1 | 2): SkillPreviewLine[] =>
    lines.map((line) => {
      const current = skillLineText(line, skill?.cdS ?? null, curLv, id, precision);
      const next = skillLineText(line, skill?.cdS ?? null, nextLv, id, precision);
      return {
        line,
        label: skillLineLabel(line),
        current,
        next,
        changed: current !== next,
      };
    });
  const base = build(1);
  if (nextLv > curLv && !base.some((row) => row.changed)) {
    return build(2);
  }
  return base;
}
