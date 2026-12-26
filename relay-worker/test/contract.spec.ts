import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { MIN_APP_VERSION } from "../src/constants";
import worker from "../src/index";
import type { Env } from "../src/types";
import {
  type ContractCase,
  type ContractFile,
  assertExpectation,
  expandBody,
  generatedEvents,
  tokenFor,
  ulidFromCounter,
} from "./protocol";

interface TestEnv extends Env {
  TEST_MIGRATIONS: { name: string; queries: string[] }[];
  CONTRACT_JSON: string;
  WRANGLER_TOML: string;
  AUTH_SOURCE: string;
  SRC_BUNDLE: string;
}

const testEnv = env as unknown as TestEnv;
const contract = JSON.parse(testEnv.CONTRACT_JSON) as ContractFile;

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

interface StepResult {
  status: number;
  raw: string;
  parsed: unknown;
  calls: string | null;
  rows: string | null;
  params: string | null;
  sqlBytes: string | null;
}

beforeAll(async () => {
  await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
});

describe("Vertragsfälle", () => {
  it("nennt jede Pflichtfall-Kennung", () => {
    const ids = contract.cases.map((item) => item.id);
    for (const id of REQUIRED) {
      expect(ids).toContain(id);
    }
  });

  it("baut Zähler-ULIDs wie der Vertrag", () => {
    expect(ulidFromCounter(contract.idVector.counter)).toBe(contract.idVector.ulid);
    expect(contract.idVector.ulid).toHaveLength(26);
  });

  it("schreibt keine Tokens und kein account_id", () => {
    expect(testEnv.WRANGLER_TOML).not.toMatch(/^\s*account_id\s*=/m);
    expect(testEnv.WRANGLER_TOML).not.toContain("account_id");
    expect(testEnv.WRANGLER_TOML).toContain("database_id");
    expect(testEnv.WRANGLER_TOML).not.toContain("family-fixture");
    expect(testEnv.AUTH_SOURCE).toContain("crypto.subtle.timingSafeEqual");
    expect(testEnv.AUTH_SOURCE).not.toContain("===");
    expect(testEnv.SRC_BUNDLE).not.toContain("console.");
  });

  it("legt den Client-Konfliktfall für den Kotlin-Fake aus", () => {
    const clientCase = contract.cases.find((item) => item.id === "client-conflict-resends-rest");
    expect(clientCase?.runner).toBe("client");
    expect(JSON.stringify(clientCase)).toContain("resendOmits");
    expect(JSON.stringify(clientCase)).toContain("conflictId");
  });

  for (const testCase of contract.cases) {
    if (testCase.runner === "client") {
      continue;
    }
    it(testCase.id, async () => {
      await reset(testEnv.DB);
      const results = await runCase(testCase);
      if (testCase.id === "batch-500") {
        const posted = results[1];
        expect(posted?.calls).toBe("1");
        const rows = numbers(posted?.rows ?? "");
        const params = numbers(posted?.params ?? "");
        const sqlBytes = numbers(posted?.sqlBytes ?? "");
        expect(rows).toHaveLength(50);
        expect(rows.every((count) => count <= 10)).toBe(true);
        expect(params.every((count) => count <= 100)).toBe(true);
        expect(sqlBytes.every((count) => count <= 100 * 1024)).toBe(true);
        const body = posted?.parsed as { confirmed?: string[] };
        expect(body.confirmed).toHaveLength(500);
        const seqs = await testEnv.DB.prepare("SELECT seq FROM events ORDER BY seq").all<{ seq: number }>();
        expect(seqs.results.map((row) => Number(row.seq))).toEqual(Array.from({ length: 500 }, (_, index) => index + 1));
      }
      if (testCase.id === "same-ulid-different-content-conflict") {
        expect(results[2]?.calls).toBe("0");
      }
    });
  }
});

async function runCase(testCase: ContractCase): Promise<StepResult[]> {
  const results: StepResult[] = [];
  for (const step of testCase.steps) {
    if (step.arrange) {
      await applyArrange(step.arrange);
    }
    if (!step.request) {
      continue;
    }
    const request = step.request;
    const headers = new Headers();
    const token = tokenFor(contract, request.auth);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (request.headers) {
      for (const [key, value] of Object.entries(request.headers)) {
        headers.set(key, value);
      }
    }
    if (request.method === "POST" && request.path === "/v1/events" && !headers.has("CaliFit-App")) {
      if (request.appVersion === undefined) {
        headers.set("CaliFit-App", MIN_APP_VERSION);
      } else if (request.appVersion.length > 0) {
        headers.set("CaliFit-App", request.appVersion);
      }
    }
    let body: string | undefined;
    if (request.bytes !== undefined) {
      body = "x".repeat(request.bytes);
      headers.set("content-type", "application/json");
    } else if (request.generate) {
      body = JSON.stringify({
        events: generatedEvents(request.generate.count, request.generate.personId, request.generate.deviceId),
      });
      headers.set("content-type", "application/json");
    } else if (request.body !== undefined) {
      body = JSON.stringify(expandBody(request.body));
      headers.set("content-type", "application/json");
    }
    const response = await worker.fetch(
      new Request(`https://relay.test${request.path}`, {
        method: request.method,
        headers,
        body,
      }),
      testEnv,
    );
    const raw = await response.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    if (step.expect) {
      expect(response.status, raw).toBe(step.expect.status);
      assertExpectation(raw, parsed, step.expect);
    }
    results.push({
      status: response.status,
      raw,
      parsed,
      calls: response.headers.get("x-batch-calls"),
      rows: response.headers.get("x-batch-rows"),
      params: response.headers.get("x-batch-params"),
      sqlBytes: response.headers.get("x-batch-sql-bytes"),
    });
  }
  return results;
}

async function applyArrange(arrange: NonNullable<ContractCase["steps"][number]["arrange"]>): Promise<void> {
  if (arrange.familyTokenHash) {
    await testEnv.DB.prepare(
      "INSERT INTO meta (key, value) VALUES ('family_token_hash', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
      .bind(arrange.familyTokenHash)
      .run();
  }
  for (const row of arrange.events ?? []) {
    const event = row.event;
    await testEnv.DB.prepare(
      "INSERT INTO events (id, seq, person_id, device_id, type, local_date, created_at, schema_version, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        event.id,
        row.seq,
        event.personId,
        event.deviceId,
        event.type,
        event.localDate,
        event.createdAt,
        event.schemaVersion,
        JSON.stringify(event),
      )
      .run();
  }
}

async function reset(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM events"),
    db.prepare("DELETE FROM devices"),
    db.prepare("DELETE FROM profiles"),
    db.prepare("DELETE FROM family"),
    db.prepare("DELETE FROM meta"),
    db.prepare("DELETE FROM identities"),
    db.prepare("DELETE FROM sessions"),
  ]);
}

function numbers(value: string): number[] {
  if (value.length === 0) {
    return [];
  }
  return value.split(",").map((item) => Number(item));
}
