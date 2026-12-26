import { describe, expect, it } from "vitest";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import { textField, type JsonObject } from "../src/sync/json";
import { MemoryEpoch, MemoryEventStore, MemoryHealthMemo, MemoryNotice } from "../src/sync/memory";
import { FamilySyncSession } from "../src/sync/session";
import { STATUS_APP_UPDATE, STATUS_NEW_CODE, STATUS_SIGN_IN } from "../src/sync/status";
import { UTC_DAY_MS } from "../src/sync/timing";

const FAMILY = "family-fixture";
const ADMIN = "admin-fixture";
const HELD1 = "01ADMNADMNADMNADMNADMNADMN";
const HELD2 = "01MEMBMEMBMEMBMEMBMEMBMEMB";
const HELD4 = "01JNATHANXJNATHANXJNATHANX";

function exercise(id: string, deviceId: string, personId: string, amount: number): JsonObject {
  return {
    id,
    type: "ExerciseLogged",
    personId,
    deviceId,
    createdAt: "2026-11-27T08:00:00Z",
    localDate: "2026-11-27",
    schemaVersion: 1,
    payload: { exercise: "PUSHUP", amount },
  };
}

describe("Epoche", () => {
  it("verwirft ungesendete Einträge bei einem Reset für alle und zeigt den Hinweis", async () => {
    const relay = new FakeRelay(ADMIN, sha256Hex(FAMILY));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    const store = new MemoryEventStore();
    const epochs = new MemoryEpoch();
    const notices = new MemoryNotice();
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FB1", HELD1, "Held1", 8));
    const session = new FamilySyncSession(relay.asApi(FAMILY), store, undefined, "0.8.0", undefined, undefined, epochs, notices);
    const first = await session.sync(0, 0, true);
    expect(first.kind).toBe("done");
    expect(await store.outbound()).toHaveLength(0);
    relay.handle("POST", "/v1/admin/reset", ADMIN, JSON.stringify({ scope: "all" }));
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FB2", HELD1, "Held1", 9));
    const second = await session.sync(1, 0, true);
    expect(second.kind).toBe("done");
    expect(notices.text).toBe("Der Admin hat die Daten zurückgesetzt");
    expect(await store.snapshot()).toHaveLength(0);
    expect(await store.cursor()).toBe(0);
    const page = relay.handle("GET", "/v1/events?since=0&limit=1000", FAMILY, null);
    const events = page.json && typeof page.json === "object" && "events" in page.json ? page.json.events : [];
    expect(events).toEqual([]);
  });

  it("leert bei einem Personen-Reset nur diese Person und holt den Rest neu", async () => {
    const relay = new FakeRelay(ADMIN, sha256Hex(FAMILY));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD2, personId: "Held2" }));
    const store = new MemoryEventStore();
    const epochs = new MemoryEpoch();
    const notices = new MemoryNotice();
    const session = new FamilySyncSession(relay.asApi(FAMILY), store, undefined, "0.8.0", undefined, undefined, epochs, notices);
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FB3", HELD1, "Held1", 4));
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FB4", HELD2, "Held2", 5));
    expect((await session.sync(0, 0, true)).kind).toBe("done");
    relay.handle("POST", "/v1/admin/reset", ADMIN, JSON.stringify({ scope: "person", personId: "Held2" }));
    expect((await session.sync(1, 0, true)).kind).toBe("done");
    expect(notices.text).toBe("Der Admin hat die Daten von Held2 zurückgesetzt");
    const left = (await store.snapshot()).map((event) => event.id);
    expect(left).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FB3"]);
  });

  it("leert bei mehreren verpassten Einzel-Resets (seen > local + 1) komplett und holt den sauberen Stand neu", async () => {
    const relay = new FakeRelay(ADMIN, sha256Hex(FAMILY));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD2, personId: "Held2" }));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD4, personId: "Held4" }));
    const store = new MemoryEventStore();
    const epochs = new MemoryEpoch();
    const notices = new MemoryNotice();
    const session = new FamilySyncSession(relay.asApi(FAMILY), store, undefined, "0.8.0", undefined, undefined, epochs, notices);
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FD1", HELD1, "Held1", 10));
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FD2", HELD2, "Held2", 20));
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FD3", HELD4, "Held4", 822));
    expect((await session.sync(0, 0, true)).kind).toBe("done");
    // Zwei getrennte Einzel-Resets, während dieses Gerät offline ist: erst Held4, dann Held2!
    relay.handle("POST", "/v1/admin/reset", ADMIN, JSON.stringify({ scope: "person", personId: "Held4" }));
    relay.handle("POST", "/v1/admin/reset", ADMIN, JSON.stringify({ scope: "person", personId: "Held2" }));
    expect((await session.sync(1, 0, true)).kind).toBe("done");
    const left = (await store.snapshot()).map((event) => event.id);
    expect(left).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FD1"]);
  });

  it("verwirft bei einem Sitzungs-Token den alten Stand und zeigt den Hinweis", async () => {
    const relay = new FakeRelay(ADMIN, sha256Hex(FAMILY));
    const sessionToken = "session-fixture-token";
    relay.grantSession(sessionToken);
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    const store = new MemoryEventStore();
    const epochs = new MemoryEpoch();
    const notices = new MemoryNotice();
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FB5", HELD1, "Held1", 3));
    const session = new FamilySyncSession(relay.asApi(sessionToken), store, undefined, "0.8.0", undefined, undefined, epochs, notices);
    expect((await session.sync(0, 0, true)).kind).toBe("done");
    relay.handle("POST", "/v1/admin/reset", ADMIN, JSON.stringify({ scope: "all" }));
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FB6", HELD1, "Held1", 4));
    const second = await session.sync(1, 0, true);
    expect(second).toEqual({ kind: "done", label: "synchron" });
    expect(notices.text).toBe("Der Admin hat die Daten zurückgesetzt");
    expect(await store.snapshot()).toHaveLength(0);
    expect(await store.outbound()).toHaveLength(0);
  });

  it("behält bei session_ended mit neuer Epoche den Stand und verwirft erst nach der Anmeldung", async () => {
    const relay = new FakeRelay(ADMIN, sha256Hex(FAMILY));
    const sessionToken = "session-fixture-token";
    relay.grantSession(sessionToken);
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    const store = new MemoryEventStore();
    const epochs = new MemoryEpoch();
    const notices = new MemoryNotice();
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FB7", HELD1, "Held1", 2));
    const session = new FamilySyncSession(relay.asApi(sessionToken), store, undefined, "0.8.0", undefined, undefined, epochs, notices);
    expect((await session.sync(0, 0, true)).kind).toBe("done");
    const epoch = await epochs.current();
    relay.handle("POST", "/v1/admin/reset", ADMIN, JSON.stringify({ scope: "all" }));
    relay.endSession(sessionToken);
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FB8", HELD1, "Held1", 9));
    const tick = await session.sync(1, 0, true);
    expect(tick).toEqual({ kind: "hold", label: STATUS_SIGN_IN });
    expect(tick.label).not.toBe(STATUS_NEW_CODE);
    expect(notices.text).toBeNull();
    expect((await store.snapshot()).map((event) => event.id)).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FB7", "01ARZ3NDEKTSV4RRFFQ69G5FB8"]);
    expect((await store.outbound()).map((event) => textField(event, "id"))).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FB8"]);
    expect(await epochs.current()).toBe(epoch);
    relay.grantSession(sessionToken);
    const again = await session.sync(2, 0, true);
    expect(again).toEqual({ kind: "done", label: "synchron" });
    expect(notices.text).toBe("Der Admin hat die Daten zurückgesetzt");
    expect(await store.snapshot()).toHaveLength(0);
    expect(await store.outbound()).toHaveLength(0);
    expect(serverIds(relay)).toEqual([]);
  });

  it("behält bei einem Personen-Reset und session_ended die andere Person", async () => {
    const relay = new FakeRelay(ADMIN, sha256Hex(FAMILY));
    const sessionToken = "session-held4-token";
    relay.grantSession(sessionToken);
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD4, personId: "Held4" }));
    const store = new MemoryEventStore();
    const epochs = new MemoryEpoch();
    const notices = new MemoryNotice();
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FBF", HELD4, "Held4", 2));
    const session = new FamilySyncSession(relay.asApi(sessionToken), store, undefined, "0.8.0", undefined, undefined, epochs, notices);
    expect((await session.sync(0, 0, true)).kind).toBe("done");
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FC0", HELD1, "Held1", 4));
    await store.confirm(["01ARZ3NDEKTSV4RRFFQ69G5FC0"]);
    const epoch = await epochs.current();
    relay.handle("POST", "/v1/admin/reset", ADMIN, JSON.stringify({ scope: "person", personId: "Held1" }));
    relay.endSession(sessionToken);
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FC1", HELD4, "Held4", 6));
    const tick = await session.sync(1, 0, true);
    expect(tick).toEqual({ kind: "hold", label: STATUS_SIGN_IN });
    expect(notices.text).toBeNull();
    expect((await store.snapshot()).map((event) => event.id).sort()).toEqual([
      "01ARZ3NDEKTSV4RRFFQ69G5FBF",
      "01ARZ3NDEKTSV4RRFFQ69G5FC0",
      "01ARZ3NDEKTSV4RRFFQ69G5FC1",
    ]);
    expect((await store.outbound()).map((event) => textField(event, "id"))).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FC1"]);
    expect(await epochs.current()).toBe(epoch);
    relay.grantSession(sessionToken);
    expect((await session.sync(2, 0, true)).kind).toBe("done");
    expect(notices.text).toBe("Der Admin hat die Daten von Held1 zurückgesetzt");
    expect((await store.snapshot()).map((event) => event.id).sort()).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FBF", "01ARZ3NDEKTSV4RRFFQ69G5FC1"]);
    expect(serverIds(relay).sort()).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FBF", "01ARZ3NDEKTSV4RRFFQ69G5FC1"]);
  });

  it("leert nach der Anmeldung nur die zurückgesetzte Person und sendet ihren offenen Eintrag nicht", async () => {
    const relay = new FakeRelay(ADMIN, sha256Hex(FAMILY));
    const sessionToken = "session-held4-token";
    relay.grantSession(sessionToken);
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD4, personId: "Held4" }));
    const store = new MemoryEventStore();
    const epochs = new MemoryEpoch();
    const notices = new MemoryNotice();
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FC2", HELD1, "Held1", 2));
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FC3", HELD4, "Held4", 3));
    const session = new FamilySyncSession(relay.asApi(sessionToken), store, undefined, "0.8.0", undefined, undefined, epochs, notices);
    expect((await session.sync(0, 0, true)).kind).toBe("done");
    const epoch = await epochs.current();
    relay.handle("POST", "/v1/admin/reset", ADMIN, JSON.stringify({ scope: "person", personId: "Held4" }));
    relay.endSession(sessionToken);
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FC4", HELD4, "Held4", 8));
    const tick = await session.sync(1, 0, true);
    expect(tick).toEqual({ kind: "hold", label: STATUS_SIGN_IN });
    expect(notices.text).toBeNull();
    expect((await store.snapshot()).map((event) => event.id).sort()).toEqual([
      "01ARZ3NDEKTSV4RRFFQ69G5FC2",
      "01ARZ3NDEKTSV4RRFFQ69G5FC3",
      "01ARZ3NDEKTSV4RRFFQ69G5FC4",
    ]);
    expect(await epochs.current()).toBe(epoch);
    relay.grantSession(sessionToken);
    expect((await session.sync(2, 0, true)).kind).toBe("done");
    expect(notices.text).toBe("Der Admin hat die Daten von Held4 zurückgesetzt");
    expect((await store.snapshot()).map((event) => event.id)).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FC2"]);
    expect(await store.outbound()).toHaveLength(0);
    expect(serverIds(relay)).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FC2"]);
  });

  it("behält bei session_ended ohne neue Epoche den Stand und ungesendete Einträge", async () => {
    const relay = new FakeRelay(ADMIN, sha256Hex(FAMILY));
    const sessionToken = "session-fixture-token";
    relay.grantSession(sessionToken);
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    const store = new MemoryEventStore();
    const epochs = new MemoryEpoch();
    const notices = new MemoryNotice();
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FB9", HELD1, "Held1", 2));
    const session = new FamilySyncSession(relay.asApi(sessionToken), store, undefined, "0.8.0", undefined, undefined, epochs, notices);
    expect((await session.sync(0, 0, true)).kind).toBe("done");
    relay.endSession(sessionToken);
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FBA", HELD1, "Held1", 6));
    const tick = await session.sync(1, 0, true);
    expect(tick).toEqual({ kind: "hold", label: STATUS_SIGN_IN });
    expect(tick.label).not.toBe(STATUS_NEW_CODE);
    expect(notices.text).toBeNull();
    const ids = (await store.snapshot()).map((event) => event.id);
    expect(ids).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FB9", "01ARZ3NDEKTSV4RRFFQ69G5FBA"]);
    const pending = (await store.outbound()).map((event) => textField(event, "id"));
    expect(pending).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FBA"]);
  });

  it("übernimmt eine fehlende Epoche bei 409 und verwirft nichts", async () => {
    const relay = new FakeRelay(ADMIN, sha256Hex(FAMILY));
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    relay.handle("POST", "/v1/admin/reset", ADMIN, JSON.stringify({ scope: "all" }));
    const store = new MemoryEventStore();
    const epochs = new MemoryEpoch();
    const notices = new MemoryNotice();
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FBB", HELD1, "Held1", 7));
    const session = new FamilySyncSession(relay.asApi(FAMILY), store, undefined, "0.8.0", undefined, undefined, epochs, notices);
    const tick = await session.sync(0, 0, true);
    expect(tick.kind).toBe("done");
    expect(notices.text).toBeNull();
    expect((await store.snapshot()).map((event) => event.id)).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FBB"]);
    expect(await store.outbound()).toHaveLength(0);
    expect(await epochs.current()).toBeGreaterThan(0);
  });

  it("lässt die Warteschlange bei 401 und 426 unverändert", async () => {
    const relay = new FakeRelay(ADMIN, sha256Hex(FAMILY));
    const sessionToken = "session-fixture-token";
    relay.grantSession(sessionToken);
    relay.handle("POST", "/v1/join", FAMILY, JSON.stringify({ deviceId: HELD1, personId: "Held1" }));
    const store = new MemoryEventStore();
    const epochs = new MemoryEpoch();
    const notices = new MemoryNotice();
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FBC", HELD1, "Held1", 1));
    const session = new FamilySyncSession(relay.asApi(sessionToken), store, undefined, "0.8.0", undefined, undefined, epochs, notices);
    expect((await session.sync(0, 0, true)).kind).toBe("done");
    relay.endSession(sessionToken);
    await store.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FBD", HELD1, "Held1", 2));
    const denied = await session.sync(1, 0, true);
    expect(denied).toEqual({ kind: "hold", label: STATUS_SIGN_IN });
    expect(notices.text).toBeNull();
    expect((await store.outbound()).map((event) => textField(event, "id"))).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FBD"]);

    const blockedStore = new MemoryEventStore();
    const blockedEpochs = new MemoryEpoch();
    const blockedNotices = new MemoryNotice();
    const health = new MemoryHealthMemo();
    await health.remember(Math.floor(Date.now() / UTC_DAY_MS), "0.0.0");
    await blockedStore.upsertPending(exercise("01ARZ3NDEKTSV4RRFFQ69G5FBE", HELD1, "Held1", 3));
    const blocked = new FamilySyncSession(
      relay.asApi(FAMILY, "0.3.0"),
      blockedStore,
      undefined,
      "0.3.0",
      health,
      undefined,
      blockedEpochs,
      blockedNotices,
    );
    const held = await blocked.sync(2, 0, true);
    expect(held).toEqual({ kind: "hold", label: STATUS_APP_UPDATE });
    expect(blockedNotices.text).toBeNull();
    expect((await blockedStore.outbound()).map((event) => textField(event, "id"))).toEqual(["01ARZ3NDEKTSV4RRFFQ69G5FBE"]);
  });
});

function serverIds(relay: FakeRelay): string[] {
  const page = relay.handle("GET", "/v1/events?since=0&limit=1000", FAMILY, null);
  const events = page.json && typeof page.json === "object" && "events" in page.json ? page.json.events : [];
  if (!Array.isArray(events)) {
    return [];
  }
  return events.flatMap((event) => {
    if (typeof event !== "object" || event === null) {
      return [];
    }
    const id = textField(event as JsonObject, "id");
    return id === null ? [] : [id];
  });
}
