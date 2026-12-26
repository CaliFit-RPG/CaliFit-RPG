import { env } from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetGoogleCertCache } from "../src/google";
import worker from "../src/index";
import type { Env } from "../src/types";

const testEnv = env as unknown as Env & { MIGRATION_0004: string };
const FAMILY = "family-fixture";
const ADMIN = "admin-fixture";
const CLIENT = "califit-test.apps.googleusercontent.com";
const CERTS = "https://www.googleapis.com/oauth2/v3/certs";
const KEY = "device-key-request-fixture-32b!!";
const SUB = "google-sub-lina";
const EMAIL = "lina@example.com";

let privateKey: CryptoKey;
let publicJwk: JsonWebKey & { kid: string; alg: string; use: string };
let realFetch: typeof fetch;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  privateKey = pair.privateKey;
  publicJwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey & { kid: string; alg: string; use: string };
  publicJwk.kid = "request-key";
  publicJwk.alg = "RS256";
  publicJwk.use = "sig";
  realFetch = globalThis.fetch;
});

beforeEach(async () => {
  testEnv.GOOGLE_LOGIN = "on";
  testEnv.GOOGLE_CLIENT_ID = CLIENT;
  testEnv.FAMILY_JOIN = "on";
  resetGoogleCertCache();
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url === CERTS) {
      return new Response(JSON.stringify({ keys: [publicJwk] }), {
        status: 200,
        headers: { "cache-control": "public, max-age=600" },
      });
    }
    return realFetch(input, init);
  };
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM events"),
    testEnv.DB.prepare("DELETE FROM devices"),
    testEnv.DB.prepare("DELETE FROM profiles"),
    testEnv.DB.prepare("DELETE FROM family"),
    testEnv.DB.prepare("DELETE FROM meta"),
    testEnv.DB.prepare("DELETE FROM identities"),
    testEnv.DB.prepare("DELETE FROM sessions"),
    testEnv.DB.prepare("DELETE FROM join_requests"),
  ]);
});

afterEach(() => {
  globalThis.fetch = realFetch;
  resetGoogleCertCache();
  testEnv.GOOGLE_LOGIN = "off";
});

describe("Beitritt mit Freigabe", () => {
  it("legt einen Antrag an, ohne Gerät, Sitzung oder Zugriff", async () => {
    const before = await counts();
    const created = await ask("Held2", SUB, "Lina", device(1), KEY);
    expect(created.status).toBe(202);
    expect(created.json).toEqual({ requestId: expect.any(String), status: "pending" });
    expect(secretFree(created.json)).toBe(true);
    const id = requestId(created.json);
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(await counts()).toEqual(before);
    expect((await call("GET", "/v1/events?since=0&limit=10", null)).status).toBe(401);
    const pending = await poll(id, device(1), KEY);
    expect(pending.status).toBe(200);
    expect(pending.json).toEqual({ status: "pending" });
    const listed = await call("GET", "/v1/admin/requests", ADMIN);
    expect(listed.status).toBe(200);
    expect(listed.json).toEqual({
      requests: [{ id, personId: "Held2", displayHint: "Lina", createdAt: expect.any(String) }],
    });
    expect(secretFree(listed.json)).toBe(true);
    expect(JSON.stringify(listed.json)).not.toContain(SUB);
  });

  it("gibt frei, liefert die Sitzung genau einmal und lehnt danach den Roh-Token ab", async () => {
    const created = await ask("Held2", SUB, "Lina", device(1), KEY);
    const id = requestId(created.json);
    const decided = await call("POST", "/v1/admin/requests/decide", ADMIN, { id, decision: "approve" });
    expect(decided.status).toBe(200);
    expect(decided.json).toEqual({ id, status: "approved" });
    expect(JSON.stringify(decided.json)).not.toContain(SUB);
    const first = await poll(id, device(1), KEY);
    expect(first.status).toBe(200);
    const token = sessionOf(first.json);
    expect(first.json).toMatchObject({ status: "approved", personId: "Held2" });
    expect(secretFree(first.json)).toBe(true);
    const second = await poll(id, device(1), KEY);
    expect(second.json).toEqual({ status: "approved" });
    const posted = await call(
      "POST",
      "/v1/events",
      token,
      { events: [event(device(1), "Held2")] },
      { "CaliFit-Epoch": "0", "CaliFit-App": "0.8.0" },
    );
    expect(posted.status).toBe(200);
    const identity = await testEnv.DB.prepare("SELECT person_id FROM identities WHERE google_sub = ?").bind(SUB).first<{ person_id: string }>();
    expect(identity?.person_id).toBe("Held2");
    const stored = await testEnv.DB.prepare("SELECT person_id, revoked FROM devices WHERE device_id = ?")
      .bind(device(1))
      .first<{ person_id: string; revoked: number }>();
    expect(stored).toEqual({ person_id: "Held2", revoked: 0 });
  });

  it("lehnt ab und meldet das dem wartenden Gerät", async () => {
    const created = await ask("Held3", "google-sub-held3", "Held3", device(2), KEY);
    const id = requestId(created.json);
    const decided = await call("POST", "/v1/admin/requests/decide", ADMIN, { id, decision: "decline" });
    expect(decided.json).toEqual({ id, status: "declined" });
    expect((await poll(id, device(2), KEY)).json).toEqual({ status: "declined" });
    expect((await call("GET", "/v1/admin/requests", ADMIN)).json).toEqual({ requests: [] });
    const identity = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM identities").first<{ n: number }>();
    expect(Number(identity?.n)).toBe(0);
  });

  it("behandelt abgelaufene Anträge als abgelaufen", async () => {
    const created = await ask("Held4", "google-sub-jon", "Jon", device(3), KEY);
    const id = requestId(created.json);
    await testEnv.DB.prepare("UPDATE join_requests SET expires_at = ? WHERE id = ?").bind("2000-01-01T00:00:00.000Z", id).run();
    expect((await poll(id, device(3), KEY)).json).toEqual({ status: "expired" });
    expect((await call("GET", "/v1/admin/requests", ADMIN)).json).toEqual({ requests: [] });
    expect((await call("POST", "/v1/admin/requests/decide", ADMIN, { id, decision: "approve" })).status).toBe(404);
  });

  it("verweigert eine vergebene Person, Held1 und ein volles Gerätelimit, der Antrag bleibt offen", async () => {
    expect((await ask("Held1", SUB, "Held1", device(1), KEY)).status).toBe(409);
    await testEnv.DB.prepare(
      "INSERT INTO identities (google_sub, family_id, person_id, created_at) VALUES (?, 'family', 'Held2', '2026-11-29T00:00:00.000Z')",
    )
      .bind("google-sub-taken")
      .run();
    const taken = await ask("Held2", SUB, "Lina", device(1), KEY);
    expect(taken.status).toBe(409);
    expect((taken.json as { code: string }).code).toBe("person_taken");
    await testEnv.DB.prepare("DELETE FROM identities").run();
    const created = await ask("Held3", "google-sub-held3", "Held3", device(4), KEY);
    const id = requestId(created.json);
    await testEnv.DB.prepare(
      "INSERT INTO identities (google_sub, family_id, person_id, created_at) VALUES (?, 'family', 'Held3', '2026-11-29T00:00:00.000Z')",
    )
      .bind("google-sub-other")
      .run();
    const raced = await call("POST", "/v1/admin/requests/decide", ADMIN, { id, decision: "approve" });
    expect(raced.status).toBe(409);
    expect((raced.json as { code: string }).code).toBe("person_taken");
    const still = await testEnv.DB.prepare("SELECT status FROM join_requests WHERE id = ?").bind(id).first<{ status: string }>();
    expect(still?.status).toBe("pending");
    await testEnv.DB.prepare("DELETE FROM identities").run();
    await testEnv.DB.prepare("DELETE FROM join_requests").run();
    for (let index = 0; index < 4; index += 1) {
      await testEnv.DB.prepare(
        "INSERT INTO devices (device_id, person_id, joined_at, revoked) VALUES (?, 'Held2', '2026-11-29T00:00:00.000Z', 0)",
      )
        .bind(device(10 + index))
        .run();
    }
    const full = await ask("Held2", SUB, "Lina", device(1), KEY);
    const fullId = requestId(full.json);
    const limited = await call("POST", "/v1/admin/requests/decide", ADMIN, { id: fullId, decision: "approve" });
    expect(limited.status).toBe(200);
    expect((limited.json as { status: string }).status).toBe("approved");
    const open = await testEnv.DB.prepare("SELECT status FROM join_requests WHERE id = ?").bind(fullId).first<{ status: string }>();
    expect(open?.status).toBe("approved");
    const linked = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM identities").first<{ n: number }>();
    expect(Number(linked?.n)).toBe(1);
  });

  it("begrenzt offene Anträge und Anträge je Konto und Tag", async () => {
    for (let index = 0; index < 5; index += 1) {
      const created = await ask("Held2", `google-sub-${index}`, "Kind", device(index + 1), KEY);
      expect(created.status).toBe(202);
    }
    const blocked = await ask("Held3", "google-sub-extra", "Kind", device(9), KEY);
    expect(blocked.status).toBe(429);
    expect((blocked.json as { code: string }).code).toBe("too_many_requests");
    await testEnv.DB.prepare("DELETE FROM join_requests").run();
    let last = "";
    for (let index = 0; index < 10; index += 1) {
      const created = await ask("Held2", SUB, "Lina", device(1), KEY);
      expect(created.status).toBe(202);
      last = requestId(created.json);
    }
    const again = await ask("Held2", SUB, "Lina", device(1), KEY);
    expect(again.status).toBe(429);
    const pending = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM join_requests WHERE status = 'pending'").first<{ n: number }>();
    expect(Number(pending?.n)).toBe(1);
    expect((await poll(last, device(1), KEY)).json).toEqual({ status: "pending" });
  });

  it("schickt ein bekanntes Konto zur Anmeldung und ersetzt den offenen Antrag", async () => {
    const first = await ask("Held2", SUB, "Lina", device(1), KEY);
    const replaced = await ask("Held3", SUB, "Lina", device(2), KEY);
    expect((await poll(requestId(first.json), device(1), KEY)).json).toEqual({ status: "expired" });
    expect((await poll(requestId(replaced.json), device(2), KEY)).json).toEqual({ status: "pending" });
    await call("POST", "/v1/admin/requests/decide", ADMIN, { id: requestId(replaced.json), decision: "approve" });
    const known = await ask("Held4", SUB, "Lina", device(3), KEY);
    expect(known.status).toBe(200);
    expect(known.json).toEqual({ status: "known" });
    const pending = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM join_requests WHERE status = 'pending'").first<{ n: number }>();
    expect(Number(pending?.n)).toBe(0);
  });

  it("verweigert den falschen Geräteschlüssel, deviceKey in der URL und Admin-Routen ohne Admin", async () => {
    const created = await ask("Held2", SUB, "Lina", device(1), KEY);
    const id = requestId(created.json);
    expect((await call("GET", `/v1/identity/request/${id}?deviceId=${encodeURIComponent(device(1))}&deviceKey=${encodeURIComponent(KEY)}`, null)).status).toBe(400);
    expect((await poll(id, device(1), "device-key-wrong-fixture-32bytes!")).status).toBe(403);
    expect((await poll(id, device(2), KEY)).status).toBe(403);
    expect((await call("GET", "/v1/admin/requests", null)).status).toBe(401);
    expect((await call("GET", "/v1/admin/requests", FAMILY)).status).toBe(401);
    expect((await call("POST", "/v1/admin/requests/decide", null, { id, decision: "approve" })).status).toBe(401);
    expect((await call("POST", "/v1/admin/requests/decide", FAMILY, { id, decision: "decline" })).status).toBe(401);
    testEnv.GOOGLE_LOGIN = "off";
    expect((await call("POST", "/v1/identity/request", null, {})).status).toBe(404);
    expect((await call("GET", "/v1/admin/requests", ADMIN)).status).toBe(404);
  });

  it("speichert keinen Mail-Namen und kürzt den Vornamen", async () => {
    const mailed = await ask("Held2", SUB, EMAIL, device(1), KEY);
    const row = await testEnv.DB.prepare("SELECT display_hint FROM join_requests WHERE id = ?")
      .bind(requestId(mailed.json))
      .first<{ display_hint: string }>();
    expect(row?.display_hint).toBe("");
    expect(JSON.stringify(mailed.json)).not.toContain("@");
    await testEnv.DB.prepare("DELETE FROM join_requests").run();
    const longName = "LinaLinaLinaLinaLinaLinaLinaLinaLinaLinaXXXX";
    const created = await ask("Held2", SUB, longName, device(1), KEY);
    const listed = await call("GET", "/v1/admin/requests", ADMIN);
    const hint = (listed.json as { requests: { displayHint: string }[] }).requests[0]?.displayHint ?? "";
    expect(Array.from(hint).length).toBe(40);
    expect(hint.startsWith("Lina")).toBe(true);
  });

  it("lässt die Zeilenzahlen der bestehenden Tabellen gleich", async () => {
    await testEnv.DB.prepare(
      "INSERT INTO devices (device_id, person_id, joined_at, revoked) VALUES (?, 'Held1', '2026-11-29T00:00:00.000Z', 0)",
    )
      .bind(device(1))
      .run();
    await testEnv.DB.prepare(
      "INSERT INTO events (id, seq, person_id, device_id, type, local_date, created_at, schema_version, body) VALUES (?, 1, 'Held1', ?, 'ExerciseLogged', '2026-11-29', '2026-11-29T00:00:00.000Z', 1, '{}')",
    )
      .bind("01ARZ3NDEKTSV4RRFFQ69G5FB1", device(1))
      .run();
    await testEnv.DB.prepare(
      "INSERT INTO profiles (person_id, rev, updated_at, device_id, data) VALUES ('Held1', 1, '2026-11-29T00:00:00.000Z', ?, '{}')",
    )
      .bind(device(1))
      .run();
    await testEnv.DB.prepare("INSERT INTO family (id, rev, data) VALUES ('family', 1, '{}')").run();
    await testEnv.DB.prepare("INSERT INTO meta (key, value) VALUES ('epoch', '0')").run();
    await testEnv.DB.prepare(
      "INSERT INTO identities (google_sub, family_id, person_id, created_at) VALUES ('google-sub-held1', 'family', 'Held1', '2026-11-29T00:00:00.000Z')",
    ).run();
    await testEnv.DB.prepare(
      "INSERT INTO sessions (token_hash, device_id, person_id, family_id, created_at, revoked, expires_at) VALUES ('aa', ?, 'Held1', 'family', '2026-11-29T00:00:00.000Z', 0, '2026-12-29T00:00:00.000Z')",
    )
      .bind(device(1))
      .run();
    const before = await counts();
    const sql = testEnv.MIGRATION_0004;
    expect(sql.toUpperCase()).not.toContain("DROP");
    expect(sql.toUpperCase()).not.toContain("ALTER");
    expect(sql.toLowerCase()).not.toContain("email");
    const executable = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    for (const statement of executable.split(";")) {
      const trimmed = statement.trim();
      if (trimmed.length > 0) {
        await testEnv.DB.prepare(trimmed).run();
      }
    }
    expect(await counts()).toEqual(before);
    const table = await testEnv.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'join_requests'",
    ).first<{ name: string }>();
    expect(table?.name).toBe("join_requests");
  });
});

function device(n: number): string {
  return `01${"ABCDEFGHJKMNPQRSTVWXYZ000000".slice(0, 22)}${String(n).padStart(2, "0")}`.slice(0, 26);
}

async function ask(personId: string, sub: string, givenName: string, deviceId: string, deviceKey: string) {
  return call("POST", "/v1/identity/request", null, {
    idToken: await token(sub, givenName),
    deviceId,
    deviceKey,
    personId,
  });
}

async function poll(id: string, deviceId: string, deviceKey: string) {
  const path = `/v1/identity/request/${id}?deviceId=${encodeURIComponent(deviceId)}`;
  return call("GET", path, null, undefined, { "X-Device-Key": deviceKey });
}

async function counts(): Promise<Record<string, number>> {
  const names = ["events", "devices", "profiles", "family", "meta", "identities", "sessions"];
  const out: Record<string, number> = {};
  for (const name of names) {
    const row = await testEnv.DB.prepare(`SELECT COUNT(*) AS n FROM ${name}`).first<{ n: number }>();
    out[name] = Number(row?.n);
  }
  return out;
}

function requestId(json: unknown): string {
  return (json as { requestId: string }).requestId;
}

function sessionOf(json: unknown): string {
  return (json as { sessionToken: string }).sessionToken;
}

function secretFree(json: unknown): boolean {
  const raw = JSON.stringify(json);
  return !raw.includes(SUB) && !raw.includes("@") && !raw.includes(EMAIL) && !raw.includes(KEY);
}

function event(deviceId: string, personId: string) {
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FB1",
    type: "ExerciseLogged",
    personId,
    deviceId,
    createdAt: "2026-11-29T08:00:00.000Z",
    localDate: "2026-11-29",
    schemaVersion: 1,
    payload: { exercise: "PUSHUP", amount: 3 },
  };
}

async function token(sub: string, givenName: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "request-key" }));
  const payload = base64Url(
    JSON.stringify({
      iss: "https://accounts.google.com",
      aud: CLIENT,
      sub,
      given_name: givenName,
      email: EMAIL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signature = await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, privateKey, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${base64Url(signature)}`;
}

function base64Url(value: string | ArrayBuffer): string {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function call(
  method: string,
  path: string,
  tokenValue: string | null,
  body?: unknown,
  extra?: Record<string, string>,
): Promise<{ status: number; json: unknown }> {
  const headers = new Headers(extra);
  if (tokenValue) {
    headers.set("Authorization", `Bearer ${tokenValue}`);
  }
  if (body !== undefined) {
    headers.set("content-type", "application/json");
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
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  return { status: response.status, json: parsed };
}
