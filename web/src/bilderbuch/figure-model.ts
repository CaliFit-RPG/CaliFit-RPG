import { dollMarks } from "#doll-probe";
import { defaultLookFor, dollVars, type DollLook } from "./colors";
import { dollMarkup, type DollSlots } from "./doll";
import { stateLabel, type FigureState, type PersonName } from "./model";
import { szene, szeneWinter } from "./parts/szene";

/** Kopf inklusive Ahoge, für den runden Avatar. */
export const WHO_BOX = "-8 -18 216 230";

export function personLook(person: PersonName): DollLook {
  return defaultLookFor(person);
}

export function portraitWhoHtml(person: PersonName, look: DollLook = defaultLookFor(person)): string {
  return dollMarkup({ look, id: `who-${person}`, label: "", viewBox: WHO_BOX });
}

/** Jeder runde Avatar zeigt den Kopf. Ohne frame gilt derselbe Ausschnitt. */
export function portraitAvatar(
  person: PersonName,
  look?: DollLook,
): { frame: "who"; html: string } {
  return { frame: "who", html: portraitWhoHtml(person, look ?? defaultLookFor(person)) };
}

export function heldHtml(person: PersonName, state: FigureState, look: DollLook = defaultLookFor(person), slots?: DollSlots): string {
  return dollMarkup({
    look,
    id: `held-${person}`,
    label: `${person}, ${stateLabel(state)}`,
    happy: state === "ruht",
    slots: slots ?? dollMarks(),
  });
}

/** Kleines Schlafzeichen neben dem Kopf. */
export function restMarkHtml(): string {
  return `<svg class="zzz" viewBox="0 0 72 56" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke="#3a2416" stroke-linecap="round" stroke-linejoin="round"><path d="M4 26 H24 L4 40 H24" stroke-width="3.4"/><path d="M28 16 H44 L28 28 H44" stroke-width="2.8"/><path d="M48 6 H60 L48 16 H60" stroke-width="2.2"/></g></svg>`;
}

export function sceneHtml(winter = false): string {
  return winter ? szeneWinter() : szene();
}

export { dollVars };
