/** 25 Gebiete, je 20 Etappen. Die Etappennummer bleibt der Schlüssel. Inhalte der Materialien kommen mit 0.7.5. */

export const STAGE_CAP = 500;
export const AREA_COUNT = 25;
export const MISSIONS = 20;

export type AreaArt = "wiese" | "wald" | "huegel" | "kueste" | "gebirge" | "moor" | "vulkan";

export type Area = {
  readonly id: number;
  readonly name: string;
  readonly art: AreaArt;
  readonly first: number;
  readonly last: number;
  readonly lMin: number;
  readonly lMax: number;
  readonly boss: number;
  readonly materials: readonly string[];
};

const NAMES = ["Wiese", "Wald", "Hügel"] as const;
const THEME_NAMES: Readonly<Record<number, string>> = {
  1: "Räuberwald",
  2: "Piratenküste",
  3: "Windgebirge",
  4: "Modder-Moor",
  5: "Glutkamm",
};
const ARTS: readonly AreaArt[] = ["wiese", "wald", "huegel"];
const THEME_ART: Readonly<Record<number, AreaArt>> = {
  1: "wald",
  2: "kueste",
  3: "gebirge",
  4: "moor",
  5: "vulkan",
};

function themeArt(id: number): AreaArt {
  return THEME_ART[id] ?? ARTS[(id - 1) % 3] ?? "wiese";
}

export function areaById(id: number): Area | null {
  if (!Number.isInteger(id) || id < 1 || id > AREA_COUNT) {
    return null;
  }
  const first = MISSIONS * id - (MISSIONS - 1);
  const last = MISSIONS * id;
  let lMin: number;
  let lMax: number;
  if (id === 1) {
    lMin = 1;
    lMax = 10;
  } else if (id === 2) {
    lMin = 11;
    lMax = 18;
  } else if (id === 3) {
    lMin = 19;
    lMax = 25;
  } else {
    // Gebiete 4–25 (22 Gebiete) bilden Stufen 26–99 lückenlos auf den realen Helden-Bereich ab.
    const prevEnd = id === 4 ? 25 : 25 + Math.round(((id - 4) * 74) / 22);
    const nextEnd = 25 + Math.round(((id - 3) * 74) / 22);
    lMin = prevEnd + 1;
    lMax = nextEnd;
  }
  const cycle = Math.floor((id - 1) / 3);
  const base = NAMES[(id - 1) % 3] ?? "Wiese";
  return {
    id,
    name: THEME_NAMES[id] ?? (cycle === 0 ? base : `${base} ${cycle + 1}`),
    art: themeArt(id),
    first,
    last,
    lMin,
    lMax,
    boss: last,
    materials: [],
  };
}

export function areas(): readonly Area[] {
  const list: Area[] = [];
  for (let id = 1; id <= AREA_COUNT; id += 1) {
    const area = areaById(id);
    if (area) {
      list.push(area);
    }
  }
  return list;
}

export function areaOfStage(stage: number): Area {
  const id = Math.ceil(stage / MISSIONS);
  const area = areaById(id);
  if (!area) {
    throw new Error("Etappe");
  }
  return area;
}

/** Mission i (0–19) im Gebiet: Lmin + floor(i · (Lmax − Lmin + 1) / 20). */
export function monsterLevel(stage: number): number {
  const area = areaOfStage(stage);
  const index = stage - area.first;
  return area.lMin + Math.floor((index * (area.lMax - area.lMin + 1)) / MISSIONS);
}

export function isAreaBoss(stage: number): boolean {
  return stage === areaOfStage(stage).boss;
}

/** Tier eines Gegenstands anhand der Gebietsstufen (T1 = Räuberwald 1–10, T2 = Piratenküste 11–18, T3 = Windgebirge 19–25, T4–T25 = 26–99). */
export function tierForLevel(ilvl: number): number {
  const safe = Number.isFinite(ilvl) ? Math.max(1, Math.min(99, Math.floor(ilvl))) : 1;
  for (let id = 1; id <= AREA_COUNT; id += 1) {
    const area = areaById(id);
    if (area && safe >= area.lMin && safe <= area.lMax) {
      return id;
    }
  }
  return AREA_COUNT;
}

/** Erste Etappe dieser Monsterstufe, die kein Gebietsboss ist. */
export function stageForMonster(level: number): number {
  for (let stage = 1; stage <= STAGE_CAP; stage += 1) {
    if (monsterLevel(stage) === level && !isAreaBoss(stage)) {
      return stage;
    }
  }
  for (let stage = 1; stage <= STAGE_CAP; stage += 1) {
    if (monsterLevel(stage) === level) {
      return stage;
    }
  }
  throw new Error("Monsterstufe");
}
