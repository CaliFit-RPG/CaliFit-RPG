import { passHero } from "./pass-hero";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";
import { canonicalEventJson, type GameEvent } from "../src/engine";
import { apiResponse, type FamilySyncApi } from "../src/sync/api";
import { canonicalJson, isObject, parseJson, textField, type JsonObject, type JsonValue } from "../src/sync/json";
import { MemoryEventStore } from "../src/sync/memory";
import "../src/sync/probe";
import { FamilySyncSession } from "../src/sync/session";
import { APP_VERSION } from "../src/ui/theme";
import { expectSync, showAbgleich } from "./abgleich";
import { expect, test } from "./pixel8-fixture";

const WRANGLER = resolve(import.meta.dirname, "../node_modules/.bin/wrangler");

const SHOTS = "/opt/cursor/artifacts";
const RELAY = resolve(import.meta.dirname, "../../relay-worker");
const contract = JSON.parse(readFileSync(resolve(RELAY, "contract/cases.json"), "utf8")) as {
  fixtures: { familyToken: string; adminToken: string; wrongToken: string; rotatedToken: string };
  cases: Case[];
};
const FAMILY = contract.fixtures.familyToken;

type Expectation = {
  status?: number;
  body?: JsonValue;
  fields?: JsonObject;
  rawExcludes?: string[];
  eventCount?: number;
  eventSeqs?: number[];
  eventIds?: string[];
  firstSeq?: number;
  lastEventSeq?: number;
  confirmedCount?: number;
  payloadAmounts?: JsonObject;
  conflictIds?: string[];
  confirmedIds?: string[];
  keptLocalIds?: string[];
  resendOmits?: string[];
  serverEventIds?: string[];
};

type Case = {
  id: string;
  runner?: string;
  steps: {
    arrange?: { familyTokenHash?: string; events?: { seq: number; event: Record<string, string | number> }[] };
    request?: {
      method: string;
      path: string;
      auth?: string;
      appVersion?: string;
      body?: unknown;
      bytes?: number;
      headers?: Record<string, string>;
      generate?: { count: number; personId: string; deviceId: string };
    };
    client?: { queue?: unknown[] };
    expect?: Expectation;
  }[];
};

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("offline entry is sent once after the network returns", async ({ page, request }) => {
  resetDb();
  await page.goto("/");
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, undefined, { timeout: 20_000 });
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
  const deviceId = await page.evaluate(readDeviceId);
  const joined = await request.post("/v1/join", {
    data: { deviceId, personId: "Held1" },
    headers: auth(FAMILY),
  });
  expect(joined.status()).toBe(200);
  await page.evaluate(putFamilyToken, FAMILY);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectSync(page, "synchron", 20_000);
  let posts = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/v1/events")) {
      posts += 1;
    }
  });
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await logExercise(page, "tile-PUSHUP", "10");
  await expectSync(page, "offline, 1 ungesendet");
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectSync(page, "synchron", 20_000);
  expect(posts).toBe(1);
  const first = await request.get("/v1/events?since=0&limit=1000", { headers: auth(FAMILY) });
  const firstBody = (await first.json()) as { events: { id: string }[] };
  expect(firstBody.events).toHaveLength(2);
  await page.reload();
  await expectSync(page, "synchron");
  await page.getByTestId("nav-character").click();
  await expect(page.getByTestId("xp-next")).toHaveText("20 / 29 XP");
  expect(posts).toBe(1);
  const second = await request.get("/v1/events?since=0&limit=1000", { headers: auth(FAMILY) });
  const secondBody = (await second.json()) as { events: { id: string }[] };
  expect(secondBody.events.map((event) => event.id)).toEqual(firstBody.events.map((event) => event.id));
});

test("429 with retryAfterMs wins over the daily limit", async ({ page }) => {
  resetDb();
  await page.route("**/v1/events**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ status: 429, contentType: "application/json", body: '{"retryAfterMs":60000}' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ confirmed: eventIds(route.request().postDataJSON()) }),
    });
  });
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.evaluate(putFamilyToken, FAMILY);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectSync(page, "Fehler", 15_000);
  // Ein zweiter Durchgang schreibt die Restzeit (heldUntil − now), nicht exakt 60000.
  await expect.poll(async () => {
    const delay = Number(await page.getByTestId("sync-status").getAttribute("data-sync-delay"));
    if (!(delay > 50_000 && delay <= 60_000)) {
      throw new Error(`data-sync-delay ${delay} liegt nicht in (50000, 60000]`);
    }
    return delay;
  }).toBeLessThanOrEqual(60_000);
});

test("parallel renew issues one rotate", async ({ page, request }) => {
  resetDb();
  let calls = 0;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = () => resolve();
  });
  await page.route("**/v1/admin/rotate", async (route) => {
    calls += 1;
    await gate;
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"changed":true}' });
  });
  await page.goto("/?probe=1");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  const deviceId = await page.evaluate(readDeviceId);
  expect((await request.post("/v1/join", { data: { deviceId, personId: "Held1" }, headers: auth(FAMILY) })).status()).toBe(200);
  await page.evaluate(putTokens, { family: FAMILY, admin: contract.fixtures.adminToken });
  await page.evaluate(() => window.__califit?.prepare());
  await page.evaluate(() => {
    const probe = window.__califit;
    if (!probe) {
      throw new Error("probe");
    }
    window.__both = Promise.all([probe.renew(3), probe.renew(4)]);
  });
  await expect.poll(() => calls).toBe(1);
  expect(await page.evaluate(() => window.__califit?.waiters() ?? 0)).toBe(1);
  release();
  await page.evaluate(() => window.__both);
  expect(calls).toBe(1);
});

test("401 text stays inside the header at 130 percent", async ({ page }) => {
  resetDb();
  await page.route("**/v1/events**", async (route) => {
    await route.fulfill({ status: 401, contentType: "application/json", body: '{"code":"unauthorized"}' });
  });
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.evaluate(putFamilyToken, FAMILY);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectSync(page, "Neuen Familien-Code scannen", 15_000);
  await page.evaluate(() => document.documentElement.classList.add("font-boost"));
  const clipped = await page.getByTestId("sync-status").evaluate((node) => {
    const element = node as HTMLElement;
    return element.scrollWidth > element.clientWidth + 1;
  });
  expect(clipped).toBe(false);
  await page.screenshot({ path: `${SHOTS}/w3-401-130.png` });
});

test("30 days for four people load under two seconds", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, undefined, { timeout: 20_000 });
  const events = thirtyDays();
  await page.evaluate(seedEvents, events);
  await page.context().setOffline(true);
  const started = Date.now();
  await page.reload();
  await expect(page.getByTestId("xp-next")).toBeVisible();
  expect(Date.now() - started).toBeLessThan(2_000);
  await expect(page.getByTestId("chip-level")).toBeVisible();
});

test("contract cases run against wrangler dev", async ({ request }) => {
  test.setTimeout(180_000);
  const health = await request.get("/v1/health");
  expect(health.status()).toBe(200);
  const seen: string[] = [];
  for (const testCase of contract.cases) {
    seen.push(testCase.id);
    resetDb();
    for (const step of testCase.steps) {
      if (step.arrange) {
        arrange(step.arrange);
      }
      if (step.request && step.expect) {
        const response = await send(request, step.request);
        const raw = await response.text();
        assertRelay(testCase.id, response.status(), raw, step.expect);
      }
      if (step.client && step.expect) {
        await assertClientOnWrangler(request, step.client, step.expect);
      }
    }
  }
  expect(seen).toContain("client-conflict-resends-rest");
  resetDb();
});

test("429 retryAfter blocks every trigger until it expires, then one request", async ({ page }) => {
  test.setTimeout(90_000);
  resetDb();
  const retryAfterMs = 45 * 60 * 1000;
  await page.clock.install({ time: new Date("2026-11-26T12:00:00Z") });
  const hits = { gets: 0, posts: 0 };
  const script = [429, 200, 429, 200];
  await page.route("**/v1/events**", async (route) => {
    if (route.request().method() === "POST") {
      hits.posts += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ confirmed: eventIds(route.request().postDataJSON()) }),
      });
      return;
    }
    if (route.request().method() === "GET") {
      const planned = script[hits.gets] ?? 200;
      hits.gets += 1;
      if (planned === 429) {
        await route.fulfill({ status: 429, contentType: "application/json", body: `{"retryAfterMs":${retryAfterMs}}` });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: '{"events":[]}' });
      return;
    }
    await route.continue();
  });
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await page.evaluate(putFamilyToken, FAMILY);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectSync(page, "Fehler", 15_000);
  const armed = await delayOf(page);
  expect(armed).toBeGreaterThan(40 * 60 * 1000);
  expect(armed).toBeLessThanOrEqual(retryAfterMs);
  expect(hits).toEqual({ gets: 1, posts: 1 });

  await nudge(page);
  await page.clock.fastForward(30 * 60 * 1000);
  expect(hits).toEqual({ gets: 1, posts: 1 });
  expect(await delayOf(page)).toBe(armed);
  await page.reload();
  await expectSync(page, "Fehler", 15_000);
  const afterReload = await delayOf(page);
  expect(afterReload).toBeGreaterThan(10 * 60 * 1000);
  expect(afterReload).toBeLessThan(20 * 60 * 1000);
  await nudge(page);
  expect(hits).toEqual({ gets: 1, posts: 1 });
  expect(await delayOf(page)).toBe(afterReload);
  await page.clock.fastForward(16 * 60 * 1000);
  await expectSync(page, "synchron", 15_000);
  expect(hits).toEqual({ gets: 2, posts: 1 });

  await nudge(page);
  await expectSync(page, "Fehler", 15_000);
  expect(hits).toEqual({ gets: 3, posts: 1 });
  await logExercise(page, "tile-PUSHUP", "10");
  await page.getByRole("button", { name: "Schließen" }).click();
  await page.getByTestId("nav-character").click();
  await expect(page.getByTestId("xp-next")).toHaveText("20 / 29 XP");
  await nudge(page);
  await page.clock.fastForward(30 * 60 * 1000);
  expect(hits).toEqual({ gets: 3, posts: 1 });
  await page.reload();
  await expectSync(page, "Fehler", 15_000);
  await nudge(page);
  expect(hits).toEqual({ gets: 3, posts: 1 });
  await page.clock.fastForward(16 * 60 * 1000);
  await expectSync(page, "synchron", 15_000);
  expect(hits).toEqual({ gets: 4, posts: 2 });
});

function assertRelay(id: string, status: number, raw: string, expected: Expectation): void {
  expect(status, `${id} ${raw}`).toBe(expected.status);
  const json = parseJson(raw);
  if (expected.body !== undefined) {
    expect(canonicalJson(json ?? null), id).toBe(canonicalJson(expected.body));
  }
  if (expected.fields) {
    for (const [key, value] of Object.entries(expected.fields)) {
      const actual = isObject(json) ? (json[key] ?? null) : null;
      expect(canonicalJson(actual), `${id} ${key}`).toBe(canonicalJson(value));
    }
  }
  for (const forbidden of expected.rawExcludes ?? []) {
    expect(raw.includes(forbidden), id).toBe(false);
  }
  const events = eventsOf(json);
  if (expected.eventCount !== undefined) {
    expect(events, id).toHaveLength(expected.eventCount);
  }
  if (expected.eventSeqs) {
    expect(events.map((event) => event.seq), id).toEqual(expected.eventSeqs);
  }
  if (expected.eventIds) {
    expect(events.map((event) => textField(event, "id")), id).toEqual(expected.eventIds);
  }
  if (expected.firstSeq !== undefined) {
    expect(events[0]?.seq, id).toBe(expected.firstSeq);
  }
  if (expected.lastEventSeq !== undefined) {
    expect(events[events.length - 1]?.seq, id).toBe(expected.lastEventSeq);
  }
  if (expected.confirmedCount !== undefined) {
    const confirmed = isObject(json) && Array.isArray(json.confirmed) ? json.confirmed : [];
    expect(confirmed, id).toHaveLength(expected.confirmedCount);
  }
  if (expected.payloadAmounts) {
    for (const [eventId, amount] of Object.entries(expected.payloadAmounts)) {
      const event = events.find((item) => textField(item, "id") === eventId);
      expect(amountOf(event), `${id} ${eventId}`).toBe(amount);
    }
  }
}

async function assertClientOnWrangler(
  request: APIRequestContext,
  client: { queue?: unknown[] },
  expected: Expectation,
): Promise<void> {
  const store = new MemoryEventStore();
  for (const event of client.queue ?? []) {
    if (!isRecord(event)) {
      throw new Error("Warteschlange");
    }
    await store.upsertPending(event);
  }
  const flush = await new FamilySyncSession(wranglerApi(request, FAMILY), store).flush();
  expect(flush.status).toBe(expected.status);
  expect(flush.conflictIds).toEqual(expected.conflictIds ?? []);
  expect(flush.confirmedIds).toEqual(expected.confirmedIds ?? []);
  expect((await store.snapshot()).map((event) => event.id)).toEqual(expected.keptLocalIds ?? []);
  const omitted = expected.resendOmits ?? [];
  expect(flush.posts.length).toBeGreaterThanOrEqual(2);
  const resent = flush.posts[flush.posts.length - 1] ?? [];
  expect(resent.some((id) => omitted.includes(id))).toBe(false);
  const page = await request.get("/v1/events?since=0&limit=1000", { headers: auth(FAMILY) });
  const json = parseJson(await page.text());
  const events = eventsOf(json);
  expect(events.map((event) => textField(event, "id"))).toEqual(expected.serverEventIds ?? []);
  for (const [id, amount] of Object.entries(expected.payloadAmounts ?? {})) {
    const event = events.find((item) => textField(item, "id") === id);
    expect(amountOf(event)).toBe(amount);
  }
}

function wranglerApi(request: APIRequestContext, token: string): FamilySyncApi {
  const call = async (method: string, path: string, body?: JsonObject) => {
    const headers: Record<string, string> = { ...auth(token), "CaliFit-App": APP_VERSION };
    if (body !== undefined) {
      headers["content-type"] = "application/json";
    }
    const response = await request.fetch(path, {
      method,
      headers,
      data: body === undefined ? undefined : JSON.stringify(body),
    });
    const raw = await response.text();
    return apiResponse(response.status(), raw, parseJson(raw));
  };
  return {
    join: (deviceId, personId) => call("POST", "/v1/join", { deviceId, personId }),
    postEvents: (events) => call("POST", "/v1/events", { events }),
    getEventsSince: (since, limit) => call("GET", `/v1/events?since=${since}&limit=${limit}`),
    putProfile: (personId, baseRev, data) => call("PUT", "/v1/profile", { personId, baseRev, data }),
    putFamily: (data) => call("POST", "/v1/admin/family", { data }),
    revokeDevice: (deviceId) => call("POST", "/v1/admin/device/revoke", { deviceId }),
    bindKey: (deviceId, deviceKey) => call("POST", "/v1/admin/device/bind-key", { deviceId, deviceKey }),
    rotate: (newToken, keepDeviceId) => call("POST", "/v1/admin/rotate", { newToken, keepDeviceId }),
    reset: (body) => call("POST", "/v1/admin/reset", body.scope === "all" ? { scope: "all" } : { scope: "person", personId: body.personId }),
    health: () => call("GET", "/v1/health"),
  };
}

function eventsOf(json: JsonValue | null): JsonObject[] {
  if (!isObject(json) || !Array.isArray(json.events)) {
    return [];
  }
  return json.events.filter(isObject);
}

function amountOf(event: JsonObject | undefined): number | null {
  const payload = event?.payload ?? null;
  if (!isObject(payload) || typeof payload.amount !== "number") {
    return null;
  }
  return payload.amount;
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function delayOf(page: Page): Promise<number> {
  await showAbgleich(page);
  const raw = await page.getByTestId("sync-status").getAttribute("data-sync-delay");
  return Number(raw);
}

async function nudge(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event("online"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

function eventIds(body: unknown): string[] {
  if (!isRecord(body) || !Array.isArray(body.events)) {
    return [];
  }
  return body.events.flatMap((event) => {
    if (!isRecord(event) || typeof event.id !== "string") {
      return [];
    }
    return [event.id];
  });
}

function auth(token: string): { Authorization: string } {
  const scheme = "Bearer";
  return { Authorization: `${scheme} ${token}` };
}

let databaseReady = false;

function resetDb(): void {
  if (!databaseReady) {
    execFileSync(WRANGLER, ["d1", "migrations", "apply", "califit", "--local", "--persist-to", ".wrangler/e2e"], {
      cwd: RELAY,
      stdio: "pipe",
    });
    databaseReady = true;
  }
  sql("DELETE FROM events; DELETE FROM devices; DELETE FROM profiles; DELETE FROM family; DELETE FROM meta;");
}

function arrange(step: NonNullable<Case["steps"][number]["arrange"]>): void {
  if (step.familyTokenHash) {
    sql(
      `INSERT INTO meta (key, value) VALUES ('family_token_hash', ${quote(step.familyTokenHash)}) ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    );
  }
  for (const row of step.events ?? []) {
    const event = row.event;
    sql(
      `INSERT INTO events (id, seq, person_id, device_id, type, local_date, created_at, schema_version, body) VALUES (${quote(String(event.id))}, ${row.seq}, ${quote(String(event.personId))}, ${quote(String(event.deviceId))}, ${quote(String(event.type))}, ${quote(String(event.localDate))}, ${quote(String(event.createdAt))}, ${Number(event.schemaVersion)}, ${quote(JSON.stringify(event))});`,
    );
  }
}

function sql(command: string): void {
  execFileSync(
    WRANGLER,
    ["d1", "execute", "califit", "--local", "--persist-to", ".wrangler/e2e", "--json", "--command", command],
    { cwd: RELAY, stdio: "pipe" },
  );
}

async function send(request: import("@playwright/test").APIRequestContext, spec: NonNullable<Case["steps"][number]["request"]>) {
  const headers: Record<string, string> = {};
  const token = tokenFor(spec.auth);
  if (token) {
    const scheme = "Bearer";
    headers.Authorization = `${scheme} ${token}`;
  }
  for (const [name, value] of Object.entries(spec.headers ?? {})) {
    headers[name] = value;
  }
  if (spec.method === "POST" && spec.path === "/v1/events" && headers["CaliFit-App"] === undefined) {
    if (spec.appVersion === undefined) {
      headers["CaliFit-App"] = APP_VERSION;
    } else if (spec.appVersion.length > 0) {
      headers["CaliFit-App"] = spec.appVersion;
    }
  }
  let data: string | undefined;
  if (spec.bytes !== undefined) {
    data = "x".repeat(spec.bytes);
  } else if (spec.generate) {
    data = JSON.stringify({ events: generated(spec.generate.count, spec.generate.personId, spec.generate.deviceId) });
  } else if (spec.body !== undefined) {
    data = JSON.stringify(expand(spec.body));
  }
  return request.fetch(spec.path, { method: spec.method, headers, data });
}

function tokenFor(authName: string | undefined): string | null {
  if (authName === undefined || authName === "none") {
    return null;
  }
  if (authName === "family") {
    return contract.fixtures.familyToken;
  }
  if (authName === "admin") {
    return contract.fixtures.adminToken;
  }
  if (authName === "wrong") {
    return contract.fixtures.wrongToken;
  }
  if (authName === "rotated") {
    return contract.fixtures.rotatedToken;
  }
  throw new Error("auth");
}

function expand(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => expand(item));
  }
  if (!value || typeof value !== "object") {
    return value;
  }
  const record = { ...(value as Record<string, unknown>) };
  if (typeof record.payloadPad === "number" && record.payload && typeof record.payload === "object") {
    const payload = { ...(record.payload as Record<string, unknown>) };
    payload.pad = "a".repeat(record.payloadPad);
    delete record.payloadPad;
    record.payload = payload;
  }
  for (const key of Object.keys(record)) {
    record[key] = expand(record[key]);
  }
  return record;
}

function generated(count: number, personId: string, deviceId: string): Record<string, unknown>[] {
  const events = [];
  for (let counter = 1; counter <= count; counter += 1) {
    events.push({
      id: ulid(counter),
      type: "ExerciseLogged",
      personId,
      deviceId,
      createdAt: "2026-11-26T08:00:00Z",
      localDate: "2026-11-26",
      schemaVersion: 1,
      payload: { exercise: "PUSHUP", amount: (counter % 20) + 1 },
    });
  }
  return events;
}

function ulid(counter: number): string {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const chars = Array.from({ length: 26 }, () => "0");
  chars[0] = "0";
  chars[1] = "1";
  let rest = counter;
  for (let index = 25; index >= 2; index -= 1) {
    chars[index] = alphabet[rest % 32] ?? "0";
    rest = Math.floor(rest / 32);
  }
  return chars.join("");
}

function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function thirtyDays(): { id: string; body: string }[] {
  const people = ["Held1", "Held2", "Held3", "Held4"] as const;
  const names = ["PUSHUP", "SQUAT", "SITUP", "PLANK"] as const;
  const rows: { id: string; body: string }[] = [];
  const look: GameEvent = {
    id: ulid(8000),
    personId: "Held1",
    deviceId: ulid(8001),
    createdAt: "2026-11-26T08:00:00Z",
    localDate: "2026-11-26",
    schemaVersion: 1,
    payload: { type: "LookChosen", sex: "m", hair: 0, hairColor: 0, eyeColor: 0, top: 0, pants: 5, shoes: 6 },
  };
  rows.push({ id: look.id, body: canonicalEventJson(look) });
  let counter = 1;
  for (const personId of people) {
    for (let day = 0; day < 30; day += 1) {
      for (const exercise of names) {
        const event: GameEvent = {
          id: ulid(counter),
          personId,
          deviceId: ulid(9000 + counter),
          createdAt: "2026-11-26T08:00:00Z",
          localDate: new Date(Date.UTC(2026, 10, 1 + day)).toISOString().slice(0, 10),
          schemaVersion: 1,
          payload: { type: "ExerciseLogged", exercise, amount: 1 },
        };
        rows.push({ id: event.id, body: canonicalEventJson(event) });
        counter += 1;
      }
    }
  }
  return rows;
}

async function logExercise(page: import("@playwright/test").Page, tile: string, amount: string) {
  await page.getByTestId("nav-capture").click();
  await page.getByTestId(tile).click();
  await page.getByTestId("amount").fill(amount);
  await page.getByTestId("done").click();
  const reward = page.getByTestId("reward");
  await expect(reward).toBeVisible();
  await page.getByTestId("reward-done").click();
  await expect(reward).toHaveCount(0);
}

function readDeviceId(): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("califit", 4);
    request.onerror = () => reject(request.error ?? new Error("open"));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("meta", "readonly");
      const row = tx.objectStore("meta").get("deviceId");
      row.onsuccess = () => {
        db.close();
        resolve(String(row.result));
      };
      row.onerror = () => reject(row.error ?? new Error("read"));
    };
  });
}

function putFamilyToken(token: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("califit", 4);
    request.onerror = () => reject(request.error ?? new Error("open"));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("tokens", "readwrite");
      tx.objectStore("tokens").put(token, "family_token");
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error("token"));
    };
  });
}

function putTokens(input: { family: string; admin: string }): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("califit", 4);
    request.onerror = () => reject(request.error ?? new Error("open"));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("tokens", "readwrite");
      tx.objectStore("tokens").put(input.family, "family_token");
      if (input.admin.length > 0) {
        tx.objectStore("tokens").put(input.admin, "admin_token");
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error("token"));
    };
  });
}

function seedEvents(events: { id: string; body: string }[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("califit", 4);
    request.onerror = () => reject(request.error ?? new Error("open"));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(["events", "meta"], "readwrite");
      tx.objectStore("meta").put("Held1", "personId");
      for (const event of events) {
        tx.objectStore("events").put(event);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error("seed"));
    };
  });
}
