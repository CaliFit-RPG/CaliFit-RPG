import { describe, expect, it } from "vitest";
import { canonicalEventJson, parseEventJson, projectPerson, type GameEvent } from "../src/engine";
import { goldOf, keysOf, planUnlock, stageOf } from "../src/game/project-game";
import { DEFAULT_LOADOUT, loadoutOf, placeSkill, skillSpend } from "../src/game/skills";
import { SKILL_SLOTS } from "../src/ui/mission-screen-model";
import { missionEvent, skillLoadoutEvent, skillUnlockEvent } from "../src/ui/journal";
import { jsonResponse, type FamilySyncApi } from "../src/sync/api";
import { emptyApi, FakeRelay, sha256Hex } from "../src/sync/fake";
import type { JsonObject } from "../src/sync/json";
import { MemoryDailyLimit, MemoryEpoch, MemoryEventStore, MemoryHealthMemo, MemoryNotice, MemoryRetryHold } from "../src/sync/memory";
import { FamilySyncSession, pullHolds } from "../src/sync/session";
import { STATUS_APP_UPDATE } from "../src/sync/status";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const NOW = Date.parse("2026-11-21T08:00:00Z");
const OLD = new Set(["ExerciseLogged", "EntryVoided", "EntryCorrected", "PointAllocated", "LookChosen", "MissionCompleted", "IdleCollected", "IdleAreaChosen", "ItemEquipped"]);

function win(gold: number): GameEvent {
  return missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW, stage: 1, won: true, durationS: 10, goldDelta: gold, keyUsed: false });
}

describe("Fähigkeiten freischalten", () => {
  it("zieht Gold nur beim ersten Kauf ab und lässt alte Stände stehen", () => {
    const purse = win(500);
    expect(planUnlock([purse], "Held1", "spurt")).toEqual({ skillId: "spurt", goldSpent: 350 });
    expect(planUnlock([purse], "Held1", "notfunke")).toBeNull();
    expect(planUnlock([purse], "Held1", "charge")).toBeNull();
    expect(planUnlock([purse], "Held1", "fehlt")).toBeNull();
    const bought = skillUnlockEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 1, skillId: "spurt", goldSpent: 150 });
    expect(goldOf([purse, bought], "Held1")).toBe(350);
    const again = skillUnlockEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 2, skillId: "spurt", goldSpent: 150 });
    expect(goldOf([purse, bought, again], "Held1")).toBe(350);
    expect(skillSpend([purse, bought, again], "Held1")).toBe(150);
    expect(planUnlock([purse, bought], "Held1", "spurt")).toBeNull();
    const negative = { ...bought, payload: { type: "SkillUnlocked" as const, skillId: "wirbel", goldSpent: -5 } };
    expect(skillSpend([negative], "Held1")).toBe(0);
    const mystery = { ...bought, payload: { type: "SkillUnlocked" as const, skillId: "nebel", goldSpent: 10 } };
    expect(skillSpend([purse, mystery], "Held1")).toBe(0);
    const starter = skillUnlockEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 6, skillId: "charge", goldSpent: 0 });
    expect(skillSpend([starter], "Held1")).toBe(0);
    const over = skillUnlockEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 3, skillId: "notfunke", goldSpent: 1500 });
    expect(goldOf([purse, over], "Held1")).toBe(0);
    expect(keysOf([purse], "Held1")).toBe(keysOf([purse, bought], "Held1"));
    expect(stageOf([purse], "Held1")).toBe(stageOf([purse, bought], "Held1"));
    expect(loadoutOf([purse], "Held1")).toEqual(DEFAULT_LOADOUT);
    expect(SKILL_SLOTS.map((slot) => slot?.id ?? null)).toEqual(["charge", "breath", null, null]);
    const parsed = parseEventJson(canonicalEventJson(bought));
    expect(parsed?.payload).toEqual(bought.payload);
    expect(parseEventJson(canonicalEventJson({ ...bought, payload: { type: "SkillUnlocked", skillId: "spurt", goldSpent: -1 } }))).toBeNull();
  });

  it("nimmt nur ein gültiges Loadout und ignoriert Unbesessenes", () => {
    const purse = win(900);
    const bought = skillUnlockEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 1, skillId: "spurt", goldSpent: 400 });
    const early = skillLoadoutEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 2, slots: ["standfest", "breath", null, null] });
    expect(loadoutOf([purse, early], "Held1")).toEqual(DEFAULT_LOADOUT);
    const placed = skillLoadoutEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 3, slots: ["charge", "breath", "spurt", null] });
    expect(loadoutOf([purse, bought, early, placed], "Held1")).toEqual(["charge", "breath", "spurt", null]);
    expect(parseEventJson(canonicalEventJson(placed))?.payload).toEqual(placed.payload);
    const broken = JSON.parse(canonicalEventJson(placed)) as { payload: { slots: unknown } };
    broken.payload.slots = ["charge", "breath", "spurt"];
    expect(parseEventJson(JSON.stringify(broken))).toBeNull();
    broken.payload.slots = ["charge", "breath", "Spurt", null];
    expect(parseEventJson(JSON.stringify(broken))).toBeNull();
    expect(projectPerson("Held1", [bought, bought, placed, placed], "2026-11-21")).toBeTruthy();
    const duplicate = skillLoadoutEvent({ personId: "Held1", deviceId: DEVICE, nowMs: NOW + 4, slots: ["spurt", "spurt", null, null] });
    expect(parseEventJson(canonicalEventJson(duplicate))).toBeNull();
    const hand = { ...placed, id: "01ARZ3NDEKTSV4RRFFQ69G5FAV", payload: { type: "SkillLoadoutChosen" as const, slots: ["spurt", "spurt", null, null] } };
    expect(loadoutOf([purse, bought, placed, hand], "Held1")).toEqual(["charge", "breath", "spurt", null]);
    const short = { ...placed, payload: { type: "SkillLoadoutChosen" as const, slots: ["charge"] } };
    expect(loadoutOf([purse, short], "Held1")).toEqual(DEFAULT_LOADOUT);
    expect(placeSkill(DEFAULT_LOADOUT, "spurt", 2)).toEqual(["charge", "breath", "spurt", null]);
    expect(placeSkill(["charge", "breath", "spurt", null], "spurt", 3)).toEqual(["charge", "breath", null, "spurt"]);
    expect(placeSkill(["charge", "spurt", null, null], "breath", 1)).toEqual(["charge", "breath", null, null]);
    expect(placeSkill(["charge", "breath", "spurt", null], "spurt", 2)).toEqual(["charge", "breath", null, null]);
    const held2 = skillUnlockEvent({ personId: "Held2", deviceId: DEVICE, nowMs: NOW + 5, skillId: "wirbel", goldSpent: 500 });
    expect(goldOf([purse, held2], "Held1")).toBe(900);
  });

  it("hält einen 0.7.7-Client an und verwirft nichts", async () => {
    expect(pullHolds(1, "SkillUnlocked", OLD)).toBe(true);
    expect(pullHolds(1, "SkillLoadoutChosen", OLD)).toBe(true);
    expect(pullHolds(1, "ExerciseLogged", OLD)).toBe(false);
    const kept: JsonObject = {
      id: "01JKMNPQRSTVWXYZJKMNPQRSTV",
      type: "ExerciseLogged",
      personId: "Held1",
      deviceId: DEVICE,
      createdAt: "2026-11-21T08:00:00Z",
      localDate: "2026-11-21",
      schemaVersion: 1,
      payload: { exercise: "PUSHUP", amount: 10 },
    };
    const remote: JsonObject = {
      seq: 2,
      id: "01NPQRSTVWXYZNPQRSTVWXYZAB",
      type: "SkillUnlocked",
      personId: "Held1",
      deviceId: DEVICE,
      createdAt: "2026-11-21T09:00:00Z",
      localDate: "2026-11-21",
      schemaVersion: 1,
      payload: { skillId: "spurt", goldSpent: 400 },
    };
    const store = new MemoryEventStore();
    await store.appendRemote(1, kept);
    const tick = await new FamilySyncSession(pulling([remote]), store, new MemoryDailyLimit(), "0.7.7", new MemoryHealthMemo(), new MemoryRetryHold(), new MemoryEpoch(), new MemoryNotice(), OLD).sync(0, 0, true);
    expect(tick).toEqual({ kind: "hold", label: STATUS_APP_UPDATE });
    expect(await store.cursor()).toBe(0);
    expect((await store.snapshot()).map((event) => event.id)).toEqual(["01JKMNPQRSTVWXYZJKMNPQRSTV"]);
    const relay = new FakeRelay("admin-fixture", sha256Hex("family-fixture"));
    relay.handle("POST", "/v1/join", "family-fixture", JSON.stringify({ deviceId: DEVICE, personId: "Held1" }));
    const { seq: _ignored, ...body } = remote;
    void _ignored;
    const held = relay.handle("POST", "/v1/events", "family-fixture", JSON.stringify({ events: [body] }), { "CaliFit-App": "0.7.7" });
    expect(held.status).toBe(426);
    const ok = relay.handle("POST", "/v1/events", "family-fixture", JSON.stringify({ events: [body] }), { "CaliFit-App": "0.8.0" });
    expect(ok.status).toBe(200);
  });
});

function pulling(events: JsonObject[]): FamilySyncApi {
  const api = emptyApi();
  api.getEventsSince = () => Promise.resolve(jsonResponse(200, { events }));
  api.postEvents = () => Promise.resolve(jsonResponse(200, { confirmed: [] }));
  return api;
}
