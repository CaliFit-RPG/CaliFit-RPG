import type { PersonName } from "./model";

/** Haut und Wangen. Ein Hautton, später erweiterbar. */
export const SKIN = "#f6d2b4";
export const CHEEK = "#f3907e";

/** Kleidung, acht warme Töne. Index fest, bis die Erstellung kommt. */
export const CC = ["#7aa35a", "#e07a3d", "#d4534a", "#3d7ec4", "#e2b23a", "#8a5a36", "#5a3a22", "#c46a8a"] as const;

/** Haare, sechs warme Töne. */
export const HC = ["#7a4a24", "#4a2e1c", "#c47a32", "#e2c07a", "#6b3a28", "#a86b3c"] as const;

/** Augen, fünf Töne. */
export const EC = ["#3d6fb6", "#5a7a3a", "#6a4632", "#2f4f6a", "#7a5a32"] as const;

export type Sex = "m" | "w";
export type HairIndex = 0 | 1 | 2 | 3 | 4;

export type DollLook = {
  readonly sex: Sex;
  readonly hair: HairIndex;
  readonly hairColor: string;
  readonly eye: string;
  readonly top: string;
  readonly pants: string;
  readonly shoes: string;
};

export const HAIR_NAMES: Record<Sex, readonly string[]> = {
  m: ["Strubbel", "Seitenscheitel", "Igel", "Locken", "Wuschel"],
  w: ["Pferdeschwanz", "Lang offen", "Dutt", "Zwei Zöpfe", "Bob"],
};

/** Neutrale Standard-Profile (Held 1, 3, 4 männlich, Held 2 weiblich). Indizes fest im Code. */
export const PERSON_LOOK: Record<string, DollLook> = {
  Held1: { sex: "m", hair: 0, hairColor: HC[0], eye: EC[0], top: CC[0], pants: CC[5], shoes: CC[6] },
  Held2: { sex: "w", hair: 1, hairColor: HC[3], eye: EC[4], top: CC[7], pants: CC[5], shoes: CC[6] },
  Held3: { sex: "m", hair: 2, hairColor: HC[2], eye: EC[1], top: CC[1], pants: CC[5], shoes: CC[6] },
  Held4: { sex: "m", hair: 4, hairColor: HC[1], eye: EC[2], top: CC[3], pants: CC[5], shoes: CC[6] },
};

/** Deterministisches Standard-Aussehen für beliebige dynamische Mitglieder-IDs. */
export function defaultLookFor(person: PersonName): DollLook {
  const preset = PERSON_LOOK[person];
  if (preset !== undefined) {
    return preset;
  }
  let hash = 0;
  for (let i = 0; i < person.length; i += 1) {
    hash = (hash * 31 + person.charCodeAt(i)) >>> 0;
  }
  const sex: Sex = hash % 2 === 0 ? "m" : "w";
  const hair = (hash % 5) as HairIndex;
  return {
    sex,
    hair,
    hairColor: HC[(hash >>> 2) % HC.length] ?? HC[0],
    eye: EC[(hash >>> 4) % EC.length] ?? EC[0],
    top: CC[(hash >>> 6) % CC.length] ?? CC[0],
    pants: CC[5],
    shoes: CC[6],
  };
}

/** Probe-Frisur: gleiche schlichte Kleidung, Haarfarbe aus der Palette. */
export function sampleLook(sex: Sex, hair: HairIndex): DollLook {
  return {
    sex,
    hair,
    hairColor: HC[hair % HC.length] ?? HC[0],
    eye: EC[hair % EC.length] ?? EC[0],
    top: CC[0],
    pants: CC[5],
    shoes: CC[6],
  };
}

export function dollVars(look: DollLook): Record<string, string> {
  return {
    "--haar": look.hairColor,
    "--oberteil": look.top,
    "--hose": look.pants,
    "--schuhe": look.shoes,
    "--augen": look.eye,
  };
}
