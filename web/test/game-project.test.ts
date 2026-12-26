import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { canonicalEventJson, parseEventJson, project, type GameEvent } from "../src/engine";
import { wall } from "../src/game/fight";
import { heroStats } from "../src/game/hero";
import { goldOf, keysOf, projectGame, stageOf } from "../src/game/project-game";
import { createMutex } from "../src/store/lock";
import { openFamilyStore } from "../src/store";
import { exerciseEvent, idleEvent, missionEvent, voidEvent } from "../src/ui/journal";
import { jsonResponse } from "../src/sync/api";
import { emptyApi, FakeRelay, sha256Hex } from "../src/sync/fake";
import type { JsonObject } from "../src/sync/json";
import { MemoryDailyLimit, MemoryEpoch, MemoryEventStore, MemoryHealthMemo, MemoryNotice, MemoryRetryHold } from "../src/sync/memory";
import { FamilySyncSession, pullHolds } from "../src/sync/session";
import { STATUS_APP_UPDATE } from "../src/sync/status";

const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const LEGACY = new Set(["ExerciseLogged", "EntryVoided", "EntryCorrected", "PointAllocated", "LookChosen"]);

function exercise(day: string, amount = 10, offsetMs = 0): GameEvent {
  return exerciseEvent({
    personId: "Held1",
    deviceId: DEVICE,
    exercise: "PUSHUP",
    amount,
    localDate: day,
    nowMs: Date.parse(`${day}T08:00:00Z`) + offsetMs,
  });
}

function keyDay(day: string, amount = 10): GameEvent[] {
  return [exercise(day, amount, 0), exercise(day, amount, 1000), exercise(day, amount, 2000)];
}

function mission(day: string, stage: number, won: boolean, gold: number, keyUsed: boolean): GameEvent {
  return missionEvent({
    personId: "Held1",
    deviceId: DEVICE,
    nowMs: Date.parse(`${day}T18:00:00Z`),
    stage,
    won,
    durationS: 40,
    goldDelta: gold,
    keyUsed,
  });
}

function idle(id: string, from: string, to: string, gold: number): GameEvent {
  const event = parseEventJson(
    JSON.stringify({
      id,
      type: "IdleCollected",
      personId: "Held1",
      deviceId: DEVICE,
      createdAt: to,
      localDate: to.slice(0, 10),
      schemaVersion: 1,
      payload: { fromTs: from, toTs: to, rulesVersion: 1, goldDelta: gold, materials: {} },
    }),
  );
  if (event === null) {
    throw new Error("idle");
  }
  return event;
}

describe("Spielprojektion", () => {
  it("summiert Gold und beschneidet überlappende Idle-Spannen", () => {
    const events = [
      mission("2026-11-20", 2, true, 40, false),
      idle("01ARZ3NDEKTSV4RRFFQ69G5FC1", "2026-11-20T00:00:00Z", "2026-11-20T10:00:00Z", 100),
      idle("01ARZ3NDEKTSV4RRFFQ69G5FC2", "2026-11-20T05:00:00Z", "2026-11-20T15:00:00Z", 100),
      idle("01ARZ3NDEKTSV4RRFFQ69G5FC3", "2026-11-21T00:00:00Z", "2026-11-21T01:00:00Z", 10),
    ];
    const backwards = idle("01ARZ3NDEKTSV4RRFFQ69G5FC5", "2026-11-22T00:00:00Z", "2026-11-22T02:00:00Z", 9);
    const flipped = {
      ...backwards,
      payload: { ...backwards.payload, fromTs: "2026-11-22T05:00:00Z", toTs: "2026-11-22T01:00:00Z" },
    };
    expect(goldOf([...events, flipped], "Held1")).toBe(40 + 100 + 50 + 10);
    const twin = idle("01ARZ3NDEKTSV4RRFFQ69G5FC4", "2026-11-20T00:00:00Z", "2026-11-20T10:00:00Z", 100);
    expect(goldOf([events[1], twin], "Held1")).toBe(100);
    expect(goldOf(events, "Held2")).toBe(0);
    expect(keysOf(events, "Held2")).toBe(0);
  });

  it("gibt Schlüssel chronologisch aus (3 Sätze/Übung), sammelt unbegrenzt und rechnet eine Rücknahme neu", () => {
    const days = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08"];
    const trained = days.flatMap((day) => keyDay(day));
    expect(keysOf(trained, "Held1")).toBe(8);
    const spent = mission("2026-11-09", 1, true, 10, true);
    expect(keysOf([...trained, spent], "Held1")).toBe(7);
    const early = mission("2026-10-01", 1, true, 10, true);
    expect(keysOf([early, ...keyDay("2026-11-01")], "Held1")).toBe(1);
    const logged = keyDay("2026-11-12");
    const undone = voidEvent({ personId: "Held1", deviceId: DEVICE, targetId: logged[2].id, nowMs: Date.parse("2026-11-12T12:00:00Z") });
    expect(keysOf([...logged, undone, spent], "Held1")).toBe(0);
    expect(keysOf(logged, "Held1")).toBe(1);
  });

  it("gibt einem neuen Helden ohne Sieg Etappe 1", () => {
    const fresh = heroStats({
      level: 1,
      attributes: { STR: { total: 5 }, DEX: { total: 5 }, DEF: { total: 5 }, END: { total: 5 } },
    });
    expect(fresh.level).toBe(1);
    expect(fresh.str).toBe(5);
    expect(stageOf([], "Held1")).toBe(1);
    expect(projectGame([], "Held1").stage).toBe(1);
  });

  it("gibt einem trainierten Helden ohne Sieg Etappe 1", () => {
    const trained = heroStats({
      level: 5,
      attributes: { STR: { total: 13 }, DEX: { total: 11 }, DEF: { total: 10 }, END: { total: 11 } },
    });
    expect(wall(trained)).toBe(10);
    expect(stageOf([], "Held1")).toBe(1);
    expect(projectGame([], "Held1").stage).toBe(1);
  });

  it("setzt nach einem Sieg auf 6 die Etappe 7 und deckelt bei 500", () => {
    const lost = mission("2026-11-20", 9, false, 4, false);
    expect(stageOf([lost], "Held1")).toBe(1);
    const six = mission("2026-11-21", 6, true, 20, false);
    expect(stageOf([six], "Held1")).toBe(7);
    const won = mission("2026-11-21", 34, true, 20, true);
    expect(stageOf([lost, won], "Held1")).toBe(35);
    const cap = mission("2026-11-22", 500, true, 20, false);
    expect(stageOf([cap], "Held1")).toBe(500);
  });

  it("schreibt IdleCollected und zählt es im Gold", () => {
    const event = idleEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: Date.parse("2026-11-21T10:00:00Z"),
      fromMs: Date.parse("2026-11-21T00:00:00Z"),
      goldDelta: 12,
    });
    expect(event.payload).toEqual({
      type: "IdleCollected",
      fromTs: "2026-11-21T00:00:00Z",
      toTs: "2026-11-21T10:00:00Z",
      rulesVersion: 2,
      goldDelta: 12,
      materials: {},
      loot: [],
    });
    expect(parseEventJson(canonicalEventJson(event))?.payload).toEqual(event.payload);
    expect(goldOf([event], "Held1")).toBe(12);
  });

  it("lässt XP, Stufe, Punkte, Schilde und Serie unverändert", () => {
    const sport = [...keyDay("2026-11-20", 20), ...keyDay("2026-11-21", 20)];
    const extra = [
      mission("2026-11-19", 4, true, 30, true),
      idle("01ARZ3NDEKTSV4RRFFQ69G5FC4", "2026-11-19T00:00:00Z", "2026-11-19T02:00:00Z", 8),
    ];
    const today = "2026-11-21";
    const plain = project(sport, today).Held1;
    const withGame = project([...sport, ...extra], today).Held1;
    expect(withGame.view.lifetimeTenths).toBe(plain.view.lifetimeTenths);
    expect(withGame.view.level).toBe(plain.view.level);
    expect(withGame.view.attributes).toEqual(plain.view.attributes);
    expect(withGame.view.series).toEqual(plain.view.series);
    expect(withGame.board.weeksInRow).toBe(plain.board.weeksInRow);
    const lost = mission("2026-11-18", 2, false, 4, false);
    const loot = {
      ...extra[0],
      id: "01ARZ3NDEKTSV4RRFFQ69G5FB2",
      payload: {
        ...extra[0].payload,
        loot: [{ itemId: "01ARZ3NDEKTSV4RRFFQ69G5FB1", slot: "waffe" as const, ilvl: 3, quality: 1 as const }],
      },
    };
    const shorter = { ...loot, payload: { ...loot.payload, loot: [] } };
    expect(() => project([...sport, extra[0], extra[0], extra[1], extra[1], lost, lost, loot, loot], today)).not.toThrow();
    expect(() => project([...sport, loot, shorter], today)).toThrow(/widerspricht/);
    const twisted = { ...extra[0], payload: { ...extra[0].payload, goldDelta: 1 } };
    expect(() => project([...sport, extra[0], twisted], today)).toThrow(/widerspricht/);
    const view = projectGame([...sport, ...extra], "Held1");
    expect(view.gold).toBe(38);
    expect(view.keys).toBe(2);
    expect(view.stage).toBe(5);
  });
});

describe("Sync der neuen Ereignisse", () => {
  it("hält einen 0.6.5-Client an und lässt 0.8.0 durch", async () => {
    const remote: JsonObject = {
      seq: 2,
      id: "01ARZ3NDEKTSV4RRFFQ69G5FB7",
      type: "MissionCompleted",
      personId: "Held1",
      deviceId: DEVICE,
      createdAt: "2026-11-26T18:00:00Z",
      localDate: "2026-11-26",
      schemaVersion: 1,
      payload: {
        durationS: 30,
        goldDelta: 62,
        keyUsed: false,
        loot: [],
        missionId: "w1",
        rulesVersion: 1,
        stage: 1,
        stars: 1,
        won: true,
      },
    };
    expect(pullHolds(1, "MissionCompleted", LEGACY)).toBe(true);
    const kept: JsonObject = {
      id: "01JKMNPQRSTVWXYZJKMNPQRSTV",
      type: "ExerciseLogged",
      personId: "Held1",
      deviceId: DEVICE,
      createdAt: "2026-11-26T08:00:00Z",
      localDate: "2026-11-26",
      schemaVersion: 1,
      payload: { exercise: "PUSHUP", amount: 10 },
    };
    const store = new MemoryEventStore();
    await store.appendRemote(1, kept);
    const api = emptyApi();
    api.getEventsSince = () => Promise.resolve(jsonResponse(200, { events: [remote] }));
    api.postEvents = () => Promise.resolve(jsonResponse(200, { confirmed: [] }));
    const held = await new FamilySyncSession(
      api,
      store,
      new MemoryDailyLimit(),
      "0.6.5",
      new MemoryHealthMemo(),
      new MemoryRetryHold(),
      new MemoryEpoch(),
      new MemoryNotice(),
      LEGACY,
    ).sync(0, 0, true);
    expect(held).toEqual({ kind: "hold", label: STATUS_APP_UPDATE });
    expect(await store.cursor()).toBe(0);
    const fresh = new MemoryEventStore();
    await fresh.appendRemote(1, kept);
    const done = await new FamilySyncSession(api, fresh).sync(0, 0, true);
    expect(done.kind).toBe("done");
    expect(await fresh.cursor()).toBe(2);
  });

  it("nimmt Missionen im Relay an und weist Grenzen ab", () => {
    const relay = new FakeRelay("admin-fixture", sha256Hex("family-fixture"));
    relay.handle("POST", "/v1/join", "family-fixture", JSON.stringify({ deviceId: DEVICE, personId: "Held1" }));
    const body = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5FB8",
      type: "MissionCompleted",
      personId: "Held1",
      deviceId: DEVICE,
      createdAt: "2026-11-26T18:00:00Z",
      localDate: "2026-11-26",
      schemaVersion: 1,
      payload: {
        durationS: 30,
        goldDelta: 62,
        keyUsed: false,
        loot: [],
        missionId: "w1",
        rulesVersion: 1,
        stage: 1,
        stars: 1,
        won: true,
      },
    };
    const ok = relay.handle("POST", "/v1/events", "family-fixture", JSON.stringify({ events: [body] }), { "CaliFit-App": "0.8.0" });
    expect(ok.status).toBe(200);
    const legacy = relay.handle(
      "POST",
      "/v1/events",
      "family-fixture",
      JSON.stringify({ events: [{ ...body, id: "01ARZ3NDEKTSV4RRFFQ69G5FB0" }] }),
      { "CaliFit-App": "0.7.4" },
    );
    expect(legacy.status).toBe(426);
    const old = relay.handle(
      "POST",
      "/v1/events",
      "family-fixture",
      JSON.stringify({ events: [{ ...body, id: "01ARZ3NDEKTSV4RRFFQ69G5FB9" }] }),
      { "CaliFit-App": "0.6.5" },
    );
    expect(old.status).toBe(426);
    const bad = relay.handle(
      "POST",
      "/v1/events",
      "family-fixture",
      JSON.stringify({ events: [{ ...body, id: "01ARZ3NDEKTSV4RRFFQ69G5FBA", payload: { ...body.payload, won: false, keyUsed: true } }] }),
      { "CaliFit-App": "0.8.0" },
    );
    expect(bad.status).toBe(400);
    const idle = relay.handle(
      "POST",
      "/v1/events",
      "family-fixture",
      JSON.stringify({
        events: [
          {
            id: "01ARZ3NDEKTSV4RRFFQ69G5FBB",
            type: "IdleCollected",
            personId: "Held1",
            deviceId: DEVICE,
            createdAt: "2026-11-26T12:00:00Z",
            localDate: "2026-11-26",
            schemaVersion: 1,
            payload: { fromTs: "2026-11-26T10:00:00Z", toTs: "2026-11-26T12:00:00Z", rulesVersion: 1, goldDelta: 4, materials: {} },
          },
        ],
      }),
      { "CaliFit-App": "0.8.0" },
    );
    expect(idle.status).toBe(200);
    const broken = relay.handle(
      "POST",
      "/v1/events",
      "family-fixture",
      JSON.stringify({
        events: [
          {
            ...body,
            id: "01ARZ3NDEKTSV4RRFFQ69G5FBC",
            payload: { ...body.payload, won: "ja" },
          },
        ],
      }),
      { "CaliFit-App": "0.8.0" },
    );
    expect(broken.status).toBe(400);
  });

  it("schreibt die neuen Ereignisse in den Roh-Export", async () => {
    const event = mission("2026-11-26", 3, true, 70, true);
    const store = openFamilyStore({ name: `p2a-${Date.now()}`, lock: createMutex() });
    await store.append(event);
    expect(await store.exportJson()).toBe(`[${canonicalEventJson(event)}]`);
    expect(canonicalEventJson(event)).toContain("MissionCompleted");
    store.close();
  });
});
