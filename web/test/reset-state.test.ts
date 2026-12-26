import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { newUlid } from "../src/engine";
import {
  EMPTY_RESET_STATE,
  advancedPersons,
  applyResetToState,
  applyRestoreToState,
  classifyDriveLine,
  cutoffForPerson,
  decodeUlidTime,
  equalResetStates,
  keepLineForResets,
  mergeResetStates,
  normalizeResetState,
  parseResetStateJson,
  resetStateFromLegacy,
  safeEventNowMs,
  serializeResetState,
  type ResetState,
} from "../src/sync/reset-state";
import { formatResetHeader, parseResetHeader } from "../src/sync/google-drive";

describe("ResetState CRDT-Ledger", () => {
  it("erfüllt Kommutativität, Assoziativität und Idempotenz bei mergeResetStates", () => {
    const a = { all: 1000, persons: { Held3: 2000, Held2: 1500 } };
    const b = { all: 1200, persons: { Held3: 1800, Held1: 3000 } };
    const c = { all: 900, persons: { Held2: 2500, Held4: 1100 } };

    // Kommutativität
    expect(mergeResetStates(a, b)).toEqual(mergeResetStates(b, a));
    // Assoziativität
    expect(mergeResetStates(mergeResetStates(a, b), c)).toEqual(mergeResetStates(a, mergeResetStates(b, c)));
    // Idempotenz
    expect(mergeResetStates(a, a)).toEqual(a);
    // Kompaktierung: Held4 (1100 <= all=1200) wird aus persons entfernt, da all=1200 stärker ist
    const merged = mergeResetStates(mergeResetStates(a, b), c);
    expect(merged).toEqual({ all: 1200, persons: { Held3: 2000, Held2: 2500, Held1: 3000 } });
    expect(cutoffForPerson(merged, "Held4")).toBe(1200);
    expect(cutoffForPerson(merged, "Held3")).toBe(2000);
  });

  it("verliert bei Reset(Alle, T1) -> Reset(Held2, T2) -> Reset(Held3, T3) niemals frühere Cuts", () => {
    const s1 = applyResetToState(EMPTY_RESET_STATE, "all", 1000);
    const s2 = applyResetToState(s1, "Held2", 2000);
    const s3 = applyResetToState(s2, "Held3", 3000);

    expect(s3).toEqual({ all: 1000, persons: { Held3: 3000, Held2: 2000 } });
    expect(cutoffForPerson(s3, "Held1")).toBe(1000);
    expect(cutoffForPerson(s3, "Held2")).toBe(2000);
    expect(cutoffForPerson(s3, "Held3")).toBe(3000);

    // Neuer globaler Reset T4 > T3 übernimmt alle kleineren Einzel-Resets sauber
    const s4 = applyResetToState(s3, "all", 4000);
    expect(s4).toEqual({ all: 4000, persons: {} });
  });

  it("serialisiert und parst sowohl neues strukturiertes als auch Legacy-Header-Format verlustfrei", () => {
    const state = { all: 1000, persons: { Held3: 2500, Held2: 2000 } };
    const header = formatResetHeader(state);
    const parsed = parseResetHeader(header);
    expect(parsed?.structured).toBe(true);
    expect(parsed && equalResetStates(parsed.state, state)).toBe(true);

    // Legacy-Format (pre-0.29.0)
    const legacyLine = JSON.stringify({ _califit: "epoch", epoch: 5000, scope: "Held3" });
    const parsedLegacy = parseResetHeader(legacyLine);
    expect(parsedLegacy?.structured).toBe(false);
    expect(parsedLegacy?.state).toEqual(resetStateFromLegacy(5000, "Held3"));

    // JSON Roundtrip für IndexedDB Meta
    expect(parseResetStateJson(serializeResetState(state))).toEqual(state);
  });

  it("erkennt fortgeschrittene Personen präzise und dekodiert ULID-Zeitstempel exakt", () => {
    const local = { all: 1000, persons: { Held2: 2000 } };
    const remotePerson = { all: 1000, persons: { Held3: 1500, Held2: 2000 } };
    expect(advancedPersons(local, remotePerson)).toEqual(["Held3"]);

    const remoteAll = { all: 2500, persons: {} };
    expect(advancedPersons(local, remoteAll)).toBe("all");

    const ts = 1_796_550_123_456;
    const ulid = newUlid(ts);
    expect(decodeUlidTime(ulid)).toBe(ts);
    expect(safeEventNowMs(ts - 60_000, { all: 0, persons: { Held3: ts } }, "Held3")).toBe(ts + 1);
    expect(safeEventNowMs(ts, EMPTY_RESET_STATE, "Held3", ts + 5)).toBe(ts + 6);
    // Ungültige ULIDs (> 7 am Anfang oder falsche Länge) liefern NaN statt riesiger Zahlen
    expect(Number.isNaN(decodeUlidTime("8ZZZZZZZZZZZZZZZZZZZZZZZZZ"))).toBe(true);
    expect(Number.isNaN(decodeUlidTime("kurz"))).toBe(true);
  });

  it("beweist per Property-Testing (fast-check) die Semilattice-Gesetze inkl. Restore-Generationen und Void-Windows", () => {
    const arbPersons = fc.dictionary(
      fc.constantFrom("Held1", "Held2", "Held3", "Held4", "m_kind1234"),
      fc.integer({ min: 0, max: 100_000 }),
    );
    const arbWin = fc
      .tuple(fc.integer({ min: 1, max: 90_000 }), fc.integer({ min: 1, max: 10_000 }))
      .map(([fromMs, span]) => ({ fromMs, toMs: fromMs + span }));
    const arbState: fc.Arbitrary<ResetState> = fc
      .record({
        all: fc.integer({ min: 0, max: 100_000 }),
        persons: arbPersons,
        gen: fc.integer({ min: 0, max: 4 }),
        restoreAt: fc.integer({ min: 0, max: 120_000 }),
        voidWindows: fc.array(arbWin, { maxLength: 3 }),
      })
      .map((raw) => normalizeResetState(raw));

    fc.assert(
      fc.property(arbState, arbState, arbState, (a, b, c) => {
        expect(mergeResetStates(a, b)).toEqual(mergeResetStates(b, a));
        expect(mergeResetStates(mergeResetStates(a, b), c)).toEqual(mergeResetStates(a, mergeResetStates(b, c)));
        expect(mergeResetStates(a, a)).toEqual(a);
      }),
      { numRuns: 150 },
    );
  });

  it("blockiert Prototyp-Schlüssel, sperrt Fehlerfenster bei applyRestoreToState und klassifiziert Future-Events sicher", () => {
    const poisoned = JSON.parse('{"all":10,"persons":{"__proto__":99999,"constructor":88888,"Held3":500}}') as unknown;
    const clean = normalizeResetState(poisoned);
    expect(cutoffForPerson(clean, "__proto__")).toBe(10);
    expect(cutoffForPerson(clean, "constructor")).toBe(10);
    expect(cutoffForPerson(clean, "toString")).toBe(10);
    expect(cutoffForPerson(clean, "Held3")).toBe(500);

    // Backup-Restore übertrumpft versehentlichen späteren Reset und sperrt [backupMaxMs + 1, restoreAt)
    const afterAccidentalReset = applyResetToState(EMPTY_RESET_STATE, "all", 50_000);
    const restored = applyRestoreToState(afterAccidentalReset, EMPTY_RESET_STATE, 20_000, 60_000);
    expect(restored.gen).toBe(1);
    expect(mergeResetStates(afterAccidentalReset, restored)).toEqual(restored);

    const goodLine = JSON.stringify({
      id: newUlid(15_000),
      type: "ExerciseLogged",
      personId: "Held3",
      deviceId: "d1",
      createdAt: "1970-01-01T00:00:15Z",
      localDate: "1970-01-01",
      schemaVersion: 1,
      payload: { exercise: "PUSHUP", amount: 10 },
    });
    const voidedMidLine = JSON.stringify({
      id: newUlid(35_000),
      type: "ExerciseLogged",
      personId: "Held3",
      deviceId: "d1",
      createdAt: "1970-01-01T00:00:35Z",
      localDate: "1970-01-01",
      schemaVersion: 1,
      payload: { exercise: "PUSHUP", amount: 10 },
    });
    expect(keepLineForResets(goodLine, restored)).toBe(true);
    expect(keepLineForResets(voidedMidLine, restored)).toBe(false);

    // Korruptes bekanntes V1-Event bleibt invalid (NICHT future!)
    const corruptV1 = JSON.stringify({
      id: newUlid(70_000),
      type: "MissionCompleted",
      personId: "Held3",
      deviceId: "d1",
      createdAt: "1970-01-01T00:01:10Z",
      localDate: "1970-01-01",
      schemaVersion: 1,
      payload: { broken: true },
    });
    expect(classifyDriveLine(corruptV1).kind).toBe("invalid");

    // Echtes Future-Event (schemaVersion: 2) wird als future erkannt
    const validV2 = JSON.stringify({
      id: newUlid(70_000),
      type: "GuildJoined",
      personId: "Held3",
      deviceId: "d1",
      createdAt: "1970-01-01T00:01:10Z",
      localDate: "1970-01-01",
      schemaVersion: 2,
      payload: { guildId: "g1" },
    });
    expect(classifyDriveLine(validV2).kind).toBe("future");

    // Vorwärtskompatibles V1-Event mit neuer Boss-/Companion-ID wird als future geschützt (kein Wipe bei Mixed-Version Sync)
    const forwardBossV1 = JSON.stringify({
      id: newUlid(70_500),
      type: "BossAttacked",
      personId: "Held3",
      deviceId: "d1",
      createdAt: "1970-01-01T00:01:10Z",
      localDate: "1970-01-01",
      schemaVersion: 1,
      payload: { bossId: "eisdrache", weekKey: "2027-W05", damage: 5000, durationS: 20, goldDelta: 15 },
    });
    expect(classifyDriveLine(forwardBossV1).kind).toBe("future");

    // [P1-02] Zeitlich neuerer Backup-Restore mit kleinerer gen löst advancedPersons = "all" aus
    const localOlderGenHigh = { all: 0, persons: {}, gen: 2, restoreAt: 1600 };
    const remoteNewerGenLow = { all: 0, persons: {}, gen: 1, restoreAt: 2000 };
    expect(advancedPersons(localOlderGenHigh, remoteNewerGenLow)).toBe("all");
    expect(advancedPersons(remoteNewerGenLow, localOlderGenHigh)).toEqual([]);

    // [P2-06b] applyRestoreToState bewahrt cleanBackupsAt als Maximum
    const withCleanCurrent = { ...EMPTY_RESET_STATE, cleanBackupsAt: 50_000 };
    const withCleanBackup = { ...EMPTY_RESET_STATE, cleanBackupsAt: 80_000 };
    expect(applyRestoreToState(withCleanCurrent, withCleanBackup, 20_000, 90_000).cleanBackupsAt).toBe(80_000);
    expect(applyRestoreToState(withCleanBackup, withCleanCurrent, 20_000, 90_000).cleanBackupsAt).toBe(80_000);
  });
});
