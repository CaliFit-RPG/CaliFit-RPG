import { PERSON_LOOK, sampleLook, type DollLook, type HairIndex, type Sex } from "./colors";
import { GEAR_CLASSES, type GearClass, type GearPiece } from "./gear/art";

export const CONTACT_THEMES = [
  { id: 1, ilvl: 5, name: "Räuberwald" },
  { id: 2, ilvl: 14, name: "Piratenküste" },
  { id: 3, ilvl: 22, name: "Windgebirge" },
  { id: 4, ilvl: 28, name: "Modder-Moor" },
  { id: 5, ilvl: 30, name: "Glutkamm" },
] as const;

export const CONTACT_HEIGHTS = [170, 340] as const;

const WEARERS = [
  { who: "Held1", look: PERSON_LOOK.Held1 },
  { who: "Held2", look: PERSON_LOOK.Held2 },
] as const;

export function classPiece(slot: GearClass, ilvl: number, quality = 1): GearPiece {
  return { id: `${slot}-${ilvl}`, slot, ilvl, quality };
}

export type ContactFigure = {
  key: string;
  who: string;
  look: DollLook;
  height: number;
  pieces: readonly GearPiece[];
};

/** Elf Grundformen mal fünf Gebiete, Held 1 und Held 2, 170 und 340. */
export function contactGrid(): Array<{ id: number; name: string; ilvl: number; rows: Array<{ slot: GearClass; figures: ContactFigure[] }> }> {
  return CONTACT_THEMES.map((theme) => ({
    id: theme.id,
    name: theme.name,
    ilvl: theme.ilvl,
    rows: GEAR_CLASSES.map((slot) => ({
      slot,
      figures: WEARERS.flatMap((wearer) =>
        CONTACT_HEIGHTS.map((height) => ({
          key: `${theme.id}-${slot}-${wearer.who}-${height}`,
          who: wearer.who,
          look: wearer.look,
          height,
          pieces: [classPiece(slot, theme.ilvl)],
        })),
      ),
    })),
  }));
}

function worn(id: string, who: string, look: DollLook, height: number, pieces: GearPiece[]): ContactFigure {
  return { key: id, who, look, height, pieces };
}

function hands(ilvl: number, slots: GearClass[]): GearPiece[] {
  return slots.map((slot, index) => ({ id: `${slot}-${index}-${ilvl}`, slot, ilvl, quality: 2 }));
}

/** Randfälle: Frisuren, Zweihand, zwei Einhand, voller Satz, kleine Höhen, Gebiet 4. */
export function contactEdges(): ContactFigure[] {
  const ilvl = 5;
  const cape = hands(ilvl, ["waffe", "schild", "umhang"]);
  const hairs: ContactFigure[] = [];
  for (const sex of ["m", "w"] as const satisfies readonly Sex[]) {
    for (const hair of [0, 1, 2, 3, 4] as const satisfies readonly HairIndex[]) {
      hairs.push(worn(`haar-${sex}${hair}`, sex === "m" ? "Mann" : "Frau", sampleLook(sex, hair), 170, cape));
    }
  }
  return [
    worn("pony", "Pferdeschwanz", { ...PERSON_LOOK.Held2, hair: 0 }, 170, cape),
    worn("lang", "Lang offen", { ...PERSON_LOOK.Held2, hair: 1 }, 170, cape),
    worn("zweihand", "Zweihand", PERSON_LOOK.Held1, 170, hands(ilvl, ["zweihand", "schild"])),
    worn("zwei-einhand", "Zwei Einhand", PERSON_LOOK.Held1, 170, [
      { id: "links", slot: "waffe", ilvl, quality: 2 },
      { id: "rechts", slot: "waffe", ilvl, quality: 3 },
    ]),
    worn("voll-m", "Voller Satz", PERSON_LOOK.Held1, 170, hands(ilvl, ["umhang", "ruestung", "beine", "schuhe", "handschuhe", "waffe", "schild"])),
    worn("voll-w", "Voller Satz", PERSON_LOOK.Held2, 170, hands(ilvl, ["umhang", "ruestung", "beine", "schuhe", "handschuhe", "waffe", "schild"])),
    worn("hoehe-90", "90 px", PERSON_LOOK.Held1, 90, [classPiece("waffe", ilvl)]),
    worn("hoehe-48", "48 px", PERSON_LOOK.Held1, 48, [classPiece("waffe", ilvl, 4)]),
    worn("gebiet-4", "Gebiet 4", PERSON_LOOK.Held2, 170, [classPiece("schild", 28, 4)]),
    worn("gebiet-5", "Gebiet 5", PERSON_LOOK.Held2, 170, [classPiece("schild", 30, 4)]),
    ...hairs,
  ];
}
