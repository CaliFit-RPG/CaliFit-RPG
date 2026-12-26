import { CC, EC, HC, defaultLookFor, type DollLook, type HairIndex } from "../bilderbuch/colors";
import { chosenLook, type GameEvent, type LookChoice, type PersonId, type Sex } from "../engine";

export const HERO_TABS = ["haar", "augen", "hemd", "hose", "schuhe"] as const;
export type HeroTab = (typeof HERO_TABS)[number];

export function defaultChoice(person: PersonId): LookChoice {
  const look = defaultLookFor(person);
  return {
    sex: look.sex,
    hair: look.hair,
    hairColor: paletteIndex(HC, look.hairColor),
    eyeColor: paletteIndex(EC, look.eye),
    top: paletteIndex(CC, look.top),
    pants: paletteIndex(CC, look.pants),
    shoes: paletteIndex(CC, look.shoes),
  };
}

export function dollFromChoice(choice: LookChoice): DollLook {
  return {
    sex: choice.sex,
    hair: hairIndex(choice.hair),
    hairColor: HC[choice.hairColor] ?? HC[0],
    eye: EC[choice.eyeColor] ?? EC[0],
    top: CC[choice.top] ?? CC[0],
    pants: CC[choice.pants] ?? CC[0],
    shoes: CC[choice.shoes] ?? CC[0],
  };
}

/** Geschlecht wechselt die Frisurenliste. Die Farben bleiben, die Frisur springt auf die erste. */
export function withSex(choice: LookChoice, sex: Sex): LookChoice {
  if (choice.sex === sex) {
    return choice;
  }
  return { ...choice, sex, hair: 0 };
}

export function portraitLook(choice: LookChoice | null): DollLook | undefined {
  return choice === null ? undefined : dollFromChoice(choice);
}

export function needsHero(events: readonly GameEvent[], person: PersonId, day: string): boolean {
  return chosenLook(events, person, day) === null;
}

/** Dialog nachholen, wenn diese Person noch kein Aussehen hat und nichts darüber liegt. */
export function heroCatchUp(personId: PersonId | null, events: readonly GameEvent[], day: string, blocked: boolean): boolean {
  return personId !== null && !blocked && needsHero(events, personId, day);
}

/** Zurücksetzen trifft die Person auf diesem Gerät. */
export function resetAffectsSelf(scope: string, person: PersonId): boolean {
  return scope === "all" || scope === person;
}

function paletteIndex(list: readonly string[], value: string): number {
  const found = list.indexOf(value);
  return found < 0 ? 0 : found;
}

function hairIndex(value: number): HairIndex {
  if (value === 1 || value === 2 || value === 3 || value === 4) {
    return value;
  }
  return 0;
}
