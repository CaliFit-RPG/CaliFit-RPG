import { describe, expect, it } from "vitest";
import { parseEventJson } from "../../src/engine/json";
import { chosenLook, project } from "../../src/engine/project";
import type { GameEvent, LookChoice } from "../../src/engine/types";
import { defaultChoice, dollFromChoice, heroCatchUp, needsHero, portraitLook, resetAffectsSelf, withSex } from "../../src/ui/hero-screen-model";
import { lookEvent } from "../../src/ui/journal";
import { sheetDoll } from "../../src/ui/sheet-model";

const DAY = "2026-11-26";
const DEVICE = "01ADMNADMNADMNADMNADMNADMN";

const CHOICE: LookChoice = { sex: "m", hair: 2, hairColor: 1, eyeColor: 0, top: 3, pants: 5, shoes: 6 };

function exercise(id: string): GameEvent {
  return {
    id,
    personId: "Held1",
    deviceId: DEVICE,
    createdAt: "2026-11-26T08:00:00Z",
    localDate: DAY,
    schemaVersion: 1,
    payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 10 },
  };
}

function look(id: string, createdAt: string, choice: LookChoice = CHOICE, personId: GameEvent["personId"] = "Held1"): GameEvent {
  return {
    id,
    personId,
    deviceId: DEVICE,
    createdAt,
    localDate: DAY,
    schemaVersion: 1,
    payload: { type: "LookChosen", ...choice },
  };
}

describe("LookChosen", () => {
  it("lässt XP, Tage und Serien unverändert und nimmt das letzte Aussehen", () => {
    const base = [exercise("01JKMNPQRSTVWXYZJKMNPQRSTV")];
    const before = project(base, DAY).Held1;
    const first = look("01NPQRSTVWXYZNPQRSTVWXYZAB", "2026-11-26T09:00:00Z", { ...CHOICE, hair: 1 });
    const second = look("01NPQRSTVWXYZNPQRSTVWXYZAC", "2026-11-26T10:00:00Z");
    const after = project([...base, first, second], DAY).Held1;
    expect(after.view).toEqual(before.view);
    expect(after.board).toEqual(before.board);
    expect(before.look).toBeNull();
    expect(after.look).toEqual(CHOICE);
    expect(chosenLook([second, first], "Held1", DAY)).toEqual(CHOICE);
    const tied = look("01NPQRSTVWXYZNPQRSTVWXYZAZ", "2026-11-26T10:00:00Z", { ...CHOICE, hair: 4 });
    expect(chosenLook([second, tied], "Held1", DAY)?.hair).toBe(4);
    const only = project([look("01NPQRSTVWXYZNPQRSTVWXYZAD", "2026-11-26T08:00:00Z")], DAY).Held1;
    expect(only.view.lifetimeTenths).toBe(0);
    expect(only.view.series.weeksInRow).toBe(0);
    expect(Object.values(only.board.records).every((record) => record.bestDay === 0 && record.bestWeek === 0)).toBe(true);
    expect(needsHero(base, "Held1", DAY)).toBe(true);
    expect(needsHero([...base, second], "Held1", DAY)).toBe(false);
    expect(heroCatchUp(null, base, DAY, false)).toBe(false);
    expect(heroCatchUp("Held1", base, DAY, false)).toBe(true);
    expect(heroCatchUp("Held1", base, DAY, true)).toBe(false);
    expect(heroCatchUp("Held1", [...base, second], DAY, false)).toBe(false);
    expect(heroCatchUp("Held2", [...base, second], DAY, false)).toBe(true);
    expect(resetAffectsSelf("all", "Held1")).toBe(true);
    expect(resetAffectsSelf("Held1", "Held1")).toBe(true);
    expect(resetAffectsSelf("Held2", "Held1")).toBe(false);
  });

  it("lehnt fremde Schlüssel und Indizes außerhalb ab", () => {
    const raw = {
      id: "01JKMNPQRSTVWXYZJKMNPQRSTV",
      personId: "Held1",
      deviceId: DEVICE,
      createdAt: "2026-11-26T08:00:00Z",
      localDate: DAY,
      schemaVersion: 1,
      type: "LookChosen",
      payload: { eyeColor: 0, hair: 0, hairColor: 0, pants: 0, sex: "m", shoes: 0, top: 0 },
    };
    expect(parseEventJson(JSON.stringify(raw))?.payload).toMatchObject({ type: "LookChosen", hair: 0 });
    expect(parseEventJson(JSON.stringify({ ...raw, payload: { ...raw.payload, hair: 5 } }))).toBeNull();
    expect(parseEventJson(JSON.stringify({ ...raw, payload: { ...raw.payload, hairColor: 6 } }))).toBeNull();
    expect(parseEventJson(JSON.stringify({ ...raw, payload: { ...raw.payload, eyeColor: 5 } }))).toBeNull();
    expect(parseEventJson(JSON.stringify({ ...raw, payload: { ...raw.payload, top: 8 } }))).toBeNull();
    expect(parseEventJson(JSON.stringify({ ...raw, payload: { ...raw.payload, pants: 1.5 } }))).toBeNull();
    expect(parseEventJson(JSON.stringify({ ...raw, payload: { ...raw.payload, cape: 1 } }))).toBeNull();
    expect(parseEventJson(JSON.stringify({ ...raw, payload: { ...raw.payload, sex: "x" } }))).toBeNull();
  });

  it("füllt die Personen und behält Farben beim Geschlecht", () => {
    const held1 = defaultChoice("Held1");
    expect(held1.sex).toBe("m");
    expect(held1.hair).toBe(0);
    const held2 = defaultChoice("Held2");
    expect(held2.sex).toBe("w");
    const switched = withSex(held1, "w");
    expect(switched.hair).toBe(0);
    expect(switched.top).toBe(held1.top);
    expect(withSex(held1, "m")).toEqual(held1);
    expect(dollFromChoice(held1).top).toBe(sheetDoll("Held1", held1).top);
    expect(portraitLook(null)).toBeUndefined();
    expect(sheetDoll("Held2", null).sex).toBe("w");
    const built = lookEvent({ personId: "Held3", deviceId: DEVICE, choice: defaultChoice("Held3"), nowMs: Date.parse("2026-11-26T08:00:00Z") });
    expect(built.payload.type).toBe("LookChosen");
    expect(built.personId).toBe("Held3");
  });
});
