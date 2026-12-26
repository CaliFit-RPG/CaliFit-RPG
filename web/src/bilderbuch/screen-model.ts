import { HAIR_NAMES, type HairIndex, type Sex, sampleLook, type DollLook } from "./colors";

const HAIR: readonly HairIndex[] = [0, 1, 2, 3, 4];

export type HairCell = {
  readonly sex: Sex;
  readonly hair: HairIndex;
  readonly name: string;
  readonly look: DollLook;
};

/** Zehn Frisuren, fünf je Körper, für die Probe-Übersicht. */
export function hairCells(): readonly HairCell[] {
  return (["m", "w"] as const).flatMap((sex) =>
    HAIR.map((hair) => ({
      sex,
      hair,
      name: HAIR_NAMES[sex][hair] ?? "",
      look: sampleLook(sex, hair),
    })),
  );
}
