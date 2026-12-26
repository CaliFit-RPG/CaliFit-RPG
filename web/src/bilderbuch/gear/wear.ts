import type { DollLook } from "../colors";
import { dollMarkup, type DollInput, type DollSlots } from "../doll";
import { itemArt, type GearPiece } from "./art";

/**
 * Höhe der Figur in px.
 * Ab 100 mit Zierteil, von 60 bis 99 nur die Grundform, darunter keine Ausrüstung.
 */
export function equippedDoll(input: DollInput & { pieces?: readonly GearPiece[]; height: number }): string {
  const { pieces, height, ...rest } = input;
  if (pieces === undefined || pieces.length === 0 || height < 60) {
    return dollMarkup(rest);
  }
  const twoHanded = pieces.some((piece) => piece.slot === "zweihand");
  return dollMarkup({ ...rest, twoHanded, slots: gearSlots(pieces, rest.look.sex, height >= 100) });
}

/**
 * Zweihand wird beidhändig vor dem Körper gehalten und lässt die Nebenhand leer.
 * Die zweite Einhand wird um x = 100 gespiegelt (+14° statt −14°).
 * Der zweite Anker bleibt der leere Punkt in der Waffenebene; kein zweiter Griff.
 */
export function gearSlots(pieces: readonly GearPiece[], sex: DollLook["sex"], zier: boolean): DollSlots {
  const slots: { -readonly [K in keyof DollSlots]?: string } = {};
  const zwei = pieces.find((piece) => piece.slot === "zweihand");
  const twoHanded = zwei !== undefined;
  const weapons = pieces.filter((piece) => piece.slot === "waffe");
  const shield = pieces.find((piece) => piece.slot === "schild");
  for (const piece of pieces) {
    if (piece.slot === "waffe" || piece.slot === "zweihand" || piece.slot === "schild" || piece.slot === "ring" || piece.slot === "amulett") {
      continue;
    }
    slots[piece.slot] = itemArt(piece, sex, { zier, twoHanded }).figur;
  }
  if (zwei) {
    slots.waffe = itemArt(zwei, sex, { zier }).figur;
    return slots;
  }
  const main = weapons.find((piece) => piece.hand === "main") ?? (weapons.every((piece) => piece.hand !== "off") ? weapons[0] : undefined);
  if (main) {
    slots.waffe = itemArt(main, sex, { zier, hand: "main" }).figur;
  }
  const off = weapons.find((piece) => piece.hand === "off") ?? weapons.find((piece) => piece !== main);
  if (off) {
    slots.nebenhand = itemArt(off, sex, { zier, hand: "off" }).figur;
    return slots;
  }
  if (shield) {
    slots.nebenhand = itemArt(shield, sex, { zier }).figur;
  }
  return slots;
}
