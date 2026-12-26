import { describe, expect, it } from "vitest";
import {
  canonicalEventJson,
  classifyEventJson,
  isAdminMember,
  livingEntries,
  memberName,
  newUlid,
  parseEventJson,
  projectPerson,
  rosterOf,
  sportTotals,
  type GameEvent,
} from "../src/engine";
import { eventsForPerson, memoFrozen } from "../src/engine/memo";

describe("0.30.0 Engine-Randfälle (Memo, LivingEntries, Roster, JSON & Projektion)", () => {
  it("memoFrozen & eventsForPerson partitionieren eingefrorene Snapshots inkl. leerer Personen-Buckets", () => {
    const id1 = newUlid(1_700_000_000_000);
    const id2 = newUlid(1_700_000_001_000);
    const ev1: GameEvent = {
      id: id1,
      personId: "Held1",
      deviceId: newUlid(1_700_000_000_000),
      createdAt: "2026-12-06T10:00:00Z",
      localDate: "2026-12-06",
      schemaVersion: 1,
      payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 15 },
    };
    const ev2: GameEvent = { ...ev1, id: id2, payload: { type: "ExerciseLogged", exercise: "SQUAT", amount: 20 } };
    const frozen = Object.freeze([ev1, ev2]);

    expect(eventsForPerson(frozen, "Held1")).toHaveLength(2);
    expect(eventsForPerson(frozen, "Unbekannt")).toEqual([]);
    expect(eventsForPerson([ev1], "Held2")).toEqual([]);

    const cache = new WeakMap<readonly GameEvent[], Map<string, number>>();
    let runs = 0;
    const calc = () => {
      runs += 1;
      return 42;
    };
    expect(memoFrozen(cache, frozen, "k1", calc)).toBe(42);
    expect(memoFrozen(cache, frozen, "k1", calc)).toBe(42);
    expect(memoFrozen(cache, frozen, "k2", calc)).toBe(42);
    expect(runs).toBe(2);
  });

  it("livingEntries behandelt asOf, doppelte IDs, ungültige Daten, Mehrfach-Streichungen und Korrektur-Reihenfolge exakt", () => {
    const dId = newUlid(1_700_000_000_000);
    const e1Id = newUlid(1_796_550_000_000);
    const e2Id = newUlid(1_796_550_001_000);
    const cLow = newUlid(1_796_550_002_000);
    const cHigh = newUlid(1_796_550_003_000);

    const baseLog: GameEvent = {
      id: e1Id,
      personId: "Held1",
      deviceId: dId,
      createdAt: "2026-12-06T10:00:00Z",
      localDate: "2026-12-06",
      schemaVersion: 1,
      payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 10 },
    };
    const secondLog: GameEvent = {
      ...baseLog,
      id: e2Id,
      payload: { type: "ExerciseLogged", exercise: "SQUAT", amount: 12 },
    };
    const futureDayLog: GameEvent = {
      ...baseLog,
      id: newUlid(1_796_640_000_000),
      createdAt: "2026-12-07T10:00:00Z",
      localDate: "2026-12-07",
      payload: { type: "ExerciseLogged", exercise: "SITUP", amount: 15 },
    };
    const badCreatedAt: GameEvent = {
      ...baseLog,
      id: newUlid(1_796_550_010_000),
      createdAt: "kein-datum",
    };
    const badLocalDate: GameEvent = {
      ...baseLog,
      id: newUlid(1_796_550_011_000),
      localDate: "2026-99-99",
    };
    const badAmount: GameEvent = {
      ...baseLog,
      id: newUlid(1_796_550_012_000),
      payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 99_999 },
    };
    const badVoidTarget: GameEvent = {
      ...baseLog,
      id: newUlid(1_796_550_013_000),
      payload: { type: "EntryVoided", targetId: "not-a-ulid" },
    };
    const badCorrTarget: GameEvent = {
      ...baseLog,
      id: newUlid(1_796_550_014_000),
      payload: { type: "EntryCorrected", targetId: "not-a-ulid", amount: 20 },
    };
    // Erste Streichung zu spät (> 7 Tage), zweite gültig -> e2Id wird gestrichen
    const lateVoid: GameEvent = {
      ...baseLog,
      id: newUlid(1_796_550_020_000),
      createdAt: "2026-12-25T10:00:00Z",
      localDate: "2026-12-25",
      payload: { type: "EntryVoided", targetId: e2Id },
    };
    // Damit lateVoid die Envelope-Prüfung passiert, localDate=2026-12-25 + createdAt=2026-12-25 -> > 7 Tage nach 2026-12-06!
    const validVoid: GameEvent = {
      ...baseLog,
      id: newUlid(1_796_550_021_000),
      createdAt: "2026-12-06T12:00:00Z",
      payload: { type: "EntryVoided", targetId: e2Id },
    };
    // Mehrere Korrekturen auf e1Id: ungültige Menge, höhere ULID zuerst, niedrigere ULID danach, zu späte Korrektur
    const corrBadAmt: GameEvent = {
      ...baseLog,
      id: newUlid(1_796_550_030_000),
      payload: { type: "EntryCorrected", targetId: e1Id, amount: 0 },
    };
    const corrLate: GameEvent = {
      ...baseLog,
      id: newUlid(1_796_550_031_000),
      createdAt: "2026-12-25T10:00:00Z",
      localDate: "2026-12-25",
      payload: { type: "EntryCorrected", targetId: e1Id, amount: 50 },
    };
    const corrHighFirst: GameEvent = {
      ...baseLog,
      id: cHigh,
      payload: { type: "EntryCorrected", targetId: e1Id, amount: 25 },
    };
    const corrLowSecond: GameEvent = {
      ...baseLog,
      id: cLow,
      payload: { type: "EntryCorrected", targetId: e1Id, amount: 18 },
    };

    const frozen = Object.freeze([
      baseLog,
      baseLog, // Duplikat
      secondLog,
      futureDayLog,
      badCreatedAt,
      badLocalDate,
      badAmount,
      badVoidTarget,
      badCorrTarget,
      lateVoid,
      validVoid,
      corrBadAmt,
      corrLate,
      corrHighFirst,
      corrLowSecond,
    ]);

    const asOfSix = livingEntries(frozen, "Held1", "2026-12-06");
    expect(asOfSix).toEqual([{ id: e1Id, exercise: "PUSHUP", amount: 25, localDate: "2026-12-06" }]);

    const allDays = livingEntries(frozen, "Held1");
    expect(allDays).toHaveLength(2);
  });

  it("rosterOf deckt Admin-Übernahme, MAX_MEMBERS-Grenze, Legacy-Fallback und isAdminMember ab", () => {
    const dId = newUlid(1_700_000_000_000);
    const events: GameEvent[] = [
      // Erstes Mitglied startet als member -> wird vorläufig admin, bis expliziter admin kommt
      {
        id: newUlid(1000),
        personId: "Kind1",
        deviceId: dId,
        createdAt: "2026-12-06T10:00:00Z",
        localDate: "2026-12-06",
        schemaVersion: 1,
        payload: { type: "MemberAdded", memberId: "Kind1", name: "Kind Eins", role: "member" },
      },
      {
        id: newUlid(1001),
        personId: "Chefin",
        deviceId: dId,
        createdAt: "2026-12-06T10:00:00Z", // gleicher Timestamp -> Sortierung über ID
        localDate: "2026-12-06",
        schemaVersion: 1,
        payload: { type: "MemberAdded", memberId: "Chefin", name: "Chefin", role: "admin" },
      },
      // Admin darf nicht archiviert werden
      {
        id: newUlid(1002),
        personId: "Chefin",
        deviceId: dId,
        createdAt: "2026-12-06T10:01:00Z",
        localDate: "2026-12-06",
        schemaVersion: 1,
        payload: { type: "MemberUpdated", memberId: "Chefin", name: "Chefin", archived: true },
      },
      // Kind1 archivieren
      {
        id: newUlid(1003),
        personId: "Chefin",
        deviceId: dId,
        createdAt: "2026-12-06T10:02:00Z",
        localDate: "2026-12-06",
        schemaVersion: 1,
        payload: { type: "MemberUpdated", memberId: "Kind1", name: "Kind Eins", archived: true },
      },
      // Legacy-Eintrag für Held3 ohne explizites MemberAdded
      {
        id: newUlid(1004),
        personId: "Held3",
        deviceId: dId,
        createdAt: "2026-12-06T10:03:00Z",
        localDate: "2026-12-06",
        schemaVersion: 1,
        payload: { type: "ExerciseLogged", exercise: "PUSHUP", amount: 10 },
      },
    ];

    // Bis über MAX_MEMBERS (12) auffüllen und versuchen, Kind1 zu entarchivieren
    for (let i = 2; i <= 14; i += 1) {
      events.push({
        id: newUlid(2000 + i),
        personId: "Chefin",
        deviceId: dId,
        createdAt: `2026-12-06T10:${String(10 + i).padStart(2, "0")}:00Z`,
        localDate: "2026-12-06",
        schemaVersion: 1,
        payload: { type: "MemberAdded", memberId: `M${i}`, name: `Mitglied ${i}`, role: "member" },
      });
    }
    events.push({
      id: newUlid(3000),
      personId: "Chefin",
      deviceId: dId,
      createdAt: "2026-12-06T10:40:00Z",
      localDate: "2026-12-06",
      schemaVersion: 1,
      payload: { type: "MemberUpdated", memberId: "Kind1", name: "Kind Eins", archived: false },
    });

    const roster = rosterOf([
      ...events,
      // Ungültige memberId und unbekanntes MemberUpdated werden sauber übersprungen
      {
        id: newUlid(3001),
        personId: "Chefin",
        deviceId: dId,
        createdAt: "2026-12-06T10:41:00Z",
        localDate: "2026-12-06",
        schemaVersion: 1,
        payload: { type: "MemberAdded", memberId: "ungueltig mit leerzeichen!", name: "X", role: "member" },
      },
      {
        id: newUlid(3002),
        personId: "Chefin",
        deviceId: dId,
        createdAt: "2026-12-06T10:42:00Z",
        localDate: "2026-12-06",
        schemaVersion: 1,
        payload: { type: "MemberUpdated", memberId: "NichtVorhanden", name: "X", archived: false },
      },
    ]);
    expect(roster.find((m) => m.id === "Chefin")?.archived).toBe(false);
    expect(roster.find((m) => m.id === "Kind1")?.archived).toBe(true);
    expect(roster.some((m) => m.id === "Held3")).toBe(false);
    expect(isAdminMember(events, "Chefin")).toBe(true);
    expect(isAdminMember(events, "Fremd")).toBe(false);
    expect(isAdminMember(events, "Held1")).toBe(false);
    expect(memberName(events, "Unbekannt")).toBe("Unbekannt");
  });

  it("projectPerson prüft Duplikat-Idempotenz und Konflikte über alle Payload-Varianten", () => {
    const dId = newUlid(1_700_000_000_000);
    const itemId = newUlid(1_700_000_100_000);
    const mk = (seq: number, payload: GameEvent["payload"], localDate = "2026-12-06"): GameEvent => ({
      id: newUlid(1_796_550_000_000 + seq),
      personId: "Held1",
      deviceId: dId,
      createdAt: "2026-12-06T10:00:00Z",
      localDate,
      schemaVersion: 1,
      payload,
    });

    const allVariants: GameEvent[] = [
      mk(1, { type: "ExerciseLogged", exercise: "PUSHUP", amount: 10 }),
      mk(2, { type: "PointAllocated", attribute: "STR" }),
      mk(3, { type: "PointsReset", goldSpent: 250 }),
      mk(4, { type: "LookChosen", sex: "m", hair: 1, hairColor: 2, eyeColor: 1, top: 2, pants: 3, shoes: 1 }),
      mk(5, {
        type: "MissionCompleted",
        missionId: "w1",
        stage: 1,
        stars: 1,
        won: true,
        keyUsed: true,
        durationS: 20,
        rulesVersion: 2,
        goldDelta: 20,
        loot: [{ itemId, slot: "ruestung", ilvl: 1, quality: 2, bonus: { life: 5 } }],
      }),
      mk(6, {
        type: "MissionCompleted",
        missionId: "w2",
        stage: 2,
        stars: 1,
        won: false,
        durationS: 30,
        rulesVersion: 2,
        goldDelta: 5,
        loot: [],
      }),
      mk(7, {
        type: "IdleCollected",
        fromTs: "2026-12-06T08:00:00Z",
        toTs: "2026-12-06T10:00:00Z",
        rulesVersion: 2,
        goldDelta: 15,
        materials: { erz: 1 },
        loot: [],
      }),
      mk(8, { type: "IdleAreaChosen", areaId: 1 }),
      mk(9, { type: "ItemEquipped", itemId, slot: "ruestung" }),
      mk(10, { type: "ItemUnequipped", slot: "ruestung" }),
      mk(11, { type: "ItemUpgraded", itemId, kind: "level", ilvl: 2, quality: 2, goldSpent: 15, bonus: { life: 6 } }),
      mk(12, { type: "ItemSold", itemId, tier: 1, stage: 1 }),
      mk(13, { type: "ChestBought", stage: 1, goldSpent: 20, loot: [] }),
      mk(14, { type: "SkillUnlocked", skillId: "hieb", goldSpent: 30 }),
      mk(15, { type: "SkillUpgraded", skillId: "hieb", toLevel: 2, goldSpent: 280 }),
      mk(16, { type: "SkillLoadoutChosen", slots: ["hieb", null, null, null] }),
      mk(17, { type: "MemberAdded", memberId: "Held1", name: "Held1", role: "admin" }),
      mk(18, { type: "MemberUpdated", memberId: "Held1", name: "Held1!", archived: false }),
      mk(19, { type: "GoalClaimed", goalId: "daily_active", periodKey: "2026-12-06", goldDelta: 20, keyDelta: 0 }),
      // Ungültiges localDate auf Nicht-Sport-Event wird per safeEpochDay gefiltert
      mk(20, { type: "IdleAreaChosen", areaId: 2 }, "kein-datum"),
    ];

    // Identische Duplikate sind idempotent
    const view = projectPerson("Held1", [...allVariants, ...allVariants], "2026-12-06");
    expect(view.lifetimeTenths).toBeGreaterThan(0);

    // Widersprüchliches Duplikat derselben ULID wirft deterministisch
    const baseConflictEv = mk(11, { type: "ItemUpgraded", itemId, kind: "level", ilvl: 2, quality: 2, goldSpent: 15, bonus: { life: 6 } });
    const conflict: GameEvent = { ...baseConflictEv, payload: { type: "ChestBought", stage: 2, goldSpent: 40, loot: [] } };
    expect(() => projectPerson("Held1", [baseConflictEv, conflict], "2026-12-06")).toThrow("widerspricht dem Bestand");
  });

  it("json.ts, projectPerson und sportTotals decken PointsReset-Goldkosten und ungültige Eingaben ab", () => {
    const id = newUlid(1_796_550_000_000);
    const dId = newUlid(1_700_000_000_000);
    const resetEv: GameEvent = {
      id,
      personId: "Held1",
      deviceId: dId,
      createdAt: "2026-12-06T10:00:00Z",
      localDate: "2026-12-06",
      schemaVersion: 1,
      payload: { type: "PointsReset", goldSpent: 250 },
    };
    const json = canonicalEventJson(resetEv);
    expect(parseEventJson(json)).toEqual(resetEv);

    const badReset = JSON.stringify({
      id,
      personId: "Held1",
      deviceId: dId,
      createdAt: "2026-12-06T10:00:00Z",
      localDate: "2026-12-06",
      schemaVersion: 1,
      type: "PointsReset",
      payload: { goldSpent: -5 },
    });
    expect(classifyEventJson(badReset).kind).toBe("reject");

    expect(() => sportTotals("", [], "2026-12-06")).toThrow("personId");
    const state = projectPerson("Held1", Object.freeze([resetEv]), "2026-12-06");
    expect(state.level).toBe(1);

    const upEv: GameEvent = {
      id: newUlid(1_796_550_010_000),
      personId: "Held1",
      deviceId: dId,
      createdAt: "2026-12-06T10:01:00Z",
      localDate: "2026-12-06",
      schemaVersion: 1,
      payload: { type: "SkillUpgraded", skillId: "charge", toLevel: 2, goldSpent: 280 },
    };
    expect(parseEventJson(canonicalEventJson(upEv))).toEqual(upEv);
    const badUp = JSON.stringify({
      id: newUlid(1_796_550_020_000),
      personId: "Held1",
      deviceId: dId,
      createdAt: "2026-12-06T10:02:00Z",
      localDate: "2026-12-06",
      schemaVersion: 1,
      type: "SkillUpgraded",
      payload: { skillId: "charge", toLevel: 11, goldSpent: 280 },
    });
    expect(classifyEventJson(badUp).kind).toBe("reject");
  });
});
