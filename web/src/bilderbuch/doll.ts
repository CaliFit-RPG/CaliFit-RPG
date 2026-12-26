import type { DollLook } from "./colors";
import { FIST, arme, armeFront2H } from "./parts/arme";
import { augen } from "./parts/augen";
import { haarHinten } from "./parts/haar-hinten";
import { haarVorne } from "./parts/haar-vorne";
import { hals } from "./parts/hals";
import { hose } from "./parts/hose";
import { kopf } from "./parts/kopf";
import { oberteil } from "./parts/oberteil";
import { schatten } from "./parts/schatten";
import { schuhe } from "./parts/schuhe";

/**
 * Ausrüstungsebenen. Leer = kein DOM-Knoten. Ringe und Amulett gibt es an der Figur nicht.
 * Zeichenfläche `0 0 200 300`, Figur von vorn.
 * Waffenhand ist links im Bild (58, 217), Nebenhand rechts im Bild (142, 217).
 * Hinten nach vorn: Umhang, Haar hinten, Schuhe (Basis), Hose, Beine, Schuhe (Stiefel),
 * Arme, Oberteil, Rüstung, Nebenhand, Waffe, Handschuhe, Hals, Kopf, Augen, Haar vorne.
 * Ohne angelegten Gegenstand fehlt der Knoten.
 * Die `waffe`-Ebene trägt den Anker `waffe-hinten` an der Nebenhand, ohne Grafik.
 * Beidhändiges Greifen wäre eine eigene Armzeichnung und gehört nicht in 0.7.6.
 */
export type DollSlots = {
  readonly ruestung?: string;
  readonly waffe?: string;
  readonly umhang?: string;
  readonly nebenhand?: string;
  readonly beine?: string;
  readonly schuhe?: string;
  readonly handschuhe?: string;
};

export type DollInput = {
  readonly look: DollLook;
  readonly id: string;
  readonly label: string;
  readonly happy?: boolean;
  readonly slots?: DollSlots;
  readonly twoHanded?: boolean;
  readonly viewBox?: string;
};

function safeId(id: string): string {
  const clean = id.replace(/[^A-Za-z0-9-]/g, "");
  return clean.length > 0 ? clean : "doll";
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function slot(name: keyof DollSlots, body: string | undefined): string {
  if (body === undefined || body.length === 0) {
    return "";
  }
  return `<g data-slot="${name}">${body}</g>`;
}

/** Zweiter Griff der Zweihand. Nur der Anker, und nur wenn eine Waffe liegt. */
function weapon(body: string | undefined): string {
  if (body === undefined || body.length === 0) {
    return "";
  }
  return `<g data-slot="waffe">${body}<g data-anchor="waffe-hinten" transform="translate(${FIST.right} ${FIST.y})"></g></g>`;
}

/** Schichtfigur. Leere Ausrüstungsschlitze fehlen im DOM. */
export function dollMarkup(input: DollInput): string {
  const id = safeId(input.id);
  const { look } = input;
  const named = input.label.length > 0;
  const a11y = named ? `role="img" aria-label="${escapeAttr(input.label)}"` : `aria-hidden="true"`;
  const slots = input.slots;
  const umhang = slot("umhang", slots?.umhang);
  const schuheSlot = slot("schuhe", slots?.schuhe);
  const beine = slot("beine", slots?.beine);
  const ruestung = slot("ruestung", slots?.ruestung);
  const nebenhand = slot("nebenhand", slots?.nebenhand);
  const handschuhe = slot("handschuhe", slots?.handschuhe);
  const waffe = weapon(slots?.waffe);
  const box = input.viewBox ?? "0 0 200 300";
  const ratio = input.viewBox ? ` preserveAspectRatio="xMidYMid meet"` : "";
  const twoHanded = input.twoHanded ?? (slots?.waffe?.includes('data-gear="zweihand"') === true);
  return `<svg class="doll" viewBox="${box}"${ratio} ${a11y} xmlns="http://www.w3.org/2000/svg">${schatten()}<g class="doll-bob">${umhang}${haarHinten(look.sex, look.hair)}${schuhe()}${hose()}${beine}${schuheSlot}${arme(twoHanded)}${oberteil(look.sex, id)}${ruestung}${twoHanded ? armeFront2H() : ""}${nebenhand}${waffe}${handschuhe}${hals()}${kopf(look.sex, look.hair, id)}${augen(look.sex, input.happy === true)}${haarVorne(look.sex, look.hair, id)}</g></svg>`;
}
