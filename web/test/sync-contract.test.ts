import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FakeRelay, sha256Hex } from "../src/sync/fake";
import { canonicalJson, isObject, textField, type JsonObject, type JsonValue } from "../src/sync/json";
import { MemoryEventStore } from "../src/sync/memory";
import { MIN_APP_VERSION } from "../src/sync/protocol";
import { FamilySyncSession } from "../src/sync/session";

const REQUIRED = [
  "same-ulid-same-content-ignored",
  "same-ulid-different-content-conflict",
  "seq-rejected",
  "two-pages-short-last",
  "seq-gap-skips-nothing",
  "wrong-person-forbidden",
  "revoke-blocks-post-keeps-get",
  "wrong-token-hides-token",
  "request-too-large",
  "event-too-large",
  "rejoin-same-device",
  "device-cap-ignores-revoked",
  "schema-too-new",
  "admin-route-family-token",
  "rotate-old-token-devices-and-same-token-noop",
  "profile-stale-rev",
  "health-without-token",
  "batch-500",
  "client-conflict-resends-rest",
  "reset-all-bumps-epoch-and-seq",
  "reset-person-keeps-others",
  "reset-rejects-family-token",
  "reset-missing-epoch-rejected",
  "reset-floor-stays-above-old-max",
  "leave-revokes-and-admin-stays",
  "leave-rejects-foreign-device",
  "app-lock-since-040",
  "legacy-key-not-bound-by-family-token",
  "admin-device-reclaimed-after-revoke",
  "admin-device-requires-admin-token",
  "admin-rejoin-sets-admin-device",
];

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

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

type Step = {
  arrange?: { familyTokenHash?: string; events?: { seq: number; event: JsonObject }[] };
  request?: {
    method: string;
    path: string;
    auth?: string;
    appVersion?: string;
    body?: JsonValue;
    bytes?: number;
    headers?: Record<string, string>;
    generate?: { count: number; personId: string; deviceId: string };
  };
  expect?: Expectation;
  client?: { queue?: JsonObject[] };
};

const contract = JSON.parse(readFileSync(resolve(import.meta.dirname, "../../relay-worker/contract/cases.json"), "utf8")) as {
  fixtures: { familyToken: string; adminToken: string; wrongToken: string; rotatedToken: string };
  idVector: { counter: number; ulid: string };
  cases: { id: string; steps: Step[] }[];
};

describe("Vertragsfälle gegen den Fake", () => {
  it("deckt jeden Pflichtfall ab", () => {
    const ids = contract.cases.map((item) => item.id);
    for (const id of REQUIRED) {
      expect(ids).toContain(id);
    }
    expect(ulidFromCounter(contract.idVector.counter)).toBe(contract.idVector.ulid);
  });

  it("führt jeden Fall gegen denselben Fake wie den Worker", async () => {
    const relay = new FakeRelay(contract.fixtures.adminToken, sha256Hex(contract.fixtures.familyToken));
    for (const testCase of contract.cases) {
      relay.reset();
      const results = [];
      for (const step of testCase.steps) {
        if (step.arrange) {
          const rows = (step.arrange.events ?? []).map((row) => [row.seq, row.event] as const);
          relay.arrange(step.arrange.familyTokenHash ?? null, rows);
        }
        if (step.request) {
          const response = send(relay, step.request);
          if (step.expect) {
            assertExpect(testCase.id, response.raw, response.json, response.status, step.expect);
          }
          results.push(response);
        }
        if (step.client && step.expect) {
          await assertClient(relay, step.client, step.expect);
        }
      }
      if (testCase.id === "batch-500") {
        const posted = results[1];
        expect(posted?.calls).toBe(1);
        expect(posted?.rows).toHaveLength(50);
        expect(posted?.rows.every((count) => count <= 10)).toBe(true);
        expect(posted?.params.every((count) => count <= 100)).toBe(true);
        expect(posted?.sqlBytes.every((count) => count <= 100 * 1024)).toBe(true);
      }
      if (testCase.id === "same-ulid-different-content-conflict") {
        expect(results[2]?.calls).toBe(0);
      }
    }
  });
});

function send(relay: FakeRelay, request: NonNullable<Step["request"]>) {
  const token = tokenFor(request.auth);
  let body: string | null = null;
  if (request.bytes !== undefined) {
    body = "x".repeat(request.bytes);
  } else if (request.generate) {
    body = JSON.stringify({
      events: generated(request.generate.count, request.generate.personId, request.generate.deviceId),
    });
  } else if (request.body !== undefined) {
    body = JSON.stringify(expand(request.body));
  }
  const headers = { ...(request.headers ?? {}) };
  if (request.method === "POST" && request.path === "/v1/events" && headers["CaliFit-App"] === undefined) {
    const appVersion = request.appVersion === undefined ? MIN_APP_VERSION : request.appVersion;
    if (appVersion.length > 0) {
      headers["CaliFit-App"] = appVersion;
    }
  }
  return relay.handle(request.method, request.path, token, body, headers);
}

async function assertClient(relay: FakeRelay, client: NonNullable<Step["client"]>, expectBody: Expectation) {
  const store = new MemoryEventStore();
  for (const event of client.queue ?? []) {
    await store.upsertPending(event);
  }
  const flush = await new FamilySyncSession(relay.asApi(contract.fixtures.familyToken), store).flush();
  expect(flush.status).toBe(expectBody.status);
  expect(flush.conflictIds).toEqual(strings(expectBody.conflictIds));
  expect(flush.confirmedIds).toEqual(strings(expectBody.confirmedIds));
  expect((await store.snapshot()).map((event) => event.id)).toEqual(strings(expectBody.keptLocalIds));
  const omitted = strings(expectBody.resendOmits);
  expect(flush.posts.length).toBeGreaterThanOrEqual(2);
  expect(flush.posts[flush.posts.length - 1]?.some((id) => omitted.includes(id))).toBe(false);
  const page = relay.handle("GET", "/v1/events?since=0&limit=1000", contract.fixtures.familyToken, null);
  const events = isObject(page.json) && Array.isArray(page.json.events) ? page.json.events.filter(isObject) : [];
  expect(events.map((event) => textField(event, "id"))).toEqual(strings(expectBody.serverEventIds));
  const amounts = expectBody.payloadAmounts ?? {};
  for (const [id, amount] of Object.entries(amounts)) {
    const event = events.find((item) => textField(item, "id") === id);
    expect(amountOf(event)).toBe(amount);
  }
}

function assertExpect(id: string, raw: string, json: JsonValue | null, status: number, expected: Expectation) {
  expect(status, id).toBe(expected.status);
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
  const events = isObject(json) && Array.isArray(json.events) ? json.events.filter(isObject) : [];
  if (expected.eventCount !== undefined) {
    expect(events).toHaveLength(expected.eventCount);
  }
  if (expected.eventSeqs) {
    expect(events.map((event) => event.seq)).toEqual(expected.eventSeqs);
  }
  if (expected.eventIds) {
    expect(events.map((event) => textField(event, "id"))).toEqual(expected.eventIds);
  }
  if (expected.firstSeq !== undefined) {
    expect(events[0]?.seq).toBe(expected.firstSeq);
  }
  if (expected.lastEventSeq !== undefined) {
    expect(events[events.length - 1]?.seq).toBe(expected.lastEventSeq);
  }
  if (expected.confirmedCount !== undefined) {
    const confirmed = isObject(json) && Array.isArray(json.confirmed) ? json.confirmed : [];
    expect(confirmed).toHaveLength(expected.confirmedCount);
  }
  if (expected.payloadAmounts) {
    for (const [eventId, amount] of Object.entries(expected.payloadAmounts)) {
      const event = events.find((item) => textField(item, "id") === eventId);
      expect(amountOf(event)).toBe(amount);
    }
  }
}

function tokenFor(auth: string | undefined): string | null {
  if (auth === undefined || auth === "none") {
    return null;
  }
  if (auth === "family") {
    return contract.fixtures.familyToken;
  }
  if (auth === "admin") {
    return contract.fixtures.adminToken;
  }
  if (auth === "wrong") {
    return contract.fixtures.wrongToken;
  }
  if (auth === "rotated") {
    return contract.fixtures.rotatedToken;
  }
  throw new Error("Unbekanntes Auth-Alias");
}

function expand(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map((item) => expand(item));
  }
  if (!isObject(value)) {
    return value;
  }
  const copy: JsonObject = { ...value };
  const pad = copy.payloadPad;
  const payload = copy.payload ?? null;
  if (typeof pad === "number" && isObject(payload)) {
    const next: JsonObject = { ...payload, pad: "a".repeat(pad) };
    copy.payload = next;
    delete copy.payloadPad;
  }
  for (const key of Object.keys(copy)) {
    copy[key] = expand(copy[key] ?? null);
  }
  return copy;
}

function generated(count: number, personId: string, deviceId: string): JsonObject[] {
  const events: JsonObject[] = [];
  for (let counter = 1; counter <= count; counter += 1) {
    events.push({
      id: ulidFromCounter(counter),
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

function ulidFromCounter(counter: number): string {
  const chars = Array.from({ length: 26 }, () => "0");
  chars[0] = "0";
  chars[1] = "1";
  let rest = counter;
  for (let index = 25; index >= 2; index -= 1) {
    chars[index] = ALPHABET[rest % 32] ?? "0";
    rest = Math.floor(rest / 32);
  }
  return chars.join("");
}

function amountOf(event: JsonObject | undefined): number | null {
  const payload = event?.payload ?? null;
  if (!isObject(payload)) {
    return null;
  }
  return typeof payload.amount === "number" ? payload.amount : null;
}

function strings(value: string[] | undefined): string[] {
  return value ?? [];
}
