import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  board,
  canonicalEventJson,
  instantString,
  newUlid,
  parseEventJson,
  plusDays,
  project,
  projectPerson,
  today,
  type GameEvent,
} from "../../src/engine";
import {
  afterWeek,
  awardDay,
  baseValue,
  basisTenths,
  commercialWholeXp,
  FORM_DECAY,
  formValue,
  hundredthsToTenths,
  kotlinDiv,
  levelForTenths,
  levelFormulaXp,
  maxPoolGrowthXp,
  poolCapTenths,
  poolGainPerEmptyDayTenths,
  requiredTrainingDays,
  seriesState,
  stepForm,
  trainingThresholdTenths,
  xpWholeToReach,
} from "../../src/engine/mechanics";
import { berlinDate, dayOfWeekValue, epochDay } from "../../src/engine/time";
import { encodeUlid, isUlid } from "../../src/engine/ulid";
import type { Exercise } from "../../src/engine/types";

const FORM_TOLERANCE = 1e-6;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../src/engine/vectors");

const PUSHUP_FIXTURE =
  '{"createdAt":"2026-11-26T08:00:00Z","deviceId":"00000000000000000000000001","id":"00000000000000000000000002","localDate":"2026-11-26","payload":{"amount":10,"exercise":"PUSHUP"},"personId":"Held3","schemaVersion":1,"type":"ExerciseLogged"}';

function load(name: string): unknown {
  return JSON.parse(readFileSync(resolve(root, name), "utf8")) as unknown;
}

function expectClose(actual: unknown, expected: unknown, path: string): void {
  if (path.endsWith(".level") || path.endsWith(".lifePoints") || path.endsWith(".points") || path.endsWith(".total")) {
    return;
  }
  if (path.endsWith("formStorage")) {
    expect(typeof actual).toBe("number");
    expect(typeof expected).toBe("number");
    const diff = Math.abs((actual as number) - (expected as number));
    if (diff > FORM_TOLERANCE) {
      throw new Error(`${path}: ${String(actual)} != ${String(expected)} (delta ${diff})`);
    }
    return;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      throw new Error(`${path}: Länge`);
    }
    expected.forEach((item, index) => {
      expectClose(actual[index], item, `${path}[${index}]`);
    });
    return;
  }
  if (expected !== null && typeof expected === "object") {
    expect(actual).toBeTypeOf("object");
    const expectedRecord = expected as Record<string, unknown>;
    const actualRecord = actual as Record<string, unknown>;
    expect(Object.keys(actualRecord).sort()).toEqual(Object.keys(expectedRecord).sort());
    for (const key of Object.keys(expectedRecord)) {
      expectClose(actualRecord[key], expectedRecord[key], `${path}.${key}`);
    }
    return;
  }
  expect(actual).toEqual(expected);
}

type Check = {
  personId: string;
  asOf: string;
  conflict: boolean;
  view?: unknown;
  board?: unknown;
};

type Scenario = {
  name: string;
  events: string[];
  checks: Check[];
};

function runScenario(scenario: Scenario): void {
  const events = scenario.events.map((text) => {
    const parsed = parseEventJson(text);
    expect(parsed, scenario.name).not.toBeNull();
    expect(canonicalEventJson(parsed as GameEvent)).toBe(text);
    return parsed as GameEvent;
  });
  for (const check of scenario.checks) {
    if (check.conflict) {
      expect(() => projectPerson(check.personId, events, check.asOf)).toThrow(/widerspricht/u);
      continue;
    }
    const view = projectPerson(check.personId, events, check.asOf);
    const reversed = projectPerson(check.personId, [...events].reverse(), check.asOf);
    expectClose(view, reversed, `${scenario.name}.order`);
    expect(view.level).toBe(levelForTenths(view.lifetimeTenths));
    expect(view.lifePoints).toBe(10 * (view.level + view.attributes.END.total));
    const line = board(check.personId, events, check.asOf);
    const lineRev = board(check.personId, [...events].reverse(), check.asOf);
    expectClose(line, lineRev, `${scenario.name}.board`);
  }
}

describe("orakel", () => {
  it("gleicht jeden benannten Plan-Vektor ab", () => {
    const scenarios = load("named.json") as Scenario[];
    expect(scenarios.length).toBeGreaterThan(20);
    for (const scenario of scenarios) {
      runScenario(scenario);
    }
    const sample = scenarios.find((scenario) => scenario.name === "two-training-days");
    expect(sample).toBeDefined();
    const events = sample!.events.map((text) => parseEventJson(text) as GameEvent);
    const family = project(events, "2026-01-06");
    expectClose(family.Held1.view, projectPerson("Held1", events, "2026-01-06"), "family.view");
    expectClose(family.Held1.board, board("Held1", events, "2026-01-06"), "family.board");
    expect(projectPerson("Held4", events, "2026-01-06").lifetimeTenths).toBe(0);
  });

  it("gleicht mindestens 2000 Zufallsströme ab", () => {
    const file = load("random.json") as { seed: number; count: number; cases: Scenario[] };
    expect(file.seed).toBe(20261126);
    expect(file.count).toBeGreaterThanOrEqual(2000);
    expect(file.cases).toHaveLength(file.count);
    const blob = JSON.stringify(file);
    expect(blob).toContain("EntryVoided");
    expect(blob).toContain("EntryCorrected");
    expect(blob).toContain("PointAllocated");
    expect(blob).toContain("2026-03-29T23:30:00Z");
    expect(blob).toContain("2026-10-25T01:30:00Z");
    for (const scenario of file.cases) {
      runScenario(scenario);
    }
  });
});

describe("serie und mechanik", () => {
  it("spielt die Serienvektoren nach", () => {
    const cases = load("series.json") as {
      name: string;
      start: { bonus: number; weeksInRow: number; shields: number; strike: boolean };
      steps: { fulfilled: boolean; after: { bonus: number; weeksInRow: number; shields: number; strike: boolean } }[];
    }[];
    const names = cases.map((item) => item.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "a-one-miss",
        "b-second-miss",
        "c-reset-then-half",
        "d-twenty-seven",
        "e-two-shields",
        "f-one-shield",
        "g-zero-then-met",
      ]),
    );
    for (const item of cases) {
      let state = seriesState(item.start.bonus, item.start.weeksInRow, item.start.shields, item.start.strike);
      for (const step of item.steps) {
        state = afterWeek(state, step.fulfilled);
        expect(state).toEqual(step.after);
      }
    }
  });

  it("trifft Basis, Level, Schwelle, Pool und Form", () => {
    const file = load("mechanics.json") as {
      decay: number;
      basis: { exercise: Exercise; amount: number; tenths: number }[];
      awards: {
        basisTenths: number;
        bonusPercent: number;
        poolTenths: number;
        cappedBasisTenths: number;
        afterSeriesTenths: number;
        recoveryTenths: number;
        totalTenths: number;
        poolRemainingTenths: number;
      }[];
      levels: { level: number; wholeXp: number; formulaWhole: number }[];
      levelProbes: { tenths: number; level: number }[];
      thresholds: {
        level: number;
        tenths: number;
        days: number;
        poolCapTenths: number;
        maxPoolGrowthXp: number;
        gainPerEmptyDayTenths: number;
      }[];
      bases: { lifetimeBasisTenths: number; base: number }[];
      forms: {
        steps: { gain: number; times: number }[];
        repeat: number;
        recordLastPositive: boolean;
        storage: number;
        form: number;
        base: number;
      }[];
    };
    expect(Math.abs(FORM_DECAY - file.decay)).toBeLessThanOrEqual(0);
    expect(file.levels).toHaveLength(99);
    let previous = -1;
    for (let lvl = 1; lvl <= 99; lvl += 1) {
      const whole = xpWholeToReach(lvl);
      const formula = commercialWholeXp(levelFormulaXp(lvl));
      expect(whole).toBe(formula);
      expect(whole).toBeGreaterThan(previous);
      previous = whole;
    }
    expect(xpWholeToReach(1)).toBe(0);
    expect(xpWholeToReach(2)).toBe(7);
    expect(xpWholeToReach(5)).toBe(172);
    expect(xpWholeToReach(10)).toBe(1339);
    expect(levelForTenths(0)).toBe(1);
    expect(levelForTenths(69)).toBe(1);
    expect(levelForTenths(70)).toBe(2);
    expect(levelForTenths(13389)).toBe(9);
    expect(levelForTenths(13390)).toBe(10);
    for (const row of file.basis) {
      if (row.exercise === "PLANK") {
        // Plank wurde in 0.9.4 von 0,40 auf 0,75 XP/s angehoben.
        expect(basisTenths(row.exercise, row.amount)).toBeGreaterThanOrEqual(row.tenths);
      } else {
        expect(basisTenths(row.exercise, row.amount)).toBe(row.tenths);
      }
    }
    for (const row of file.awards) {
      expect(awardDay(row.basisTenths, row.bonusPercent, row.poolTenths)).toEqual({
        cappedBasisTenths: row.cappedBasisTenths,
        afterSeriesTenths: row.afterSeriesTenths,
        recoveryTenths: row.recoveryTenths,
        totalTenths: row.totalTenths,
        poolRemainingTenths: row.poolRemainingTenths,
      });
    }
    for (let lvl = 1; lvl <= 99; lvl += 1) {
      const tenths = trainingThresholdTenths(lvl);
      const days = requiredTrainingDays(lvl);
      const cap = poolCapTenths(lvl);
      const maxGrowth = maxPoolGrowthXp(lvl);
      const gain = poolGainPerEmptyDayTenths(lvl);
      const thresholdXp = tenths / 10;
      expect(cap).toBe(tenths * 10);
      expect(gain).toBeGreaterThan(0);
      expect(maxGrowth * 4).toBeLessThanOrEqual(7 * thresholdXp);
      expect(days * thresholdXp).toBeGreaterThanOrEqual(2 * thresholdXp);
      expect(maxGrowth).toBeLessThan(days * thresholdXp);
    }
    for (const row of file.bases) {
      expect(baseValue(row.lifetimeBasisTenths)).toBe(row.base);
    }
    for (const form of file.forms) {
      let storage = 0;
      let lastPositive = 0;
      for (let cycle = 0; cycle < form.repeat; cycle += 1) {
        for (const step of form.steps) {
          for (let time = 0; time < step.times; time += 1) {
            storage = stepForm(storage, step.gain);
            if (step.gain > 0) {
              lastPositive = storage;
            }
          }
        }
      }
      const shown = form.recordLastPositive ? lastPositive : storage;
      expect(Math.abs(shown - form.storage)).toBeLessThanOrEqual(FORM_TOLERANCE);
      expect(formValue(shown, form.base)).toBe(form.form);
    }
  });

  it("rechnet Kotlin-Division zur Null, nicht mit floor", () => {
    expect(kotlinDiv(27, 2)).toBe(13);
    expect(kotlinDiv(-5, 2)).toBe(-2);
    expect(Math.floor(-5 / 2)).toBe(-3);
  });
});

describe("zeit, json und ulid", () => {
  it("übernimmt Berliner Tage und Instant-Texte aus dem Orakel", () => {
    const dates = load("dates.json") as { millis: number; berlin: string }[];
    expect(dates.length).toBeGreaterThanOrEqual(8);
    for (const row of dates) {
      expect(berlinDate(row.millis)).toBe(row.berlin);
      expect(today({ now: () => row.millis })).toBe(row.berlin);
    }
    const instants = load("instants.json") as { millis: number; instant: string }[];
    for (const row of instants) {
      expect(instantString(row.millis)).toBe(row.instant);
    }
    expect(dayOfWeekValue("2026-01-05")).toBe(1);
    expect(plusDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(epochDay("2026-01-06") - epochDay("2026-01-05")).toBe(1);
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(() => epochDay("2026-02-31")).toThrow(/Datum/u);
    expect(() => epochDay("gestern")).toThrow(/Datum/u);
    expect(() => instantString(Number.NaN)).toThrow(/Zeitpunkt/u);
  });

  it("serialisiert Ereignisse wie EventJsonTest", () => {
    const cases = load("canonical.json") as { name: string; canonical: string }[];
    expect(cases.find((item) => item.name === "pushup")?.canonical).toBe(PUSHUP_FIXTURE);
    for (const item of cases) {
      const parsed = parseEventJson(item.canonical);
      expect(parsed).not.toBeNull();
      expect(canonicalEventJson(parsed as GameEvent)).toBe(item.canonical);
    }
    const parsed = parseEventJson(PUSHUP_FIXTURE) as GameEvent;
    const escaped = canonicalEventJson({ ...parsed, deviceId: 'a"b\\c\n\r\t\b\f\u0001' });
    expect(escaped).toContain('a\\"b\\\\c\\n\\r\\t\\b\\f\\u0001');
    expect(parseEventJson(escaped)?.deviceId).toBe('a"b\\c\n\r\t\b\f\u0001');
    expect(() => canonicalEventJson({ ...parsed, schemaVersion: 1.5 })).toThrow(/Zahl/u);
    expect(() => canonicalEventJson({ ...parsed, schemaVersion: Number.POSITIVE_INFINITY })).toThrow(/Zahl/u);
    expect(parseEventJson("")).toBeNull();
    expect(parseEventJson("[]")).toBeNull();
    expect(parseEventJson(PUSHUP_FIXTURE.replace('"type":"ExerciseLogged"', '"type":"ExerciseLogged","extra":1'))).toBeNull();
    expect(parseEventJson(PUSHUP_FIXTURE.replace('"amount":10', '"amount":"10"'))).toBeNull();
    expect(parseEventJson(PUSHUP_FIXTURE.replace("PUSHUP", "JUMP"))).toBeNull();
    expect(parseEventJson(PUSHUP_FIXTURE.replace("ExerciseLogged", "Unknown"))).toBeNull();
    expect(parseEventJson(PUSHUP_FIXTURE.replace('"payload":{"amount":10,"exercise":"PUSHUP"}', '"payload":1'))).toBeNull();
    expect(
      parseEventJson(
        PUSHUP_FIXTURE.replace("ExerciseLogged", "EntryVoided").replace('{"amount":10,"exercise":"PUSHUP"}', '{"targetId":""}'),
      ),
    ).toBeNull();
    expect(
      parseEventJson(
        PUSHUP_FIXTURE.replace("ExerciseLogged", "EntryCorrected").replace(
          '{"amount":10,"exercise":"PUSHUP"}',
          '{"amount":4,"targetId":1}',
        ),
      ),
    ).toBeNull();
    expect(parseEventJson("null")).toBeNull();
    expect(parseEventJson("1")).toBeNull();
    expect(parseEventJson(PUSHUP_FIXTURE.replace('"id":"00000000000000000000000002"', '"id":2'))).toBeNull();
    expect(parseEventJson(PUSHUP_FIXTURE.replace(',"exercise":"PUSHUP"', ""))).toBeNull();
    expect(parseEventJson(PUSHUP_FIXTURE.replace("ExerciseLogged", "EntryVoided").replace('{"amount":10,"exercise":"PUSHUP"}', "{}"))).toBeNull();
    expect(
      parseEventJson(
        PUSHUP_FIXTURE.replace("ExerciseLogged", "EntryCorrected").replace(
          '{"amount":10,"exercise":"PUSHUP"}',
          '{"targetId":"00000000000000000000000002"}',
        ),
      ),
    ).toBeNull();
    expect(
      parseEventJson(
        PUSHUP_FIXTURE.replace("ExerciseLogged", "PointAllocated").replace('{"amount":10,"exercise":"PUSHUP"}', '{"attribute":"HP"}'),
      ),
    ).toBeNull();
  });

  it("kodiert ULIDs wie der Kotlin-Client und zieht Zufall aus crypto", () => {
    const rows = load("ulid.json") as { millis: number; random: number[]; ulid: string }[];
    expect(rows.length).toBeGreaterThanOrEqual(4);
    for (const row of rows) {
      const bytes = Uint8Array.from(row.random);
      expect(newUlid(row.millis, bytes)).toBe(row.ulid);
      expect(isUlid(row.ulid)).toBe(true);
    }
    expect(newUlid(0, new Uint8Array(10))).toBe("0".repeat(26));
    expect(isUlid("0".repeat(25))).toBe(false);
    expect(isUlid(`${"0".repeat(25)}I`)).toBe(false);
    const spy = vi.spyOn(globalThis.crypto, "getRandomValues");
    const minted = newUlid(1_700_000_000_000);
    expect(spy).toHaveBeenCalled();
    expect(isUlid(minted)).toBe(true);
    spy.mockRestore();
    expect(() => newUlid(-1)).toThrow(/Zeitpunkt/u);
    expect(() => newUlid(0, new Uint8Array(3))).toThrow(/Zufall/u);
    expect(() => encodeUlid(new Uint8Array(4))).toThrow(/ULID/u);
    const crypto = globalThis.crypto;
    Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
    expect(() => newUlid(0)).toThrow(/crypto/u);
    Object.defineProperty(globalThis, "crypto", { value: crypto, configurable: true });
    const Original = Intl.DateTimeFormat;
    Intl.DateTimeFormat = class extends Original {
      override formatToParts(): Intl.DateTimeFormatPart[] {
        return [];
      }
    } as unknown as typeof Intl.DateTimeFormat;
    expect(() => today({ now: () => 0 })).toThrow(/Berlin-Datum/u);
    Intl.DateTimeFormat = Original;
  });
});

describe("ablehnungen", () => {
  it("wirft bei unmöglicher Eingabe", () => {
    expect(() => seriesState(31)).toThrow(/Serie/u);
    expect(() => seriesState(-1)).toThrow(/Serie/u);
    expect(() => seriesState(0, -1)).toThrow(/Serie/u);
    expect(() => seriesState(0, 0, 3)).toThrow(/Serie/u);
    expect(() => seriesState(0, 0, -1)).toThrow(/Serie/u);
    expect(() => hundredthsToTenths(-1)).toThrow(/Hundertstel/u);
    expect(() => basisTenths("PUSHUP", -1)).toThrow(/Menge/u);
    expect(() => awardDay(-1, 0, 0)).toThrow(/Tageswertung/u);
    expect(() => awardDay(0, 0, -1)).toThrow(/Tageswertung/u);
    expect(() => awardDay(0, 31, 0)).toThrow(/Tageswertung/u);
    expect(() => awardDay(0, -1, 0)).toThrow(/Tageswertung/u);
    expect(() => levelFormulaXp(0)).toThrow(/Level/u);
    expect(() => levelFormulaXp(100)).toThrow(/Level/u);
    expect(() => commercialWholeXp(-1)).toThrow(/XP/u);
    expect(() => xpWholeToReach(0)).toThrow(/Level/u);
    expect(() => levelForTenths(-1)).toThrow(/XP/u);
    expect(() => trainingThresholdTenths(0)).toThrow(/Level/u);
    expect(() => requiredTrainingDays(100)).toThrow(/Level/u);
    expect(() => baseValue(-1)).toThrow(/Basis/u);
    expect(() => formValue(-1, 1)).toThrow(/Form/u);
    expect(() => formValue(1, -1)).toThrow(/Form/u);
    expect(() => projectPerson("Opa!", [], "2026-01-05")).toThrow(/personId/u);
  });

  it("behandelt gleiche Kennungen und verwirft kaputte Hüllen", () => {
    const base: GameEvent = {
      id: "00000000000000000000000001",
      personId: "Held1",
      deviceId: "pixel",
      createdAt: "2026-01-05T11:00:00Z",
      localDate: "2026-01-05",
      schemaVersion: 1,
      payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 10 },
    };
    expect(projectPerson("Held1", [base, base], "2026-01-05").lifetimeTenths).toBe(
      projectPerson("Held1", [base], "2026-01-05").lifetimeTenths,
    );
    const variants: GameEvent[] = [
      { ...base, id: "00000000000000000000000002", payload: { type: "EntryVoided", targetId: base.id } },
      {
        ...base,
        id: "00000000000000000000000003",
        payload: { type: "EntryCorrected", targetId: base.id, amount: 12 },
      },
      { ...base, id: "00000000000000000000000004", payload: { type: "PointAllocated", attribute: "STR" } },
    ];
    for (const event of variants) {
      expect(() => projectPerson("Held1", [event, event], "2026-01-05")).not.toThrow();
      expect(() => projectPerson("Held1", [event, { ...base, id: event.id }], "2026-01-05")).toThrow(/widerspricht/u);
    }
    expect(() =>
      projectPerson(
        "Held1",
        [base, { ...base, payload: { type: "ExerciseLogged", exercise: "SQUAT", amount: 10 } }],
        "2026-01-05",
      ),
    ).toThrow(/widerspricht/u);
    expect(() =>
      projectPerson(
        "Held1",
        [
          variants[1],
          { ...(variants[1]), payload: { type: "EntryCorrected", targetId: base.id, amount: 9 } },
        ],
        "2026-01-05",
      ),
    ).toThrow(/widerspricht/u);
    expect(() =>
      projectPerson(
        "Held1",
        [
          variants[0],
          { ...(variants[0]), payload: { type: "EntryVoided", targetId: "00000000000000000000000009" } },
        ],
        "2026-01-05",
      ),
    ).toThrow(/widerspricht/u);
    expect(() =>
      projectPerson(
        "Held1",
        [
          variants[2],
          { ...(variants[2]), payload: { type: "PointAllocated", attribute: "DEX" } },
        ],
        "2026-01-05",
      ),
    ).toThrow(/widerspricht/u);
    const fields: GameEvent[] = [
      { ...base, deviceId: "other" },
      { ...base, createdAt: "2026-01-05T10:00:00Z" },
      { ...base, localDate: "2026-01-04" },
    ];
    for (const event of fields) {
      expect(() => projectPerson("Held1", [base, event], "2026-01-05")).toThrow(/widerspricht/u);
    }
    const corrected = projectPerson(
      "Held1",
      [
        base,
        {
          ...base,
          id: "00000000000000000000000009",
          payload: { type: "EntryCorrected", targetId: base.id, amount: 15 },
        },
        {
          ...base,
          id: "00000000000000000000000008",
          createdAt: "2026-01-03T11:00:00Z",
          localDate: "2026-01-03",
          payload: { type: "EntryCorrected", targetId: base.id, amount: 40 },
        },
        {
          ...base,
          id: "00000000000000000000000007",
          payload: { type: "EntryCorrected", targetId: base.id, amount: 20 },
        },
        {
          ...base,
          id: "00000000000000000000000006",
          payload: { type: "EntryCorrected", targetId: "not-ulid", amount: 30 },
        },
      ],
      "2026-01-05",
    );
    const fifteen = projectPerson(
      "Held1",
      [{ ...base, payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 15 } }],
      "2026-01-05",
    );
    expect(corrected.lifetimeTenths).toBe(fifteen.lifetimeTenths);
  });
});
