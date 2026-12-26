import { displayXp } from "../engine";
import { personCape } from "../ui/theme";

export const PEOPLE = ["Held1", "Held2", "Held3", "Held4"] as const;
export type PersonName = string;

export const FIGURE_STATES = ["frisch", "muede", "ruht"] as const;
export type FigureState = (typeof FIGURE_STATES)[number];

export const LEVEL_UP_MS = 1200;

export type GearTier = 1 | 2 | 3 | 4;
export type ArtStage = GearTier;
export type HeldPose = "frisch" | "ruht";

/** 1 = Level 1–9, 2 = 10–24, 3 = 25–39, 4 = ab 40. Steuert in S8 keine Grafik mehr. */
export function gearTier(level: number): GearTier {
  if (level < 10) {
    return 1;
  }
  if (level < 25) {
    return 2;
  }
  if (level < 40) {
    return 3;
  }
  return 4;
}

/** Jede Stufe hat ein eigenes Bild. */
export function artStage(tier: GearTier): ArtStage {
  return tier;
}

/** „müde“ ist eine entsättigte Variante von „frisch“. „ruht“ behält dieselbe Körpergeometrie. */
export function heldPose(state: FigureState): HeldPose {
  return state === "ruht" ? "ruht" : "frisch";
}

export function personColor(person: PersonName): string {
  const known = personCape[person as keyof typeof personCape];
  if (known !== undefined) {
    return known;
  }
  const paletteCycle = [personCape.Held1, personCape.Held2, personCape.Held3, personCape.Held4];
  let hash = 0;
  for (let i = 0; i < person.length; i += 1) {
    hash = (hash * 31 + person.charCodeAt(i)) >>> 0;
  }
  return paletteCycle[hash % paletteCycle.length] ?? personCape.Held1;
}

const STATE_LABEL: Record<FigureState, string> = {
  frisch: "frisch",
  muede: "müde",
  ruht: "ruht",
};

export function stateLabel(state: FigureState): string {
  return STATE_LABEL[state];
}

/** Gleiche Schreibweise wie die Bestenliste der App (`pointsLabel`). */
export function formatTenths(tenths: number): string {
  return String(displayXp(tenths));
}

export type BoardRow = {
  readonly person: PersonName;
  readonly level: number;
  readonly lifetimeTenths: number;
  readonly weekTenths: number;
};

/** Feste Probe-Zeilen, damit die Bestenliste ohne Engine-Lauf die vier Farben zeigt. */
export const BOARD_ROWS: readonly BoardRow[] = [
  { person: "Held1", level: 3, lifetimeTenths: 42, weekTenths: 20 },
  { person: "Held3", level: 15, lifetimeTenths: 220, weekTenths: 40 },
  { person: "Held4", level: 30, lifetimeTenths: 1100, weekTenths: 50 },
  { person: "Held2", level: 40, lifetimeTenths: 4000, weekTenths: 80 },
];

export function orderedBoard(rows: readonly BoardRow[] = BOARD_ROWS): BoardRow[] {
  return [...rows].sort((left, right) => {
    if (right.level !== left.level) {
      return right.level - left.level;
    }
    if (right.lifetimeTenths !== left.lifetimeTenths) {
      return right.lifetimeTenths - left.lifetimeTenths;
    }
    return left.person < right.person ? -1 : 1;
  });
}

export function levelLine(row: BoardRow): string {
  return `Level ${row.level} · ${formatTenths(row.lifetimeTenths)} XP`;
}

export function weekLine(row: BoardRow): string {
  return `Diese Woche ${formatTenths(row.weekTenths)}`;
}

export type ProbeView = "held" | "board" | "frisuren";

export type ProbeQuery = {
  readonly view: ProbeView;
  readonly person: PersonName;
  readonly level: number;
  readonly state: FigureState;
  readonly tier: GearTier;
  readonly stage: ArtStage;
  readonly levelUp: boolean;
  /** Eingefrorener Animationsfortschritt 0…1. `null` spielt die 1,2 s ab. */
  readonly frozen: number | null;
  readonly loop: boolean;
};

function readPerson(raw: string | null): PersonName {
  if (raw === "Held1" || raw === "Held2" || raw === "Held3" || raw === "Held4") {
    return raw;
  }
  return "Held1";
}

function readState(raw: string | null): FigureState {
  if (raw === "frisch" || raw === "muede" || raw === "ruht") {
    return raw;
  }
  return "frisch";
}

function readLevel(raw: string | null): number {
  if (raw === null || raw === "") {
    return 3;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return 3;
  }
  return Math.max(1, Math.trunc(value));
}

function readFrozen(raw: string | null): number | null {
  if (raw === null || raw === "") {
    return null;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return null;
  }
  return Math.min(1, Math.max(0, value));
}

export function readProbe(search: string): ProbeQuery {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const level = readLevel(params.get("level"));
  const tier = gearTier(level);
  return {
    view: params.get("view") === "board" ? "board" : params.get("view") === "frisuren" ? "frisuren" : "held",
    person: readPerson(params.get("person")),
    level,
    state: readState(params.get("state")),
    tier,
    stage: artStage(tier),
    levelUp: params.get("fx") === "levelup",
    frozen: readFrozen(params.get("t")),
    loop: params.get("loop") === "1",
  };
}
