import { describe, expect, it } from "vitest";
import { apiResponse, jsonResponse, type ApiResponse, type FamilySyncApi } from "../src/sync/api";
import { emptyApi, FakeRelay, sha256Hex } from "../src/sync/fake";
import { parseJson, type JsonObject } from "../src/sync/json";
import { MemoryDailyLimit, MemoryEventStore, MemoryHealthMemo, MemoryRetryHold } from "../src/sync/memory";
import { MAX_EVENTS } from "../src/sync/protocol";
import { FamilySyncSession } from "../src/sync/session";
import { STATUS_APP_UPDATE, STATUS_APP_UPDATE_LONG, STATUS_FEHLER, STATUS_NEW_CODE, statusOffline } from "../src/sync/status";
import { delayUntilNextUtcMidnight, UTC_DAY_MS } from "../src/sync/timing";

const HELD1 = "01ADMNADMNADMNADMNADMNADMN";
const HELD1_2 = "01ADMNADMNADMNADMNADMNPAPB";
const HELD2 = "01MEMBMEMBMEMBMEMBMEMBMEMB";
const HELD3 = "01JKMNPQRSTVWXYZJKMNPQRSTV";
const HELD4 = "01NPQRSTVWXYZNPQRSTVWXYZAB";
const FAMILY = "family-fixture";

describe("Client-Sync", () => {
  it("Fehler, HTML und leeres JSON rücken den Cursor nicht vor", async () => {
    const relay = new FakeRelay("admin-fixture", sha256Hex(FAMILY));
    const api = new FaultApi(relay.asApi(FAMILY));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    const store = new MemoryEventStore();
    await store.upsertPending(exercise(1, HELD1, "Held1", 3));
    const session = new FamilySyncSession(api, store);
    for (const raw of ["<html>", "", "{", '{"code":"server_error"}']) {
      api.getRaw = raw;
      api.getStatus = raw.startsWith("{") ? 500 : 200;
      const before = (await store.snapshot()).map((event) => event.id);
      const tick = await session.sync(1_000, 0, true);
      expect(tick.kind).toBe("retry");
      if (tick.kind === "retry") {
        expect(tick.label).toBe(STATUS_FEHLER);
      }
      expect(await store.cursor()).toBe(0);
      expect((await store.snapshot()).map((event) => event.id)).toEqual(before);
    }
  });

  it("unbekanntes Schema hält an, eigene Ereignisse sind schon oben", async () => {
    const relay = new FakeRelay("admin-fixture", sha256Hex(FAMILY));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    relay.arrange(null, [[1, exercise(9, HELD1, "Held1", 1, 2)]]);
    const store = new MemoryEventStore();
    await store.upsertPending(exercise(2, HELD1, "Held1", 4));
    const tick = await new FamilySyncSession(relay.asApi(FAMILY), store).sync(0, 0, true);
    expect(tick).toEqual({ kind: "hold", label: STATUS_APP_UPDATE });
    expect(STATUS_APP_UPDATE_LONG).toBe("Bitte die App aktualisieren");
    expect(await store.cursor()).toBe(0);
    const snap = await store.snapshot();
    expect(snap.map((event) => event.id)).toEqual([ulid(2)]);
    expect(snap[0]?.state).toBe("confirmed");
  });

  it("zwei Geräte derselben Person und vier Geräte teilen ein Protokoll ohne Doppelte", async () => {
    const relay = new FakeRelay("admin-fixture", sha256Hex(FAMILY));
    const devices: [string, string][] = [
      ["Held1", HELD1],
      ["Held1", HELD1_2],
      ["Held2", HELD2],
      ["Held3", HELD3],
    ];
    for (const [person, device] of devices) {
      relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: device, personId: person }));
    }
    const first = new MemoryEventStore();
    const second = new MemoryEventStore();
    const third = new MemoryEventStore();
    const fourth = new MemoryEventStore();
    const stores = [first, second, third, fourth];
    await first.upsertPending(exercise(1, HELD1, "Held1", 8));
    await second.upsertPending(exercise(2, HELD1_2, "Held1", 5));
    const offline = await new FamilySyncSession(relay.asApi(FAMILY), first).sync(0, 1, false);
    expect(offline).toMatchObject({ kind: "retry", label: statusOffline(1) });
    expect(await first.outbound()).toHaveLength(1);
    for (let round = 0; round < 2; round += 1) {
      for (const store of stores) {
        await new FamilySyncSession(relay.asApi(FAMILY), store).sync(0, 0, true);
      }
    }
    const ids = await Promise.all(stores.map(async (store) => new Set((await store.snapshot()).map((event) => event.id))));
    expect(ids[0]).toEqual(new Set([ulid(1), ulid(2)]));
    for (const set of ids) {
      expect(set).toEqual(ids[0]);
    }
  });

  it("30 Tage mal 4 Personen laden unter 5 Sekunden", async () => {
    const relay = new FakeRelay("admin-fixture", sha256Hex(FAMILY));
    const people: [string, string][] = [
      ["Held1", HELD1],
      ["Held2", HELD2],
      ["Held3", HELD3],
      ["Held4", HELD4],
    ];
    for (const [person, device] of people) {
      relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: device, personId: person }));
    }
    const started = Date.now();
    let counter = 1;
    for (const [person, device] of people) {
      const batch: JsonObject[] = [];
      for (let day = 0; day < 30; day += 1) {
        for (const name of ["PUSHUP", "SQUAT", "SITUP", "PLANK"]) {
          batch.push(exercise(counter, device, person, counter, 1, name, day));
          counter += 1;
        }
      }
      const posted = await relay.asApi(FAMILY).postEvents(batch);
      expect(posted.status).toBe(200);
    }
    const store = new MemoryEventStore();
    const tick = await new FamilySyncSession(relay.asApi(FAMILY), store).sync(0, 0, true);
    expect(tick.kind).toBe("done");
    expect(await store.snapshot()).toHaveLength(480);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("401 behält den lokalen Bestand und verlangt einen neuen Code", async () => {
    const relay = new FakeRelay("admin-fixture", sha256Hex(FAMILY));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    const store = new MemoryEventStore();
    await store.upsertPending(exercise(3, HELD1, "Held1", 2));
    relay.handle(
      "POST",
      "/v1/admin/rotate",
      "admin-fixture",
      JSON.stringify({ newToken: "rotated-family-fixture-token-32b", keepDeviceId: HELD1 }),
    );
    const tick = await new FamilySyncSession(relay.asApi(FAMILY), store).sync(0, 0, true);
    expect(tick).toEqual({ kind: "hold", label: STATUS_NEW_CODE });
    expect(await store.snapshot()).toHaveLength(1);
  });

  it("ein Stapel nimmt höchstens 500 Ereignisse", async () => {
    const api = new RecordingApi();
    const store = new MemoryEventStore();
    for (let index = 0; index < MAX_EVENTS + 1; index += 1) {
      await store.upsertPending(exercise(index + 1, HELD1, "Held1", 1));
    }
    const result = await new FamilySyncSession(api, store).flush();
    expect(api.sizes).toEqual([MAX_EVENTS, 1]);
    expect(result.status).toBe(200);
    expect(result.confirmedIds).toHaveLength(MAX_EVENTS + 1);
    expect(await store.outbound()).toHaveLength(0);
  });

  it("0.3.1 gegen Minimum 0.4.0 behält den Eintrag und sendet ihn als 0.4.0", async () => {
    const relay = new FakeRelay("admin-fixture", sha256Hex(FAMILY));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    const rejected = relay.handle(
      "POST",
      "/v1/events",
      FAMILY,
      JSON.stringify({ events: [exercise(40, HELD1, "Held1", 10)] }),
      { "CaliFit-App": "0.3.1" },
    );
    expect(rejected.status).toBe(426);
    expect(rejected.json).toEqual({ code: "update_required" });
    expect(await serverEventCount(relay)).toBe(0);

    const store = new MemoryEventStore();
    await store.upsertPending(exercise(40, HELD1, "Held1", 10));
    const stale = new MemoryHealthMemo();
    await stale.remember(0, "0.3.1");
    const held = await new FamilySyncSession(
      relay.asApi(FAMILY, "0.3.1"),
      store,
      new MemoryDailyLimit(),
      "0.3.1",
      stale,
    ).sync(0, 0, true);
    expect(held).toEqual({ kind: "hold", label: STATUS_APP_UPDATE });
    expect(await store.outbound()).toHaveLength(1);
    expect(await serverEventCount(relay)).toBe(0);

    const sent = await new FamilySyncSession(relay.asApi(FAMILY, "0.8.0"), store, new MemoryDailyLimit(), "0.8.0").sync(0, 0, true);
    expect(sent.kind).toBe("done");
    expect(await store.outbound()).toHaveLength(0);
    expect(await serverEventCount(relay)).toBe(1);

    const fresh = new MemoryEventStore();
    await fresh.upsertPending(exercise(41, HELD1, "Held1", 5));
    const gated = await new FamilySyncSession(relay.asApi(FAMILY, "0.3.1"), fresh, new MemoryDailyLimit(), "0.3.1").sync(0, 0, true);
    expect(gated).toEqual({ kind: "hold", label: STATUS_APP_UPDATE });
    expect(await fresh.outbound()).toHaveLength(1);
    expect(await serverEventCount(relay)).toBe(1);
  });

  it("426 hält den Sync an und verlangt eine neue Version", async () => {
    const api = new UpdateRequiredApi();
    const store = new MemoryEventStore();
    await store.upsertPending(exercise(9, HELD1, "Held1", 1));
    const tick = await new FamilySyncSession(api, store, new MemoryDailyLimit(), "0.4.0").sync(0, 0, true);
    expect(tick).toEqual({ kind: "hold", label: STATUS_APP_UPDATE });
    expect(api.posts).toBe(1);
    expect(api.gets).toBe(0);
    expect(await store.outbound()).toHaveLength(1);
  });

  it("zu alte Version lädt weder hoch noch herunter", async () => {
    const api = new QuietApi("0.3.0");
    const store = new MemoryEventStore();
    await store.upsertPending(exercise(8, HELD1, "Held1", 1));
    const tick = await new FamilySyncSession(api, store, new MemoryDailyLimit(), "0.2.1").sync(0, 0, true);
    expect(tick).toEqual({ kind: "hold", label: STATUS_APP_UPDATE });
    expect(api.healths).toBe(1);
    expect(api.posts).toBe(0);
    expect(api.gets).toBe(0);
    expect(await store.outbound()).toHaveLength(1);
  });

  it("Health kommt höchstens einmal je UTC-Tag", async () => {
    const api = new QuietApi("0.2.0");
    const session = new FamilySyncSession(api, new MemoryEventStore(), new MemoryDailyLimit(), "0.2.1", new MemoryHealthMemo());
    expect((await session.sync(0, 0, true)).kind).toBe("done");
    expect((await session.sync(60_000, 0, true)).kind).toBe("done");
    expect(api.healths).toBe(1);
    expect((await session.sync(UTC_DAY_MS, 0, true)).kind).toBe("done");
    expect(api.healths).toBe(2);
  });

  it("Tageslimit überspringt den nächsten Aufruf bis 0 Uhr UTC", async () => {
    const limits = new MemoryDailyLimit();
    const api = new DailyLimitApi();
    const store = new MemoryEventStore();
    await store.upsertPending(exercise(4, HELD1, "Held1", 1));
    const session = new FamilySyncSession(api, store, limits);
    const now = 1_000;
    const first = await session.sync(now, 0, true);
    expect(first).toMatchObject({ kind: "retry", delayMs: delayUntilNextUtcMidnight(now) });
    expect(await limits.blockedUntilMs()).toBe(now + delayUntilNextUtcMidnight(now));
    const second = await session.sync(now + 60_000, 1, true);
    expect(second.kind).toBe("retry");
    expect(api.posts).toBe(1);
  });

  it("serverRetryAfterBeatsTheDailyLimitRule", async () => {
    const limits = new MemoryDailyLimit();
    const tick = await new FamilySyncSession(new HintedPullApi(3_300), new MemoryEventStore(), limits).sync(1_000, 0, true);
    expect(tick).toEqual({ kind: "retry", delayMs: 3_300, label: STATUS_FEHLER });
    expect(await limits.blockedUntilMs()).toBe(0);
  });

  it("Retry-After bleibt gespeichert und blockiert bis zum Ablauf", async () => {
    const hold = new MemoryRetryHold();
    const limits = new MemoryDailyLimit();
    const api = new HintedPullApi(3_300);
    const session = () => new FamilySyncSession(api, new MemoryEventStore(), limits, "99.0.0", new MemoryHealthMemo(), hold);
    const first = await session().sync(1_000, 0, true);
    expect(first).toEqual({ kind: "retry", delayMs: 3_300, label: STATUS_FEHLER });
    expect(await limits.blockedUntilMs()).toBe(0);
    expect(await hold.heldUntilMs()).toBe(4_300);
    const during = await session().sync(2_000, 1, true);
    expect(during).toEqual({ kind: "retry", delayMs: 2_300, label: STATUS_FEHLER });
    expect(api.gets).toBe(1);
    const after = await session().sync(4_300, 2, true);
    expect(after).toEqual({ kind: "retry", delayMs: 3_300, label: STATUS_FEHLER });
    expect(api.gets).toBe(2);
  });
});

class FaultApi implements FamilySyncApi {
  getRaw = "";
  getStatus = 200;
  constructor(private readonly inner: FamilySyncApi) {}
  join = (deviceId: string, personId: string) => this.inner.join(deviceId, personId);
  postEvents = (events: JsonObject[]) => this.inner.postEvents(events);
  getEventsSince(): Promise<ApiResponse> {
    return Promise.resolve(apiResponse(this.getStatus, this.getRaw, parseJson(this.getRaw)));
  }
  putProfile = (personId: string, baseRev: number, data: JsonObject) => this.inner.putProfile(personId, baseRev, data);
  putFamily = (data: JsonObject) => this.inner.putFamily(data);
  revokeDevice = (deviceId: string) => this.inner.revokeDevice(deviceId);
  bindKey = (deviceId: string, deviceKey: string) => this.inner.bindKey(deviceId, deviceKey);
  rotate = (newToken: string, keepDeviceId: string) => this.inner.rotate(newToken, keepDeviceId);
  reset = (body: Parameters<FamilySyncApi["reset"]>[0]) => this.inner.reset(body);
  health = () => this.inner.health();
}

class RecordingApi implements FamilySyncApi {
  sizes: number[] = [];
  private readonly base = emptyApi();
  join = (deviceId: string, personId: string) => this.base.join(deviceId, personId);
  postEvents(events: JsonObject[]): Promise<ApiResponse> {
    this.sizes.push(events.length);
    const confirmed = events.map((event) => (typeof event.id === "string" ? event.id : ""));
    return Promise.resolve(jsonResponse(200, { confirmed }));
  }
  getEventsSince = (since: number, limit: number) => this.base.getEventsSince(since, limit);
  putProfile = (personId: string, baseRev: number, data: JsonObject) => this.base.putProfile(personId, baseRev, data);
  putFamily = (data: JsonObject) => this.base.putFamily(data);
  revokeDevice = (deviceId: string) => this.base.revokeDevice(deviceId);
  bindKey = (deviceId: string, deviceKey: string) => this.base.bindKey(deviceId, deviceKey);
  rotate = (newToken: string, keepDeviceId: string) => this.base.rotate(newToken, keepDeviceId);
  reset = (body: Parameters<FamilySyncApi["reset"]>[0]) => this.base.reset(body);
  health = () => this.base.health();
}

class HintedPullApi implements FamilySyncApi {
  gets = 0;
  constructor(private readonly retryAfterMs: number) {}
  private readonly base = emptyApi();
  join = (deviceId: string, personId: string) => this.base.join(deviceId, personId);
  postEvents = (events: JsonObject[]) => this.base.postEvents(events);
  getEventsSince(): Promise<ApiResponse> {
    this.gets += 1;
    return Promise.resolve(jsonResponse(429, { retryAfterMs: this.retryAfterMs }));
  }
  putProfile = (personId: string, baseRev: number, data: JsonObject) => this.base.putProfile(personId, baseRev, data);
  putFamily = (data: JsonObject) => this.base.putFamily(data);
  revokeDevice = (deviceId: string) => this.base.revokeDevice(deviceId);
  bindKey = (deviceId: string, deviceKey: string) => this.base.bindKey(deviceId, deviceKey);
  rotate = (newToken: string, keepDeviceId: string) => this.base.rotate(newToken, keepDeviceId);
  reset = (body: Parameters<FamilySyncApi["reset"]>[0]) => this.base.reset(body);
  health = () => this.base.health();
}

class UpdateRequiredApi implements FamilySyncApi {
  posts = 0;
  gets = 0;
  private readonly base = emptyApi();
  health = () => Promise.resolve(jsonResponse(200, { schemaVersion: 1, minAppVersion: "0.4.0" }));
  postEvents(): Promise<ApiResponse> {
    this.posts += 1;
    return Promise.resolve(jsonResponse(426, { code: "update_required" }));
  }
  getEventsSince(): Promise<ApiResponse> {
    this.gets += 1;
    return Promise.resolve(jsonResponse(200, { events: [] }));
  }
  join = (deviceId: string, personId: string) => this.base.join(deviceId, personId);
  putProfile = (personId: string, baseRev: number, data: JsonObject) => this.base.putProfile(personId, baseRev, data);
  putFamily = (data: JsonObject) => this.base.putFamily(data);
  revokeDevice = (deviceId: string) => this.base.revokeDevice(deviceId);
  bindKey = (deviceId: string, deviceKey: string) => this.base.bindKey(deviceId, deviceKey);
  rotate = (newToken: string, keepDeviceId: string) => this.base.rotate(newToken, keepDeviceId);
  reset = (body: Parameters<FamilySyncApi["reset"]>[0]) => this.base.reset(body);
}

class QuietApi implements FamilySyncApi {
  healths = 0;
  posts = 0;
  gets = 0;
  constructor(private readonly minimum: string) {}
  private readonly base = emptyApi();
  health(): Promise<ApiResponse> {
    this.healths += 1;
    return Promise.resolve(jsonResponse(200, { schemaVersion: 1, minAppVersion: this.minimum }));
  }
  postEvents(events: JsonObject[]): Promise<ApiResponse> {
    this.posts += 1;
    return Promise.resolve(jsonResponse(200, { confirmed: events.map((event) => event.id) }));
  }
  getEventsSince(): Promise<ApiResponse> {
    this.gets += 1;
    return Promise.resolve(jsonResponse(200, { events: [] }));
  }
  join = (deviceId: string, personId: string) => this.base.join(deviceId, personId);
  putProfile = (personId: string, baseRev: number, data: JsonObject) => this.base.putProfile(personId, baseRev, data);
  putFamily = (data: JsonObject) => this.base.putFamily(data);
  revokeDevice = (deviceId: string) => this.base.revokeDevice(deviceId);
  bindKey = (deviceId: string, deviceKey: string) => this.base.bindKey(deviceId, deviceKey);
  rotate = (newToken: string, keepDeviceId: string) => this.base.rotate(newToken, keepDeviceId);
  reset = (body: Parameters<FamilySyncApi["reset"]>[0]) => this.base.reset(body);
}

class DailyLimitApi implements FamilySyncApi {
  posts = 0;
  private readonly base = emptyApi();
  postEvents(): Promise<ApiResponse> {
    this.posts += 1;
    return Promise.resolve(jsonResponse(429, { code: "daily_limit" }));
  }
  join = (deviceId: string, personId: string) => this.base.join(deviceId, personId);
  getEventsSince = (since: number, limit: number) => this.base.getEventsSince(since, limit);
  putProfile = (personId: string, baseRev: number, data: JsonObject) => this.base.putProfile(personId, baseRev, data);
  putFamily = (data: JsonObject) => this.base.putFamily(data);
  revokeDevice = (deviceId: string) => this.base.revokeDevice(deviceId);
  bindKey = (deviceId: string, deviceKey: string) => this.base.bindKey(deviceId, deviceKey);
  rotate = (newToken: string, keepDeviceId: string) => this.base.rotate(newToken, keepDeviceId);
  reset = (body: Parameters<FamilySyncApi["reset"]>[0]) => this.base.reset(body);
  health = () => this.base.health();
}

function serverEventCount(relay: FakeRelay): Promise<number> {
  return relay.asApi(FAMILY).getEventsSince(0, 1000).then((page) => {
    const events = page.json !== null && typeof page.json === "object" && "events" in page.json ? page.json.events : [];
    return Array.isArray(events) ? events.length : 0;
  });
}

function ulid(counter: number): string {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const chars = Array.from({ length: 26 }, () => "0");
  chars[1] = "1";
  let rest = counter;
  for (let index = 25; index >= 2; index -= 1) {
    chars[index] = alphabet[rest % 32] ?? "0";
    rest = Math.floor(rest / 32);
  }
  return chars.join("");
}

function exercise(counter: number, deviceId: string, personId: string, amount: number, schema = 1, exerciseName = "PUSHUP", day = 0): JsonObject {
  const date = new Date(Date.UTC(2026, 10, 1 + day));
  return {
    id: ulid(counter),
    type: "ExerciseLogged",
    personId,
    deviceId,
    createdAt: "2026-11-26T08:00:00Z",
    localDate: date.toISOString().slice(0, 10),
    schemaVersion: schema,
    payload: { exercise: exerciseName, amount },
  };
}
