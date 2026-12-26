import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bytesToHex, sha256Bytes } from "../../src/auth";
import { FAMILY_ROW_ID, MAX_REQUEST_BYTES } from "../../src/constants";
import { resetGoogleCertCache } from "../../src/google";
import { handleRequest } from "../../src/index";
import { createJoinRequest, decideJoinRequest, listJoinRequests, pollJoinRequest } from "../../src/join-request";
import type { Env } from "../../src/types";
import { GOOGLE_CLIENT_ID, installGoogleCerts } from "./google-fixture";

const KEY = "0123456789abcdef0123456789abcdef";
const OTHER_KEY = "ffffffffffffffffffffffffffffffff";
const DEV = "01ARZ3NDEKTSV4RRFFQ69G5FA1";
const DEV_2 = "01ARZ3NDEKTSV4RRFFQ69G5FA2";
const REQ = "01ARZ3NDEKTSV4RRFFQ69G5FA0";

type IdentityRow = { google_sub: string; family_id: string; person_id: string; created_at: string };
type DeviceRow = { device_id: string; person_id: string; joined_at: string; revoked: number };
type MetaRow = { key: string; value: string };
type SessionRow = { token_hash: string; device_id: string; person_id: string };
type RequestRow = {
  id: string;
  google_sub: string;
  family_id: string;
  person_id: string;
  device_id: string;
  device_key_hash: string;
  display_hint: string;
  status: string;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  pickup_token: string | null;
};
type Bound = { sql: string; args: unknown[]; run: () => Promise<{ meta: { changes: number } }> };

class MemoryDb {
  identities: IdentityRow[] = [];
  requests: RequestRow[] = [];
  devices: DeviceRow[] = [];
  meta: MetaRow[] = [];
  sessions: SessionRow[] = [];
  subPlan: Array<"lookup" | "empty" | "other"> = [];
  batchMode: "ok" | "throw" | "throw-after-identity" | "throw-closed" = "ok";
  closeId = "";
  pickupChanges = 1;

  prepare(sql: string): Bound & {
    bind: (...args: unknown[]) => Bound;
    first: () => Promise<unknown>;
    all: () => Promise<{ results: unknown[] }>;
  } {
    const statement = {
      sql,
      args: [] as unknown[],
      bind(...args: unknown[]) {
        statement.args = args;
        return statement;
      },
      first: () => this.first(sql, statement.args),
      run: () => this.run(sql, statement.args),
      all: () => this.all(sql, statement.args),
    };
    return statement;
  }

  async batch(statements: Bound[]): Promise<void> {
    const snap = this.snapshot();
    try {
      if (this.batchMode === "throw" || this.batchMode === "throw-closed") {
        throw new Error("batch");
      }
      for (const statement of statements) {
        await statement.run();
        if (this.batchMode === "throw-after-identity" && statement.sql.includes("INSERT INTO identities")) {
          throw new Error("batch");
        }
      }
    } catch (error) {
      if (this.batchMode !== "throw-after-identity") {
        this.restore(snap);
      }
      if (this.batchMode === "throw-closed") {
        const row = this.requests.find((item) => item.id === this.closeId);
        if (row) {
          row.status = "declined";
        }
      }
      throw error;
    }
  }

  private snapshot() {
    return {
      identities: structuredClone(this.identities),
      requests: structuredClone(this.requests),
      devices: structuredClone(this.devices),
      meta: structuredClone(this.meta),
      sessions: structuredClone(this.sessions),
    };
  }

  private restore(snap: ReturnType<MemoryDb["snapshot"]>) {
    this.identities = snap.identities;
    this.requests = snap.requests;
    this.devices = snap.devices;
    this.meta = snap.meta;
    this.sessions = snap.sessions;
  }

  private async first(sql: string, args: unknown[]): Promise<unknown> {
    if (sql.includes("FROM identities WHERE google_sub")) {
      return this.takeSub(args);
    }
    if (sql.includes("FROM identities WHERE person_id")) {
      const row = this.identities.find((item) => item.person_id === args[0] && item.family_id === args[1]);
      return row ? { person_id: row.person_id } : null;
    }
    if (sql.includes("COUNT(*) AS n FROM join_requests WHERE google_sub")) {
      return {
        n: this.requests.filter(
          (item) => item.google_sub === args[0] && item.family_id === args[1] && item.created_at >= String(args[2]),
        ).length,
      };
    }
    if (sql.startsWith("SELECT id FROM join_requests")) {
      const row = this.requests.find(
        (item) => item.google_sub === args[0] && item.family_id === args[1] && item.status === "pending",
      );
      return row ? { id: row.id } : null;
    }
    if (sql.includes("COUNT(*) AS n FROM join_requests WHERE family_id")) {
      return { n: this.requests.filter((item) => item.family_id === args[0] && item.status === "pending").length };
    }
    if (sql.includes("pickup_token FROM join_requests")) {
      const row = this.requests.find((item) => item.id === args[0] && item.family_id === args[1]);
      return row ? { ...row } : null;
    }
    if (sql.includes("COUNT(*) AS n FROM sessions")) {
      return { n: 0 };
    }
    if (sql.includes("COUNT(*) AS n FROM devices")) {
      return { n: this.devices.filter((item) => item.person_id === args[0] && item.revoked === 0).length };
    }
    if (sql.includes("revoked FROM devices")) {
      const row = this.devices.find((item) => item.device_id === args[0]);
      return row ? { person_id: row.person_id, revoked: row.revoked } : null;
    }
    if (sql.includes("FROM meta WHERE key")) {
      const row = this.meta.find((item) => item.key === args[0]);
      return row ? { value: row.value } : null;
    }
    throw new Error(`first: ${sql}`);
  }

  private takeSub(args: unknown[]): { person_id: string } | null {
    const mode = this.subPlan.shift() ?? "lookup";
    if (mode === "empty") {
      return null;
    }
    if (mode === "other") {
      return { person_id: "Held4" };
    }
    const row = this.identities.find((item) => item.google_sub === args[0] && item.family_id === args[1]);
    return row ? { person_id: row.person_id } : null;
  }

  private async all(sql: string, args: unknown[]): Promise<{ results: unknown[] }> {
    if (sql.includes("display_hint")) {
      const results = this.requests
        .filter((item) => item.family_id === args[0] && item.status === "pending")
        .sort((left, right) => left.created_at.localeCompare(right.created_at))
        .map((item) => ({
          id: item.id,
          person_id: item.person_id,
          display_hint: item.display_hint,
          created_at: item.created_at,
        }));
      return { results };
    }
    throw new Error(`all: ${sql}`);
  }

  private async run(sql: string, args: unknown[]): Promise<{ meta: { changes: number } }> {
    if (sql.includes("status = 'expired', decided_at")) {
      for (const row of this.requests) {
        if (row.google_sub === args[1] && row.family_id === args[2] && row.status === "pending") {
          row.status = "expired";
          row.decided_at = String(args[0]);
        }
      }
      return { meta: { changes: 1 } };
    }
    if (sql.includes("status = 'expired' WHERE")) {
      const now = String(args[1]);
      for (const row of this.requests) {
        if (row.family_id === args[0] && row.status === "pending" && row.expires_at <= now) {
          row.status = "expired";
        }
      }
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("INSERT INTO join_requests")) {
      this.requests.push({
        id: String(args[0]),
        google_sub: String(args[1]),
        family_id: String(args[2]),
        person_id: String(args[3]),
        device_id: String(args[4]),
        device_key_hash: String(args[5]),
        display_hint: String(args[6]),
        status: "pending",
        created_at: String(args[7]),
        expires_at: String(args[8]),
        decided_at: null,
        pickup_token: null,
      });
      return { meta: { changes: 1 } };
    }
    if (sql.includes("status = 'declined'")) {
      const row = this.requests.find((item) => item.id === args[1] && item.status === "pending");
      if (row) {
        row.status = "declined";
        row.decided_at = String(args[0]);
        row.pickup_token = null;
      }
      return { meta: { changes: row ? 1 : 0 } };
    }
    if (sql.includes("status = 'approved'")) {
      const row = this.requests.find((item) => item.id === args[2] && item.status === "pending");
      if (row) {
        row.status = "approved";
        row.decided_at = String(args[0]);
        row.pickup_token = String(args[1]);
      }
      return { meta: { changes: 1 } };
    }
    if (sql.includes("AND pickup_token = ?")) {
      const row = this.requests.find((item) => item.id === args[0] && item.pickup_token === args[1]);
      if (row && this.pickupChanges === 1) {
        row.pickup_token = null;
      }
      return { meta: { changes: this.pickupChanges } };
    }
    if (sql.includes("SET pickup_token = NULL WHERE id = ?")) {
      const row = this.requests.find((item) => item.id === args[0]);
      if (row) {
        row.pickup_token = null;
      }
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("INSERT INTO identities")) {
      const sub = String(args[0]);
      const family = String(args[1]);
      const person = String(args[2]);
      const exists = this.identities.some(
        (item) => item.google_sub === sub || (item.person_id === person && item.family_id === family),
      );
      if (exists) {
        throw new Error("UNIQUE constraint failed: identities");
      }
      this.identities.push({ google_sub: sub, family_id: family, person_id: person, created_at: String(args[3]) });
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("INSERT INTO devices")) {
      const deviceId = String(args[0]);
      const person = String(args[1]);
      const exists = this.devices.some((item) => item.device_id === deviceId);
      if (!exists) {
        this.devices.push({ device_id: deviceId, person_id: person, joined_at: String(args[2]), revoked: 0 });
      }
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("INSERT INTO meta")) {
      const key = String(args[0]);
      if (!this.meta.some((item) => item.key === key)) {
        this.meta.push({ key, value: String(args[1]) });
      }
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("INSERT INTO sessions")) {
      this.sessions.push({ token_hash: String(args[0]), device_id: String(args[1]), person_id: String(args[2]) });
      return { meta: { changes: 1 } };
    }
    throw new Error(`run: ${sql}`);
  }
}

function testEnv(db: MemoryDb): Env {
  return {
    DB: db as unknown as D1Database,
    ADMIN_TOKEN: "admin",
    FAMILY_TOKEN_HASH: "hash",
    GOOGLE_LOGIN: "on",
    GOOGLE_CLIENT_ID,
    FAMILY_JOIN: "off",
  };
}

function iso(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function seed(db: MemoryDb, keyHash: string, patch: Partial<RequestRow> & { id: string }): RequestRow {
  const row: RequestRow = {
    id: patch.id,
    google_sub: patch.google_sub ?? "sub-lina",
    family_id: FAMILY_ROW_ID,
    person_id: patch.person_id ?? "Held2",
    device_id: patch.device_id ?? DEV,
    device_key_hash: patch.device_key_hash ?? keyHash,
    display_hint: patch.display_hint ?? "Lina",
    status: patch.status ?? "pending",
    created_at: patch.created_at ?? iso(0),
    expires_at: patch.expires_at ?? iso(60_000),
    decided_at: patch.decided_at ?? null,
    pickup_token: patch.pickup_token ?? null,
  };
  db.requests.push(row);
  return row;
}

function pollReq(id: string, deviceId = DEV, deviceKey = KEY): { req: Request; url: URL } {
  const url = new URL(`http://127.0.0.1/v1/identity/request/${id}`);
  url.searchParams.set("deviceId", deviceId);
  return { req: new Request(url.toString(), { headers: { "X-Device-Key": deviceKey } }), url };
}

function callPoll(env: Env, id: string, deviceId = DEV, deviceKey = KEY): Promise<Response> {
  const { req, url } = pollReq(id, deviceId, deviceKey);
  return pollJoinRequest(req, url, env, id);
}

async function jsonOf(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

describe("join-request (node)", () => {
  let certs: Awaited<ReturnType<typeof installGoogleCerts>>;
  let keyHash = "";
  let db: MemoryDb;

  beforeAll(async () => {
    const subtle = crypto.subtle as unknown as { timingSafeEqual?: (left: Uint8Array, right: Uint8Array) => boolean };
    if (typeof subtle.timingSafeEqual !== "function") {
      subtle.timingSafeEqual = (left, right) => {
        if (left.byteLength !== right.byteLength) {
          return false;
        }
        let diff = 0;
        for (let index = 0; index < left.byteLength; index += 1) {
          diff |= (left[index] ?? 0) ^ (right[index] ?? 0);
        }
        return diff === 0;
      };
    }
    certs = await installGoogleCerts();
    keyHash = bytesToHex(await sha256Bytes(KEY));
  });

  afterAll(() => {
    certs.restore();
  });

  beforeEach(() => {
    resetGoogleCertCache();
    db = new MemoryDb();
  });

  it("speichert einen leeren Hinweis, wenn der Vorname fehlt", async () => {
    const env = testEnv(db);
    const token = await certs.token({ sub: "sub-leer" });
    const response = await handleRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({ idToken: token, deviceId: DEV, deviceKey: KEY, personId: "Held2" }),
      }),
      env,
    );
    expect(response.status).toBe(202);
    const body = await jsonOf(response);
    expect(body.status).toBe("pending");
    expect(typeof body.requestId).toBe("string");
    expect(db.requests).toHaveLength(1);
    expect(db.requests[0]?.display_hint).toBe("");
    expect(db.requests[0]?.google_sub).toBe("sub-leer");
    expect(db.devices).toHaveLength(0);
    expect(db.sessions).toHaveLength(0);
    expect(JSON.stringify(body)).not.toContain("@");
  });

  it("übernimmt einen Vornamen und verwirft eine Mail", async () => {
    const env = testEnv(db);
    const named = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({
          idToken: await certs.token({ sub: "sub-name", given_name: "Lina" }),
          deviceId: DEV,
          deviceKey: KEY,
          personId: "Held3",
        }),
      }),
      env,
    );
    expect(named.status).toBe(202);
    expect(db.requests[0]?.display_hint).toBe("Lina");
    db.requests.length = 0;
    const mailed = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({
          idToken: await certs.token({ sub: "sub-mail", given_name: "held2@example.com" }),
          deviceId: DEV_2,
          deviceKey: KEY,
          personId: "Held4",
        }),
      }),
      env,
    );
    expect(mailed.status).toBe(202);
    expect(db.requests[0]?.display_hint).toBe("");
  });

  it("lehnt ungültige Körper, unbekannte Personen und Google ab", async () => {
    const env = testEnv(db);
    const huge = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        headers: { "content-length": String(MAX_REQUEST_BYTES + 1) },
        body: "{}",
      }),
      env,
    );
    expect(huge.status).toBe(413);
    expect(await jsonOf(huge)).toEqual({ code: "payload_too_large" });
    const broken = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", { method: "POST", body: "x" }),
      env,
    );
    expect(await jsonOf(broken)).toEqual({ code: "invalid_json" });
    const array = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", { method: "POST", body: "[]" }),
      env,
    );
    expect(array.status).toBe(400);
    const extra = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({ idToken: "a", deviceId: DEV, deviceKey: KEY, personId: "Held2", extra: 1 }),
      }),
      env,
    );
    expect(extra.status).toBe(400);
    const shortKey = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({ idToken: "a", deviceId: DEV, deviceKey: "kurz", personId: "Held2" }),
      }),
      env,
    );
    expect(shortKey.status).toBe(400);
    const otto = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({
          idToken: await certs.token({ sub: "sub-otto" }),
          deviceId: DEV,
          deviceKey: KEY,
          personId: "Otto!",
        }),
      }),
      env,
    );
    expect(await jsonOf(otto)).toEqual({ code: "invalid_event" });
    const rejected = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({ idToken: "a.b.c", deviceId: DEV, deviceKey: KEY, personId: "Held2" }),
      }),
      env,
    );
    expect(rejected.status).toBe(401);
    expect(await jsonOf(rejected)).toEqual({ code: "google_rejected" });
  });

  it("schickt ein bekanntes Konto zur Anmeldung und verweigert Held1 und eine vergebene Person", async () => {
    const env = testEnv(db);
    db.identities.push({ google_sub: "sub-bekannt", family_id: FAMILY_ROW_ID, person_id: "Held2", created_at: iso(0) });
    const known = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({
          idToken: await certs.token({ sub: "sub-bekannt" }),
          deviceId: DEV,
          deviceKey: KEY,
          personId: "Held3",
        }),
      }),
      env,
    );
    expect(known.status).toBe(200);
    expect(await jsonOf(known)).toEqual({ status: "known" });
    expect(db.requests).toHaveLength(0);

    db.identities.length = 0;
    const held1 = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({
          idToken: await certs.token({ sub: "sub-held1" }),
          deviceId: DEV,
          deviceKey: KEY,
          personId: "Held1",
        }),
      }),
      env,
    );
    expect(held1.status).toBe(409);
    expect(await jsonOf(held1)).toEqual({ code: "person_taken" });

    db.identities.push({ google_sub: "sub-andere", family_id: FAMILY_ROW_ID, person_id: "Held2", created_at: iso(0) });
    const taken = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({
          idToken: await certs.token({ sub: "sub-neu" }),
          deviceId: DEV,
          deviceKey: KEY,
          personId: "Held2",
        }),
      }),
      env,
    );
    expect(taken.status).toBe(409);
    expect(db.requests).toHaveLength(0);
  });

  it("begrenzt Anträge je Tag und offene Anträge, ersetzt den eigenen offenen Antrag", async () => {
    const env = testEnv(db);
    for (let index = 0; index < 10; index += 1) {
      seed(db, keyHash, { id: `01ARZ3NDEKTSV4RRFFQ69G5FA${index.toString(16).toUpperCase()}`, google_sub: "sub-tag" });
    }
    const daily = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({
          idToken: await certs.token({ sub: "sub-tag" }),
          deviceId: DEV,
          deviceKey: KEY,
          personId: "Held2",
        }),
      }),
      env,
    );
    expect(daily.status).toBe(429);

    db.requests.length = 0;
    for (let index = 0; index < 5; index += 1) {
      seed(db, keyHash, {
        id: `01ARZ3NDEKTSV4RRFFQ69G5FB${index}`,
        google_sub: `sub-offen-${index}`,
      });
    }
    const open = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({
          idToken: await certs.token({ sub: "sub-neu" }),
          deviceId: DEV,
          deviceKey: KEY,
          personId: "Held2",
        }),
      }),
      env,
    );
    expect(open.status).toBe(429);
    expect(await jsonOf(open)).toEqual({ code: "too_many_requests" });

    seed(db, keyHash, { id: REQ, google_sub: "sub-neu" });
    const replaced = await createJoinRequest(
      new Request("http://127.0.0.1/v1/identity/request", {
        method: "POST",
        body: JSON.stringify({
          idToken: await certs.token({ sub: "sub-neu", given_name: "Lina" }),
          deviceId: DEV_2,
          deviceKey: KEY,
          personId: "Held3",
        }),
      }),
      env,
    );
    expect(replaced.status).toBe(202);
    expect(db.requests.find((item) => item.id === REQ)?.status).toBe("expired");
    expect(db.requests.filter((item) => item.status === "pending" && item.google_sub === "sub-neu")).toHaveLength(1);
  });

  it("leere Poll-Id und eine Id mit Schrägstrich liefern 404", async () => {
    const env = testEnv(db);
    const empty = await handleRequest(new Request("http://127.0.0.1/v1/identity/request/"), env);
    expect(empty.status).toBe(404);
    expect(await jsonOf(empty)).toEqual({ code: "not_found" });
    const slash = await handleRequest(new Request("http://127.0.0.1/v1/identity/request/abc/def"), env);
    expect(slash.status).toBe(404);
    expect(await jsonOf(slash)).toEqual({ code: "not_found" });
  });

  it("pollt Status, verweigert das falsche Gerät und gibt die Sitzung genau einmal", async () => {
    const env = testEnv(db);
    expect((await callPoll(env, "kurz")).status).toBe(400);
    expect((await callPoll(env, REQ, "kurz", KEY)).status).toBe(400);
    expect((await callPoll(env, REQ, DEV, "kurz")).status).toBe(400);
    expect((await callPoll(env, REQ)).status).toBe(404);

    seed(db, keyHash, { id: REQ, status: "pending" });
    const pending = await handleRequest(pollReq(REQ).req, env);
    expect(pending.status).toBe(200);
    expect(await jsonOf(pending)).toEqual({ status: "pending" });

    db.requests[0]!.status = "declined";
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "declined" });
    db.requests[0]!.status = "expired";
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "expired" });
    db.requests[0]!.status = "closed";
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "closed" });

    db.requests[0]!.status = "pending";
    db.requests[0]!.expires_at = iso(-1000);
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "expired" });

    db.requests[0]!.status = "approved";
    db.requests[0]!.expires_at = iso(60_000);
    db.requests[0]!.decided_at = iso(0);
    db.requests[0]!.pickup_token = null;
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "approved" });
    db.requests[0]!.pickup_token = "";
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "approved" });
    db.requests[0]!.pickup_token = "geheim";
    db.requests[0]!.decided_at = null;
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "approved" });
    db.requests[0]!.decided_at = "gestern";
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "approved" });
    expect(db.requests[0]!.pickup_token).toBeNull();

    db.requests[0]!.pickup_token = "A";
    db.requests[0]!.decided_at = iso(-11 * 60 * 1000);
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "approved" });

    db.requests[0]!.status = "approved";
    db.requests[0]!.pickup_token = "!!!";
    db.requests[0]!.decided_at = iso(0);
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "approved" });
    expect(db.requests[0]!.pickup_token).toBeNull();

    db.requests[0]!.status = "approved";
    db.requests[0]!.pickup_token = "A";
    db.requests[0]!.decided_at = iso(0);
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "approved" });
    expect(db.requests[0]!.pickup_token).toBeNull();

    db.requests[0]!.pickup_token = "AAAAAAAAAAAAAAAAAAAAAAAA";
    db.requests[0]!.decided_at = iso(0);
    expect(await jsonOf(await callPoll(env, REQ))).toEqual({ status: "approved" });

    expect((await callPoll(env, REQ, DEV_2, KEY)).status).toBe(403);
    db.requests[0]!.status = "approved";
    expect((await callPoll(env, REQ, DEV, OTHER_KEY)).status).toBe(403);
  });

  it("gibt frei, holt die Sitzung einmal ab und lässt den zweiten Abruf leer", async () => {
    const env = testEnv(db);
    seed(db, keyHash, { id: REQ });
    const approved = await decideJoinRequest(
      new Request("http://127.0.0.1/v1/admin/requests/decide", {
        method: "POST",
        body: JSON.stringify({ id: REQ, decision: "approve" }),
      }),
      env,
    );
    expect(approved.status).toBe(200);
    expect(await jsonOf(approved)).toEqual({ id: REQ, status: "approved" });
    expect(db.identities).toHaveLength(1);
    expect(db.devices).toHaveLength(1);
    expect(db.sessions).toHaveLength(1);
    expect(db.meta.some((item) => item.key === `device_key:${DEV}` && item.value === keyHash)).toBe(true);

    const first = await jsonOf(await callPoll(env, REQ));
    expect(first.status).toBe("approved");
    expect(first.personId).toBe("Held2");
    expect(typeof first.sessionToken).toBe("string");
    expect((first.sessionToken as string).length).toBeGreaterThan(0);
    const second = await jsonOf(await callPoll(env, REQ));
    expect(second).toEqual({ status: "approved" });
  });

  it("meldet approved ohne Sitzung, wenn das Abholen nicht genau eine Zeile leert", async () => {
    const env = testEnv(db);
    seed(db, keyHash, { id: REQ });
    expect((await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env)).status).toBe(200);
    db.pickupChanges = 0;
    const body = await jsonOf(await callPoll(env, REQ));
    expect(body).toEqual({ status: "approved" });
    expect(body.sessionToken).toBeUndefined();
  });

  it("listet nur offene Anträge und entscheidet über die Admin-Routen", async () => {
    const env = testEnv(db);
    seed(db, keyHash, { id: REQ, display_hint: "Lina", created_at: iso(-2000) });
    seed(db, keyHash, { id: "01ARZ3NDEKTSV4RRFFQ69G5FA9", expires_at: iso(-1000), google_sub: "sub-alt" });
    const listed = await handleRequest(
      new Request("http://127.0.0.1/v1/admin/requests", { headers: { Authorization: "Bearer admin" } }),
      env,
    );
    expect(listed.status).toBe(200);
    const listBody = await jsonOf(listed);
    const requests = listBody.requests as { id: string; displayHint: string; personId: string }[];
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ id: REQ, personId: "Held2", displayHint: "Lina" });
    expect(JSON.stringify(listBody)).not.toContain("google_sub");
    expect(JSON.stringify(listBody)).not.toContain("@");

    const declined = await handleRequest(
      new Request("http://127.0.0.1/v1/admin/requests/decide", {
        method: "POST",
        headers: { Authorization: "Bearer admin" },
        body: JSON.stringify({ id: REQ, decision: "decline" }),
      }),
      env,
    );
    expect(declined.status).toBe(200);
    expect(await jsonOf(declined)).toEqual({ id: REQ, status: "declined" });
    expect(db.requests.find((item) => item.id === REQ)?.status).toBe("declined");
  });

  it("lehnt eine ungültige Entscheidung und einen geschlossenen Antrag ab", async () => {
    const env = testEnv(db);
    const huge = await decideJoinRequest(
      new Request("http://127.0.0.1/v1/admin/requests/decide", {
        method: "POST",
        headers: { "content-length": String(MAX_REQUEST_BYTES + 1) },
        body: "{}",
      }),
      env,
    );
    expect(huge.status).toBe(413);
    const bad = await decideJoinRequest(jsonRequest({ id: "kurz", decision: "approve" }), env);
    expect(bad.status).toBe(400);
    const missing = await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env);
    expect(missing.status).toBe(404);
    seed(db, keyHash, { id: REQ, status: "declined" });
    const closed = await decideJoinRequest(jsonRequest({ id: REQ, decision: "decline" }), env);
    expect(closed.status).toBe(404);
  });

  it("lässt den Antrag offen, wenn Person, Gerät oder Limit die Freigabe stoppen", async () => {
    const env = testEnv(db);
    seed(db, keyHash, { id: REQ, person_id: "Held1" });
    expect((await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env)).status).toBe(409);
    expect(db.requests[0]?.status).toBe("pending");

    db.requests[0]!.person_id = "Held2";
    db.identities.push({ google_sub: "sub-andere", family_id: FAMILY_ROW_ID, person_id: "Held2", created_at: iso(0) });
    expect(await jsonOf(await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env))).toEqual({
      code: "person_taken",
    });

    db.identities.length = 0;
    db.identities.push({ google_sub: "sub-lina", family_id: FAMILY_ROW_ID, person_id: "Held3", created_at: iso(0) });
    expect((await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env)).status).toBe(409);
    expect(db.requests[0]?.status).toBe("pending");

    db.identities.length = 0;
    db.devices.push({ device_id: DEV, person_id: "Held2", joined_at: iso(0), revoked: 1 });
    expect(await jsonOf(await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env))).toEqual({
      code: "forbidden",
    });

    db.devices[0]!.revoked = 0;
    db.devices[0]!.person_id = "Held4";
    expect(await jsonOf(await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env))).toEqual({
      code: "person_mismatch",
    });

    db.devices.length = 0;
    for (let index = 0; index < 4; index += 1) {
      db.devices.push({
        device_id: `01ARZ3NDEKTSV4RRFFQ69G5FB${index}`,
        person_id: "Held2",
        joined_at: iso(0),
        revoked: 0,
      });
    }
    expect(await jsonOf(await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env))).toEqual({
      id: REQ,
      status: "approved",
    });
    expect(db.requests[0]?.status).toBe("approved");
    expect(db.sessions).toHaveLength(1);
  });

  it("gibt frei, wenn das Gerät der Person schon gehört", async () => {
    const env = testEnv(db);
    seed(db, keyHash, { id: REQ });
    db.devices.push({ device_id: DEV, person_id: "Held2", joined_at: iso(0), revoked: 0 });
    expect((await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env)).status).toBe(200);
    expect(db.devices).toHaveLength(1);
    expect(db.requests[0]?.status).toBe("approved");
  });

  it("rollt eine geplatzte Freigabe auf person_taken oder conflict zurück", async () => {
    const env = testEnv(db);
    seed(db, keyHash, { id: REQ });
    db.batchMode = "throw-after-identity";
    expect(await jsonOf(await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env))).toEqual({
      code: "person_taken",
    });
    expect(db.requests[0]?.status).toBe("pending");
    expect(db.identities).toHaveLength(1);

    db.identities.length = 0;
    db.batchMode = "throw";
    expect(await jsonOf(await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env))).toEqual({
      code: "conflict",
    });
    expect(db.identities).toHaveLength(0);
    expect(db.requests[0]?.status).toBe("pending");

    db.batchMode = "throw-closed";
    db.closeId = REQ;
    expect(await jsonOf(await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env))).toEqual({
      code: "person_taken",
    });
    expect(db.requests[0]?.status).toBe("declined");
  });

  it("lehnt ab, wenn die geschriebene Identität nicht zur Person passt", async () => {
    const env = testEnv(db);
    seed(db, keyHash, { id: REQ });
    db.subPlan = ["lookup", "empty"];
    expect(await jsonOf(await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env))).toEqual({
      code: "person_taken",
    });

    db.requests[0]!.status = "pending";
    db.identities.length = 0;
    db.subPlan = ["lookup", "other"];
    expect((await decideJoinRequest(jsonRequest({ id: REQ, decision: "approve" }), env)).status).toBe(409);
  });
});

function jsonRequest(body: unknown): Request {
  return new Request("http://127.0.0.1/v1/admin/requests/decide", {
    method: "POST",
    body: JSON.stringify(body),
  });
}
