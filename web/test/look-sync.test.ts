import { describe, expect, it } from "vitest";
import { jsonResponse, type FamilySyncApi } from "../src/sync/api";
import { emptyApi, FakeRelay, sha256Hex } from "../src/sync/fake";
import type { JsonObject } from "../src/sync/json";
import { MemoryDailyLimit, MemoryEpoch, MemoryEventStore, MemoryHealthMemo, MemoryNotice, MemoryRetryHold } from "../src/sync/memory";
import { FamilySyncSession, pullHolds } from "../src/sync/session";
import { STATUS_APP_UPDATE } from "../src/sync/status";

const FAMILY = "family-fixture";
const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const LEGACY = new Set(["ExerciseLogged", "EntryVoided", "EntryCorrected", "PointAllocated"]);

function exercise(): JsonObject {
  return {
    id: "01JKMNPQRSTVWXYZJKMNPQRSTV",
    type: "ExerciseLogged",
    personId: "Held1",
    deviceId: DEVICE,
    createdAt: "2026-11-26T08:00:00Z",
    localDate: "2026-11-26",
    schemaVersion: 1,
    payload: { exercise: "PUSHUP", amount: 10 },
  };
}

function lookRemote(): JsonObject {
  return {
    seq: 2,
    id: "01NPQRSTVWXYZNPQRSTVWXYZAB",
    type: "LookChosen",
    personId: "Held1",
    deviceId: DEVICE,
    createdAt: "2026-11-26T09:00:00Z",
    localDate: "2026-11-26",
    schemaVersion: 1,
    payload: { eyeColor: 0, hair: 1, hairColor: 2, pants: 3, sex: "m", shoes: 4, top: 5 },
  };
}

function pulling(events: JsonObject[]): FamilySyncApi {
  const api = emptyApi();
  api.getEventsSince = () => Promise.resolve(jsonResponse(200, { events }));
  api.postEvents = () => Promise.resolve(jsonResponse(200, { confirmed: [] }));
  return api;
}

describe("LookChosen im Sync", () => {
  it("alter Client hält bei LookChosen und verwirft vorhandene Einträge nicht", async () => {
    expect(pullHolds(1, "LookChosen", LEGACY)).toBe(true);
    expect(pullHolds(1, "ExerciseLogged", LEGACY)).toBe(false);
    const store = new MemoryEventStore();
    await store.appendRemote(1, exercise());
    const session = new FamilySyncSession(
      pulling([lookRemote()]),
      store,
      new MemoryDailyLimit(),
      "0.6.0",
      new MemoryHealthMemo(),
      new MemoryRetryHold(),
      new MemoryEpoch(),
      new MemoryNotice(),
      LEGACY,
    );
    const tick = await session.sync(0, 0, true);
    expect(tick).toEqual({ kind: "hold", label: STATUS_APP_UPDATE });
    expect(await store.cursor()).toBe(0);
    expect((await store.snapshot()).map((event) => event.id)).toEqual(["01JKMNPQRSTVWXYZJKMNPQRSTV"]);
  });

  it("neuer Client speichert LookChosen und behält den Eintrag", async () => {
    const store = new MemoryEventStore();
    await store.appendRemote(1, exercise());
    const session = new FamilySyncSession(pulling([lookRemote()]), store);
    const tick = await session.sync(0, 0, true);
    expect(tick.kind).toBe("done");
    expect(await store.cursor()).toBe(2);
    expect((await store.snapshot()).map((event) => event.id).sort()).toEqual([
      "01JKMNPQRSTVWXYZJKMNPQRSTV",
      "01NPQRSTVWXYZNPQRSTVWXYZAB",
    ]);
  });

  it("Relay nimmt nur gültige LookChosen an", () => {
    const relay = new FakeRelay("admin-fixture", sha256Hex(FAMILY));
    const body = {
      events: [
        {
          id: "01NPQRSTVWXYZNPQRSTVWXYZAB",
          type: "LookChosen",
          personId: "Held2",
          deviceId: DEVICE,
          createdAt: "2026-11-26T09:00:00Z",
          localDate: "2026-11-26",
          schemaVersion: 1,
          payload: { eyeColor: 1, hair: 0, hairColor: 3, pants: 5, sex: "w", shoes: 6, top: 7 },
        },
      ],
    };
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: DEVICE, personId: "Held2" }));
    const ok = relay.handle("POST", "/v1/events", FAMILY, JSON.stringify(body), { "CaliFit-App": "0.8.0" });
    expect(ok.status).toBe(200);
    const bad = relay.handle(
      "POST",
      "/v1/events",
      FAMILY,
      JSON.stringify({
        events: [{ ...body.events[0], id: "01NPQRSTVWXYZNPQRSTVWXYZAC", payload: { ...body.events[0].payload, hair: 5 } }],
      }),
      { "CaliFit-App": "0.8.0" },
    );
    expect(bad.status).toBe(400);
  });
});
