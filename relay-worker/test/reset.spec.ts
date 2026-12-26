import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import worker from "../src/index";
import { MIN_APP_VERSION } from "../src/constants";
import type { Env } from "../src/types";

const testEnv = env as unknown as Env;
const FAMILY = "family-fixture";
const ADMIN = "admin-fixture";
const HELD1 = "01ADMNADMNADMNADMNADMNADMN";
const HELD2 = "01MEMBMEMBMEMBMEMBMEMBMEMB";
const HELD3 = "01H3RDH3RDH3RDH3RDH3RDH3RD";
const HELD2_KEY = "device-key-held2-fixture-32bytes!!";
const HELD3_KEY = "device-key-held3-fixture-32bytes!";

beforeEach(async () => {
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM events"),
    testEnv.DB.prepare("DELETE FROM devices"),
    testEnv.DB.prepare("DELETE FROM profiles"),
    testEnv.DB.prepare("DELETE FROM family"),
    testEnv.DB.prepare("DELETE FROM meta"),
    testEnv.DB.prepare("DELETE FROM identities"),
    testEnv.DB.prepare("DELETE FROM sessions"),
  ]);
});

describe("Reset und Epoche", () => {
  it("lehnt Reset ohne und mit falschem Admin ab", async () => {
    expect((await call("POST", "/v1/admin/reset", null, { scope: "all" })).status).toBe(401);
    expect((await call("POST", "/v1/admin/reset", FAMILY, { scope: "all" })).status).toBe(401);
    expect((await call("POST", "/v1/admin/reset", "wrong-fixture", { scope: "all" })).status).toBe(401);
  });

  it("hebt seq über das alte Maximum und behält Geräte", async () => {
    expect((await call("POST", "/v1/join", FAMILY, { deviceId: HELD1, personId: "Held1" })).status).toBe(200);
    expect((await call("POST", "/v1/events", FAMILY, { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB1", HELD1, "Held1")] })).status).toBe(200);
    await testEnv.DB.prepare(
      "INSERT INTO profiles (person_id, rev, updated_at, device_id, data) VALUES ('Held1', 1, '2026-11-27T00:00:00Z', ?, '{}')",
    )
      .bind(HELD1)
      .run();
    const reset = await call("POST", "/v1/admin/reset", ADMIN, { scope: "all" });
    expect(reset.status).toBe(200);
    const devices = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM devices").first<{ n: number }>();
    const profiles = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM profiles").first<{ n: number }>();
    const events = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM events").first<{ n: number }>();
    expect(Number(devices?.n)).toBe(1);
    expect(Number(profiles?.n)).toBe(0);
    expect(Number(events?.n)).toBe(0);
    const again = await call("POST", "/v1/events", FAMILY, { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB2", HELD1, "Held1")] }, {
      "CaliFit-Epoch": "1",
    });
    expect(again.status).toBe(200);
    const row = await testEnv.DB.prepare("SELECT seq FROM events").first<{ seq: number }>();
    expect(Number(row?.seq)).toBeGreaterThan(1);
  });

  it("senkt die seq-Untergrenze bei einem zweiten Reset auf leerer Tabelle nicht", async () => {
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD1, personId: "Held1" });
    await call("POST", "/v1/events", FAMILY, { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB1", HELD1, "Held1")] });
    expect((await call("POST", "/v1/admin/reset", ADMIN, { scope: "all" })).status).toBe(200);
    expect((await call("POST", "/v1/admin/reset", ADMIN, { scope: "person", personId: "Held1" })).status).toBe(200);
    const empty = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM events").first<{ n: number }>();
    expect(Number(empty?.n)).toBe(0);
    const again = await call(
      "POST",
      "/v1/events",
      FAMILY,
      { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB8", HELD1, "Held1")] },
      { "CaliFit-Epoch": "2" },
    );
    expect(again.status).toBe(200);
    const row = await testEnv.DB.prepare("SELECT seq FROM events").first<{ seq: number }>();
    expect(Number(row?.seq)).toBeGreaterThan(1);
  });

  it("lehnt nach dem Reset einen Post ohne Epochen-Header ab", async () => {
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD1, personId: "Held1" });
    await call("POST", "/v1/events", FAMILY, { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB1", HELD1, "Held1")] });
    await call("POST", "/v1/admin/reset", ADMIN, { scope: "all" });
    const stale = await call("POST", "/v1/events", FAMILY, { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB7", HELD1, "Held1")] });
    expect(stale.status).toBe(409);
    expect(stale.json).toEqual({ error: "epoch_changed", epoch: 1 });
    const page = await call("GET", "/v1/events?since=0&limit=10", FAMILY, undefined);
    expect(page.status).toBe(200);
    const body = page.json as { events: unknown[] };
    expect(body.events).toEqual([]);
  });

  it("antwortet 409 epoch_changed und setzt den Epochen-Header nur mit Familien-Token", async () => {
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD1, personId: "Held1" });
    await call("POST", "/v1/admin/reset", ADMIN, { scope: "all" });
    const stale = await call("POST", "/v1/events", FAMILY, { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB2", HELD1, "Held1")] }, {
      "CaliFit-Epoch": "0",
    });
    expect(stale.status).toBe(409);
    expect(stale.json).toEqual({ error: "epoch_changed", epoch: 1 });
    expect(stale.epoch).toBe("1");
    const health = await call("GET", "/v1/health", null, undefined);
    expect(health.status).toBe(200);
    expect(health.epoch).toBeNull();
    expect(JSON.stringify(health.json)).not.toContain("epoch");
    const page = await call("GET", "/v1/events?since=0&limit=10", FAMILY, undefined);
    expect(page.epoch).toBe("1");
  });

  it("antwortet auf Leave mit 404 und lässt weitere Anmeldungen zu", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1" });
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD2, personId: "Held2", deviceKey: HELD2_KEY });
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD3, personId: "Held3", deviceKey: HELD3_KEY });
    for (const body of [{ deviceId: HELD1 }, { deviceId: HELD3, deviceKey: HELD2_KEY }, { deviceId: HELD2 }, { deviceId: HELD2, deviceKey: HELD2_KEY }]) {
      const left = await call("POST", "/v1/device/leave", FAMILY, body);
      expect(left.status).toBe(404);
    }
    const extra = await call("POST", "/v1/join", FAMILY, { deviceId: "01MEMBMEMBMEMBMEMBMEMBMAMB", personId: "Held2" });
    expect(extra.status).toBe(200);
    for (const id of [HELD1, HELD2, HELD3]) {
      const row = await testEnv.DB.prepare("SELECT revoked FROM devices WHERE device_id = ?").bind(id).first<{ revoked: number }>();
      expect(Number(row?.revoked)).toBe(0);
    }
  });
});

function event(id: string, deviceId: string, personId: string): Record<string, unknown> {
  return {
    id,
    type: "ExerciseLogged",
    personId,
    deviceId,
    createdAt: "2026-11-26T08:00:00Z",
    localDate: "2026-11-26",
    schemaVersion: 1,
    payload: { exercise: "PUSHUP", amount: 3 },
  };
}

async function call(
  method: string,
  path: string,
  token: string | null,
  body: unknown,
  extra?: Record<string, string>,
): Promise<{ status: number; json: unknown; epoch: string | null }> {
  const headers = new Headers(extra);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (body !== undefined) {
    headers.set("content-type", "application/json");
  }
  if (method === "POST" && path === "/v1/events" && !headers.has("CaliFit-App")) {
    headers.set("CaliFit-App", MIN_APP_VERSION);
  }
  const response = await worker.fetch(
    new Request(`https://relay.test${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    testEnv,
  );
  const raw = await response.text();
  let json: unknown = null;
  try {
    json = JSON.parse(raw);
  } catch {
    json = null;
  }
  return { status: response.status, json, epoch: response.headers.get("CaliFit-Epoch") };
}
