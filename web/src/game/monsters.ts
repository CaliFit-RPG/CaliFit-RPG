/** Reine Gegnerdaten. Die Art hängt nur an Etappe und Gegnernummer. */

import { AREA_COUNT, areaOfStage } from "./areas";

export type FoeMove = "wobble" | "hop" | "sway";
export type FoeRole = "normal" | "leader" | "boss";

export type Species = {
  readonly id: string;
  readonly name: string;
  readonly top: number;
  readonly cx: number;
  readonly move: FoeMove;
};

export type AreaMonsters = {
  readonly areaId: number;
  readonly themeId: string;
  readonly species: readonly Species[];
  readonly boss: Species;
  readonly crown: "blaetter" | "muschel" | "feder" | "seerose" | "flamme";
};

export type FoeKind = {
  readonly kindId: string;
  readonly variant: 0 | 1;
  readonly role: FoeRole;
};

const PATHS: readonly (readonly number[])[] = [
  [1, 2, 1, 2, 3, 1, 2, 3],
  [1, 2, 4, 2, 1, 3, 4, 2],
  [2, 1, 5, 3, 4, 2, 5, 1],
  [3, 1, 6, 4, 2, 5, 6, 2],
  [4, 7, 2, 5, 6, 1, 7, 3],
];

function species(id: string, name: string, top: number, cx: number, move: FoeMove): Species {
  return { id, name, top, cx, move };
}

export const AREA_MONSTERS: readonly AreaMonsters[] = [
  {
    areaId: 1,
    themeId: "raeuberwald",
    crown: "blaetter",
    species: [
      species("fellknuff", "Fellknuff", 8, 58, "wobble"),
      species("graupelz", "Graupelz", 22, 52, "sway"),
      species("pfeilstrolch", "Pfeilstrolch", 14, 58, "hop"),
      species("keulenkarl", "Keulenkarl", 18, 60, "wobble"),
      species("narbenfang", "Narbenfang", 10, 58, "sway"),
      species("funkelzipfel", "Funkelzipfel", 8, 56, "sway"),
      species("spaehnase", "Spähnase", 14, 64, "hop"),
    ],
    boss: species("hauptmann-rotfeder", "Hauptmann Rotfeder", 16, 80, "sway"),
  },
  {
    areaId: 2,
    themeId: "piratenkueste",
    crown: "muschel",
    species: [
      species("pfuetzling", "Pfützling", 58, 60, "wobble"),
      species("zangenzipf", "Zangenzipf", 18, 60, "hop"),
      species("blubbling", "Blubbling", 30, 60, "wobble"),
      species("kajuetenkerl", "Kajütenkerl", 14, 58, "hop"),
      species("singmuschel", "Singmuschel", 22, 60, "sway"),
      species("glibberbrocken", "Glibberbrocken", 18, 60, "wobble"),
      species("rummelmaat", "Rummelmaat", 12, 58, "sway"),
    ],
    boss: species("kaeptn-salzbart", "Käpt'n Salzbart", 14, 78, "sway"),
  },
  {
    areaId: 3,
    themeId: "windgebirge",
    crown: "feder",
    species: [
      species("flatterfalter", "Flatterfalter", 16, 60, "hop"),
      species("windpieper", "Windpieper", 8, 60, "hop"),
      species("klippenkobold", "Klippenkobold", 16, 58, "hop"),
      species("klippenwaechter", "Klippenwächter", 12, 58, "sway"),
      species("hangraeuber", "Hangräuber", 12, 58, "sway"),
      species("zinnensoldat", "Zinnensoldat", 10, 58, "sway"),
      species("baron-windbausch", "Baron Windbausch", 10, 60, "sway"),
    ],
    boss: species("sturmfried", "Sturmfried", 10, 80, "sway"),
  },
  {
    areaId: 4,
    themeId: "moddermoor",
    crown: "seerose",
    species: [
      species("moorfrosch", "Moor-Frosch", 20, 60, "hop"),
      species("schlammschnecke", "Schlamm-Schnecke", 18, 62, "wobble"),
      species("irrlichtwicht", "Irrlicht-Wicht", 12, 60, "sway"),
      species("schilfkaefer", "Schilf-Käfer", 22, 60, "hop"),
      species("torfkroete", "Torf-Kröte", 16, 60, "wobble"),
      species("nebelkranich", "Nebel-Kranich", 10, 60, "sway"),
      species("wurzelgnom", "Wurzel-Gnom", 12, 60, "wobble"),
    ],
    boss: species("koenig-quakbart", "König Quakbart", 16, 80, "wobble"),
  },
  {
    areaId: 5,
    themeId: "glutkamm",
    crown: "flamme",
    species: [
      species("funkenfloh", "Funken-Floh", 18, 60, "hop"),
      species("aschling", "Aschling", 10, 60, "wobble"),
      species("lavaschnecke", "Lava-Schnecke", 18, 60, "wobble"),
      species("glutkrabbe", "Glut-Krabbe", 24, 60, "hop"),
      species("schmiedewicht", "Schmiede-Wicht", 12, 60, "sway"),
      species("magmamolch", "Magma-Molch", 16, 62, "hop"),
      species("basaltklotz", "Basalt-Klotz", 14, 60, "wobble"),
    ],
    boss: species("schmiedekoenig-glutbart", "Schmiedekönig Glutbart", 32, 80, "wobble"),
  },
];

export function areaMonsters(areaId: number): AreaMonsters | null {
  const direct = AREA_MONSTERS.find((pack) => pack.areaId === areaId);
  if (direct) {
    return direct;
  }
  if (!Number.isInteger(areaId) || areaId < 4 || areaId > AREA_COUNT) {
    return null;
  }
  const rotated = AREA_MONSTERS[(areaId - 1) % AREA_MONSTERS.length];
  return rotated ? { ...rotated, areaId } : null;
}

export function speciesById(id: string): Species | null {
  for (const pack of AREA_MONSTERS) {
    if (pack.boss.id === id) {
      return pack.boss;
    }
    const found = pack.species.find((item) => item.id === id);
    if (found) {
      return found;
    }
  }
  return null;
}

export function crownOf(id: string): AreaMonsters["crown"] | null {
  for (const pack of AREA_MONSTERS) {
    if (pack.boss.id === id || pack.species.some((item) => item.id === id)) {
      return pack.crown;
    }
  }
  return null;
}

/** Art aus Etappe und Gegnernummer. Gebiete ohne Tabelle und alles Unbekannte: null. */
export function kindFor(stage: number, index: number): FoeKind | null {
  if (!Number.isInteger(stage) || stage < 1 || stage > 500 || !Number.isInteger(index) || index < 1 || index > 9) {
    return null;
  }
  const pack = areaMonsters(areaOfStage(stage).id);
  if (!pack) {
    return null;
  }
  const mission = (stage - 1) % 20;
  const path = Math.floor(mission / 4);
  const row = PATHS[path] ?? PATHS[0];
  const shift = (2 * (mission % 4)) % row.length;
  const order = row.slice(shift).concat(row.slice(0, shift));
  const variant = ((stage + index) % 2) as 0 | 1;
  if (index === 9) {
    if (mission === 19) {
      return { kindId: pack.boss.id, variant, role: "boss" };
    }
    const highest = Math.max(...row);
    const leader = pack.species[highest - 1];
    return leader ? { kindId: leader.id, variant, role: "leader" } : null;
  }
  const number = order[index - 1];
  const picked = number === undefined ? undefined : pack.species[number - 1];
  return picked ? { kindId: picked.id, variant, role: "normal" } : null;
}
