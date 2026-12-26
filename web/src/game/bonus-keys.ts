/** Wertetabelle. Alle 12 Boni sind aktiv und wirken im Kampf oder bei Beute & Gold. */

export type BonusArt = "mal" | "punkte" | "fund";

export type BonusKey = {
  readonly label: string;
  readonly art: BonusArt;
  /** Bis zum Soft-Cap wirkt jeder Punkt 1:1 linear; darüber greift weiches Diminishing Returns bis zum Cap. */
  readonly softCap: number | null;
  readonly cap: number | null;
  readonly active: boolean;
  readonly wirkt: "kampf" | "beutel" | "beides" | "fund";
};

export const BONUS_KEYS = {
  dmg: { label: "Schaden", art: "mal", softCap: 40, cap: 120, active: true, wirkt: "kampf" },
  life: { label: "Leben", art: "mal", softCap: 40, cap: 120, active: true, wirkt: "kampf" },
  armor: { label: "Schutz", art: "punkte", softCap: 25, cap: 40, active: true, wirkt: "kampf" },
  block: { label: "Blockchance", art: "punkte", softCap: 35, cap: 50, active: true, wirkt: "kampf" },
  cdr: { label: "Abklingzeit", art: "punkte", softCap: 20, cap: 35, active: true, wirkt: "kampf" },
  thorns: { label: "Dornen", art: "mal", softCap: 40, cap: 80, active: true, wirkt: "kampf" },
  gold: { label: "Goldfund", art: "mal", softCap: 50, cap: 100, active: true, wirkt: "beides" },
  critChance: { label: "Krit. Chance", art: "punkte", softCap: 35, cap: 55, active: true, wirkt: "kampf" },
  critDmg: { label: "Krit. Schaden", art: "mal", softCap: 100, cap: 240, active: true, wirkt: "kampf" },
  dodge: { label: "Ausweichen", art: "punkte", softCap: 25, cap: 40, active: true, wirkt: "kampf" },
  hit: { label: "Angriffsgeschwindigkeit", art: "mal", softCap: 30, cap: 75, active: true, wirkt: "kampf" },
  magicFind: { label: "Beuteglück", art: "fund", softCap: 60, cap: 120, active: true, wirkt: "fund" },
} as const satisfies Record<string, BonusKey>;

export type BonusName = keyof typeof BONUS_KEYS;

export type BonusTotals = { readonly [K in BonusName]: number };

export const SKILL_AFFIX_IDS = [
  "charge",
  "breath",
  "spurt",
  "standfest",
  "wirbel",
  "wachschild",
  "lebensquell",
  "mutsprung",
  "lichtfunke",
  "wuchthieb",
  "kraftschub",
  "schleichen",
  "felsblick",
  "flinkstich",
  "donnerschlag",
  "heilnebel",
  "ruhepol",
  "scharfblick",
  "spaltklinge",
  "klingensturm",
  "dornenschild",
  "schildstoss",
  "kampfrausch",
  "kraftwelle",
  "giftklinge",
  "blutdurst",
  "erdbeben",
  "schattenhieb",
  "brechhieb",
  "frostpanzer",
  "spiegelwall",
  "seelenfeuer",
  "sternenkomet",
  "schattenzwilling",
  "titanenbollwerk",
  "berserkerzorn",
  "zeitklinge",
  "aegislicht",
  "sonnensturm",
  "weltenbaum",
  "kraftader",
  "flinkfuss",
  "eisenhaut",
  "lebensfunke",
  "wuchtfluss",
  "adlerauge",
  "schildwacht",
  "glueckspfad",
  "schmetterkraft",
  "reflexblick",
  "dornenhaut",
  "zweiteratem",
  "goldregen",
  "windgeist",
  "notfunke",
  "quellherz",
  "titanenkraft",
  "klingentanz",
  "bollwerkhaut",
  "phoenixherz",
] as const;

const KNOWN_SKILL_AFFIX_SET = new Set<string>(SKILL_AFFIX_IDS);

/** Affix-Schlüssel für +X auf eine Fähigkeit (z. B. `skillCharge`). */
export function skillBonusKey(skillId: string): string {
  return `skill${skillId.charAt(0).toUpperCase()}${skillId.slice(1)}`;
}

/** Liefert die zugehörige Skill-ID, wenn ein Item-Affix `+X auf Skill` beschreibt, sonst null. */
export function skillIdFromBonusKey(key: string): string | null {
  if (!key.startsWith("skill") || key.length <= 5) {
    return null;
  }
  const rest = key.slice(5);
  const candidate = `${rest.charAt(0).toLowerCase()}${rest.slice(1)}`;
  return KNOWN_SKILL_AFFIX_SET.has(candidate) ? candidate : null;
}

/** Weicher Deckel je Schlüssel (1:1 bis softCap, danach stetige Sättigung bis cap; NaN wird als 0 behandelt). */
export function capBonusValue(key: BonusName, rawValue: number): number {
  const spec: BonusKey = BONUS_KEYS[key];
  if (!spec.active) {
    return 0;
  }
  const sum = Number.isFinite(rawValue) ? Math.max(0, rawValue) : 0;
  if (spec.cap === null) {
    return sum;
  }
  const soft = spec.softCap ?? spec.cap;
  if (sum <= soft || spec.cap <= soft) {
    return Math.round(Math.min(spec.cap, sum) * 100) / 100;
  }
  const excess = sum - soft;
  const room = spec.cap - soft;
  const effective = soft + (room * excess) / (excess + room);
  return Math.min(spec.cap, Math.round(effective * 10) / 10);
}

/** Sättigungszustand eines Rohwerts: "ok" unter Soft-Cap, "soft" im Diminishing-Returns-Bereich, "high" nahe Cap. */
export function bonusSaturation(key: BonusName, rawValue: number): "ok" | "soft" | "high" {
  const spec: BonusKey = BONUS_KEYS[key];
  const sum = Number.isFinite(rawValue) ? Math.max(0, rawValue) : 0;
  if (spec.softCap === null || spec.cap === null || sum < spec.softCap) {
    return "ok";
  }
  const eff = capBonusValue(key, sum);
  return eff >= spec.cap * 0.85 ? "high" : "soft";
}

/** Deckel je Schlüssel. Inaktive Schlüssel bleiben 0, NaN-Werte werden sicher auf 0 normiert. */
export function capBonus(raw: Readonly<Record<string, number>>): BonusTotals {
  const out = {} as { [K in BonusName]: number };
  for (const key of Object.keys(BONUS_KEYS) as BonusName[]) {
    out[key] = capBonusValue(key, raw[key] ?? 0);
  }
  return out;
}
