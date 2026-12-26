import { env } from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bytesToHex, sha256Bytes } from "../src/auth";
import { EPOCH_HEADER, MIN_APP_VERSION } from "../src/constants";
import { resetGoogleCertCache } from "../src/google";
import worker from "../src/index";
import type { Env } from "../src/types";

const testEnv = env as unknown as Env & { MIGRATION_0002: string; MIGRATION_0003: string };
const FAMILY = "family-fixture";
const ADMIN = "admin-fixture";
const CLIENT = "califit-test.apps.googleusercontent.com";
const CERTS = "https://www.googleapis.com/oauth2/v3/certs";
const HELD1 = "01ADMNADMNADMNADMNADMNADMN";
const HELD2 = "01MEMBMEMBMEMBMEMBMEMBMEMB";
const HELD1_B = "01ADMNADMNADMNADMNADMNPAPB";
const HELD1_C = "01ADMNADMNADMNADMNADMNPAPC";
const HELD1_D = "01ADMNADMNADMNADMNADMNPAPD";
const HELD1_E = "01ADMNADMNADMNADMNADMNPAPE";
const HELD3 = "01H3RDH3RDH3RDH3RDH3RDH3RD";
const SUB = "google-sub-held1";
const HELD2_SUB = "google-sub-held2";
const HELD1_KEY = "device-key-held1-fixture-32bytes!!";
const HELD2_KEY = "device-key-held2-fixture-32bytes!!";
const ROTATED = "rotated-family-token-32b-minimum!";

let privateKey: CryptoKey;
let otherPrivate: CryptoKey;
let publicJwk: JsonWebKey & { kid: string; alg: string; use: string };
let otherPublic: JsonWebKey & { kid: string; alg: string; use: string };
let fetchCalls = 0;
let realFetch: typeof fetch;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  privateKey = pair.privateKey;
  publicJwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey & { kid: string; alg: string; use: string };
  publicJwk.kid = "test-key";
  publicJwk.alg = "RS256";
  publicJwk.use = "sig";
  const other = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  otherPrivate = other.privateKey;
  otherPublic = (await crypto.subtle.exportKey("jwk", other.publicKey)) as JsonWebKey & { kid: string; alg: string; use: string };
  otherPublic.kid = "other-key";
  otherPublic.alg = "RS256";
  otherPublic.use = "sig";
  realFetch = globalThis.fetch;
});

beforeEach(async () => {
  testEnv.GOOGLE_LOGIN = "on";
  testEnv.GOOGLE_CLIENT_ID = CLIENT;
  testEnv.FAMILY_JOIN = "on";
  fetchCalls = 0;
  resetGoogleCertCache();
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url === CERTS) {
      fetchCalls += 1;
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
  testEnv.FAMILY_JOIN = "on";
});

describe("Google-Anmeldung", () => {
  it("verknüpft, meldet an wie ein Join und lässt das Gerät nur mit der Session weiterlaufen", async () => {
    expect((await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY })).status).toBe(200);
    const linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(linked.status).toBe(200);
    const session = sessionOf(linked.json);
    expect(linked.json).toMatchObject({ deviceId: HELD1, personId: "Held1" });
    const again = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(again.status).toBe(200);
    const signed = await call("POST", "/v1/identity/signin", null, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1_B,
    });
    expect(signed.status).toBe(200);
    expect(signed.json).toMatchObject({ deviceId: HELD1_B, personId: "Held1" });
    expect(signed.epoch).toMatch(/^[0-9]+$/);
    const posted = await call(
      "POST",
      "/v1/events",
      session,
      { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB1", HELD1, "Held1")] },
      { "CaliFit-Epoch": "0" },
    );
    expect(posted.status).toBe(200);
    const page = await call("GET", "/v1/events?since=0&limit=10", session, undefined);
    expect(page.status).toBe(200);
    expect((page.json as { events: unknown[] }).events).toHaveLength(1);
    expect(fetchCalls).toBe(1);
    const cached = await call("POST", "/v1/identity/signin", null, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1_B,
    });
    expect(cached.status).toBe(200);
    expect(fetchCalls).toBe(1);
  });

  it("lehnt falsches aud, falsches iss, Ablauf, fremde Signatur und kaputtes JWT ab", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const now = Math.floor(Date.now() / 1000);
    const cases = [
      await token({ sub: SUB, aud: "other-client" }),
      await token({ sub: SUB, iss: "https://evil.example" }),
      await token({ sub: SUB, exp: now - 61 }),
      await token({ sub: SUB, iat: now + 120 }),
      await token({ sub: SUB }, otherPrivate),
      "not-a-jwt",
      "a.b.c",
    ];
    for (const idToken of cases) {
      const response = await call("POST", "/v1/identity/link", FAMILY, { idToken, deviceId: HELD1, deviceKey: HELD1_KEY });
      expect(response.status).toBe(401);
      expect(response.json).toEqual({ code: "google_rejected" });
    }
    const signedIn = await call("POST", "/v1/identity/signin", null, { idToken: "not-a-jwt", deviceId: HELD1_B });
    expect(signedIn.status).toBe(401);
    expect(signedIn.json).toEqual({ code: "google_rejected" });
    const skew = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB, exp: now - 30, iss: "accounts.google.com" }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(skew.status).toBe(200);
    const identities = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM identities").first<{ n: number }>();
    expect(Number(identities?.n)).toBe(1);
  });

  it("prüft das Google-Token erst nach den Geräte-Checks", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const valid = await token({ sub: SUB });
    const before = fetchCalls;
    const unknown = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: valid,
      deviceId: HELD1_B,
      deviceKey: HELD1_KEY,
    });
    expect(unknown.status).toBe(404);
    expect(unknown.json).toEqual({ code: "not_found" });
    const naked = await call("POST", "/v1/identity/link", null, {
      idToken: valid,
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(naked.status).toBe(401);
    expect(naked.json).toEqual({ code: "unauthorized" });
    const wrongKey = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: valid,
      deviceId: HELD1,
      deviceKey: HELD2_KEY,
    });
    expect(wrongKey.status).toBe(403);
    expect(wrongKey.json).toEqual({ code: "forbidden" });
    expect(fetchCalls).toBe(before);
    const rejected = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }, otherPrivate),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(rejected.status).toBe(401);
    expect(rejected.json).toEqual({ code: "google_rejected" });
    expect(fetchCalls).toBe(before + 1);
    expect(await counts()).toMatchObject({ identities: 0, sessions: 0 });
  });

  it("verknüpft eine fremde Person nicht noch einmal und legt bei unbekannter sub nichts an", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD2, personId: "Held2", deviceKey: HELD2_KEY });
    expect((await call("POST", "/v1/identity/link", FAMILY, { idToken: await token({ sub: SUB }), deviceId: HELD1, deviceKey: HELD1_KEY })).status).toBe(200);
    const clash = await call("POST", "/v1/identity/link", FAMILY, { idToken: await token({ sub: SUB }), deviceId: HELD2, deviceKey: HELD2_KEY });
    expect(clash.status).toBe(409);
    expect(clash.json).toEqual({ code: "person_mismatch" });
    const deviceClash = await call("POST", "/v1/identity/signin", null, { idToken: await token({ sub: SUB }), deviceId: HELD2 });
    expect(deviceClash.status).toBe(409);
    expect(deviceClash.json).toEqual({ code: "person_mismatch" });
    const before = await counts();
    const unknown = await call("POST", "/v1/identity/signin", null, {
      idToken: await token({ sub: "google-sub-unknown" }),
      deviceId: HELD1_B,
    });
    expect(unknown.status).toBe(404);
    expect(await counts()).toEqual(before);
  });

  it("nimmt fünf und mehr Anmeldungen desselben Accounts an", async () => {
    const ids = [HELD1, HELD1_B, HELD1_C, HELD1_D, HELD1_E, "01ADMNADMNADMNADMNADMNPAPF"];
    expect((await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY })).status).toBe(200);
    const linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(linked.status).toBe(200);
    const sessions = [sessionOf(linked.json)];
    for (const deviceId of ids.slice(1)) {
      const signed = await call("POST", "/v1/identity/signin", null, { idToken: await token({ sub: SUB }), deviceId });
      expect(signed.status).toBe(200);
      sessions.push(sessionOf(signed.json));
    }
    expect(await deviceCount("Held1")).toBe(ids.length);
    for (let index = 0; index < sessions.length; index += 1) {
      const posted = await call(
        "POST",
        "/v1/events",
        sessions[index],
        { events: [event(`01ARZ3NDEKTSV4RRFFQ69G5FC${index}`, ids[index] ?? HELD1, "Held1")] },
        { "CaliFit-Epoch": "0" },
      );
      expect(posted.status).toBe(200);
    }
  });

  it("lässt eine Session nicht für eine andere Person schreiben und beendet sie beim Widerruf", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD2, personId: "Held2" });
    const linked = await call("POST", "/v1/identity/link", FAMILY, { idToken: await token({ sub: SUB }), deviceId: HELD1, deviceKey: HELD1_KEY });
    const session = sessionOf(linked.json);
    const foreign = await call(
      "POST",
      "/v1/events",
      session,
      { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB2", HELD2, "Held2")] },
      { "CaliFit-Epoch": "0" },
    );
    expect(foreign.status).toBe(403);
    const own = await call(
      "POST",
      "/v1/events",
      FAMILY,
      { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB2", HELD2, "Held2")] },
      { "CaliFit-Epoch": "0" },
    );
    expect(own.status).toBe(200);
    expect((await call("POST", "/v1/admin/device/revoke", ADMIN, { deviceId: HELD1 })).status).toBe(200);
    const after = await call(
      "POST",
      "/v1/events",
      session,
      { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB3", HELD1, "Held1")] },
      { "CaliFit-Epoch": "0" },
    );
    expect(after.status).toBe(401);
    const row = await testEnv.DB.prepare("SELECT revoked FROM sessions WHERE device_id = ?").bind(HELD1).first<{ revoked: number }>();
    expect(Number(row?.revoked)).toBe(1);
  });

  it("antwortet 404 auf den neuen Pfaden, solange der Schalter aus ist", async () => {
    testEnv.GOOGLE_LOGIN = "off";
    expect((await call("POST", "/v1/identity/link", FAMILY, { idToken: "x", deviceId: HELD1 })).status).toBe(404);
    expect((await call("POST", "/v1/identity/signin", null, { idToken: "x", deviceId: HELD1 })).status).toBe(404);
    expect((await call("POST", "/v1/admin/identity/unlink", ADMIN, { personId: "Held1" })).status).toBe(404);
    expect((await call("POST", "/v1/admin/identity/unlink", null, { personId: "Held1" })).status).toBe(404);
  });

  it("schaltet nur den Familien-Join ab und lässt Admin-Join und Session stehen", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const linked = await call("POST", "/v1/identity/link", FAMILY, { idToken: await token({ sub: SUB }), deviceId: HELD1, deviceKey: HELD1_KEY });
    const session = sessionOf(linked.json);
    testEnv.FAMILY_JOIN = "off";
    expect((await call("POST", "/v1/join", FAMILY, { deviceId: HELD1_B, personId: "Held1" })).status).toBe(404);
    const adminJoin = await call("POST", "/v1/join", ADMIN, { deviceId: HELD1_B, personId: "Held2" });
    expect(adminJoin.status).toBe(200);
    expect(adminJoin.json).toEqual({ deviceId: HELD1_B, personId: "Held2" });
    const posted = await call(
      "POST",
      "/v1/events",
      session,
      { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB4", HELD1, "Held1")] },
      { "CaliFit-Epoch": "0" },
    );
    expect(posted.status).toBe(200);
  });

  it("akzeptiert fehlendes und nahes nbf und lehnt nbf jenseits der Toleranz ab", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const now = Math.floor(Date.now() / 1000);
    const open = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(open.status).toBe(200);
    const soon = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB, nbf: now + 30 }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(soon.status).toBe(200);
    const later = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB, nbf: now + 120 }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(later.status).toBe(401);
  });

  it("holt eine unbekannte kid einmal neu und lässt den Cache bei einem Abruffehler stehen", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    let mode: "one" | "both" | "down" = "one";
    fetchCalls = 0;
    resetGoogleCertCache();
    globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === CERTS) {
        fetchCalls += 1;
        if (mode === "down") {
          return new Response("down", { status: 500 });
        }
        const keys = mode === "both" ? [publicJwk, otherPublic] : [publicJwk];
        return new Response(JSON.stringify({ keys }), {
          status: 200,
          headers: { "cache-control": "public, max-age=600" },
        });
      }
      return realFetch(input, init);
    };
    const warm = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(warm.status).toBe(200);
    expect(fetchCalls).toBe(1);
    mode = "both";
    const rotated = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }, otherPrivate, "other-key"),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(rotated.status).toBe(200);
    expect(fetchCalls).toBe(2);
    resetGoogleCertCache();
    fetchCalls = 0;
    mode = "one";
    expect((await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    })).status).toBe(200);
    expect(fetchCalls).toBe(1);
    mode = "down";
    const failed = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }, otherPrivate, "other-key"),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(failed.status).toBe(401);
    expect(fetchCalls).toBe(2);
    const still = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(still.status).toBe(200);
    expect(fetchCalls).toBe(2);
    const again = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }, otherPrivate, "other-key"),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    expect(again.status).toBe(401);
    expect(fetchCalls).toBe(2);
  });

  it("nimmt eine frische Session an und eine abgelaufene nicht", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const session = sessionOf(linked.json);
    const linkedAt = Date.now();
    const row = await testEnv.DB.prepare("SELECT token_hash, expires_at FROM sessions WHERE device_id = ?")
      .bind(HELD1)
      .first<{ token_hash: string; expires_at: string }>();
    expect(row?.token_hash).toBe(bytesToHex(await sha256Bytes(session)));
    expect(row?.token_hash).not.toBe(session);
    expect(Date.parse(row?.expires_at ?? "")).toBeGreaterThan(linkedAt - 1000);
    const fresh = await call("GET", "/v1/events?since=0&limit=10", session, undefined);
    expect(fresh.status).toBe(200);
    await testEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE device_id = ?")
      .bind("2000-01-01T00:00:00.000Z", HELD1)
      .run();
    const stale = await call("GET", "/v1/events?since=0&limit=10", session, undefined);
    expect(stale.status).toBe(401);
  });

  it("verlängert eine Session nur, wenn weniger als sieben Tage übrig sind", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const session = sessionOf(linked.json);
    const day = 24 * 60 * 60 * 1000;
    const fixedNow = Date.now();
    const soon = new Date(fixedNow + 6 * day).toISOString();
    await testEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE device_id = ?").bind(soon, HELD1).run();
    expect((await call("GET", "/v1/events?since=0&limit=10", session, undefined)).status).toBe(200);
    const extended = await testEnv.DB.prepare("SELECT expires_at FROM sessions WHERE device_id = ?")
      .bind(HELD1)
      .first<{ expires_at: string }>();
    const extendedAt = Date.parse(extended?.expires_at ?? "");
    expect(extendedAt).toBeGreaterThan(fixedNow + 28 * day);
    expect(extendedAt).toBeLessThan(fixedNow + 32 * day);
    const held = extended?.expires_at ?? "";
    expect((await call("GET", "/v1/events?since=0&limit=10", session, undefined)).status).toBe(200);
    const second = await testEnv.DB.prepare("SELECT expires_at FROM sessions WHERE device_id = ?")
      .bind(HELD1)
      .first<{ expires_at: string }>();
    expect(second?.expires_at).toBe(held);
    const later = new Date(fixedNow + 8 * day).toISOString();
    await testEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE device_id = ?").bind(later, HELD1).run();
    expect((await call("GET", "/v1/events?since=0&limit=10", session, undefined)).status).toBe(200);
    const stayed = await testEnv.DB.prepare("SELECT expires_at FROM sessions WHERE device_id = ?")
      .bind(HELD1)
      .first<{ expires_at: string }>();
    expect(stayed?.expires_at).toBe(later);
    const past = "2000-01-01T00:00:00.000Z";
    await testEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE device_id = ?").bind(past, HELD1).run();
    expect((await call("GET", "/v1/events?since=0&limit=10", session, undefined)).status).toBe(401);
    const rejected = await testEnv.DB.prepare("SELECT expires_at FROM sessions WHERE device_id = ?")
      .bind(HELD1)
      .first<{ expires_at: string }>();
    expect(rejected?.expires_at).toBe(past);
  });

  it("verknüpft mit dem Familien-Token nur das eigene Gerät und mit der Session nur dieses Gerät", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD2, personId: "Held2", deviceKey: HELD2_KEY });
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD3, personId: "Held3" });
    const linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const session = sessionOf(linked.json);
    expect((await call("POST", "/v1/identity/link", FAMILY, { idToken: await token({ sub: SUB }), deviceId: HELD2 })).status).toBe(403);
    expect((await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD2,
      deviceKey: HELD1_KEY,
    })).status).toBe(403);
    expect((await call("POST", "/v1/identity/link", session, {
      idToken: await token({ sub: HELD2_SUB }),
      deviceId: HELD2,
    })).status).toBe(403);
    expect((await call("POST", "/v1/identity/link", session, { idToken: await token({ sub: SUB }), deviceId: HELD1 })).status).toBe(200);
    expect((await call("POST", "/v1/identity/link", FAMILY, { idToken: await token({ sub: HELD2_SUB }), deviceId: HELD3 })).status).toBe(403);
    const admin = await call("POST", "/v1/identity/link", ADMIN, { idToken: await token({ sub: HELD2_SUB }), deviceId: HELD3 });
    expect(admin.status).toBe(200);
    expect(admin.json).toMatchObject({ deviceId: HELD3, personId: "Held3" });
  });

  it("speichert nur den Hash und weist eine zu alte App auch mit Session ab", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const session = sessionOf(linked.json);
    const stored = await testEnv.DB.prepare("SELECT token_hash FROM sessions WHERE token_hash = ?").bind(session).first();
    expect(stored).toBeNull();
    const blocked = await call(
      "POST",
      "/v1/events",
      session,
      { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB5", HELD1, "Held1")] },
      { "CaliFit-App": "0.3.0", "CaliFit-Epoch": "0" },
    );
    expect(blocked.status).toBe(426);
    expect(blocked.json).toEqual({ code: "update_required" });
    const legacy = await call(
      "POST",
      "/v1/events",
      session,
      { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FB6", HELD1, "Held1")] },
      { "CaliFit-App": "0.6.5", "CaliFit-Epoch": "0" },
    );
    expect(legacy.status).toBe(426);
    expect(legacy.json).toEqual({ code: "update_required" });
  });

  it("lässt das Admin-Gerät nach der Anmeldung unverändert, auch wenn es widerrufen ist", async () => {
    expect((await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1" })).status).toBe(200);
    expect((await call("POST", "/v1/identity/link", ADMIN, { idToken: await token({ sub: SUB }), deviceId: HELD1 })).status).toBe(200);
    expect((await call("POST", "/v1/admin/device/revoke", ADMIN, { deviceId: HELD1 })).status).toBe(200);
    const signed = await call("POST", "/v1/identity/signin", null, { idToken: await token({ sub: SUB }), deviceId: HELD1_B });
    expect(signed.status).toBe(200);
    const admin = await testEnv.DB.prepare("SELECT value FROM meta WHERE key = 'admin_device'").first<{ value: string }>();
    expect(admin?.value).toBe(HELD1);
  });

  it("löscht beim Unlink die Verknüpfung und beendet die Session", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1" });
    const linked = await call("POST", "/v1/identity/link", ADMIN, { idToken: await token({ sub: SUB }), deviceId: HELD1 });
    const session = sessionOf(linked.json);
    expect((await call("POST", "/v1/admin/identity/unlink", ADMIN, { personId: "Held1" })).status).toBe(200);
    const identity = await testEnv.DB.prepare("SELECT google_sub FROM identities WHERE person_id = 'Held1'").first();
    expect(identity).toBeNull();
    expect((await call("GET", "/v1/events?since=0&limit=10", session, undefined)).status).toBe(401);
  });

  it("lässt Leave 404 und die Session beim Reset gültig", async () => {
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD2, personId: "Held2", deviceKey: HELD2_KEY });
    const linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: HELD2_SUB }),
      deviceId: HELD2,
      deviceKey: HELD2_KEY,
    });
    const session = sessionOf(linked.json);
    expect((await call("POST", "/v1/device/leave", session, { deviceId: HELD2, deviceKey: HELD2_KEY })).status).toBe(404);
    expect((await call("GET", "/v1/events?since=0&limit=10", session, undefined)).status).toBe(200);
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const again = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const resetSession = sessionOf(again.json);
    expect((await call("POST", "/v1/admin/reset", ADMIN, { scope: "all" })).status).toBe(200);
    const afterReset = await call("GET", "/v1/events?since=0&limit=10", resetSession, undefined);
    expect(afterReset.status).toBe(200);
    expect(afterReset.epoch).toMatch(/^[0-9]+$/);
  });

  it("lässt Sitzungen beim Reset für alle und je Person gültig", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD3, personId: "Held3" });
    const held1 = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const held3 = await call("POST", "/v1/identity/link", ADMIN, {
      idToken: await token({ sub: "google-sub-held3" }),
      deviceId: HELD3,
    });
    const held1Session = sessionOf(held1.json);
    const held3Session = sessionOf(held3.json);
    expect((await call("POST", "/v1/admin/reset", ADMIN, { scope: "person", personId: "Held3" })).status).toBe(200);
    const held3Page = await call("GET", "/v1/events?since=0&limit=10", held3Session, undefined);
    expect(held3Page.status).toBe(200);
    expect(held3Page.epoch).toMatch(/^[0-9]+$/);
    expect(held3Page.json).toMatchObject({ resetPerson: "Held3" });
    const held1Page = await call("GET", "/v1/events?since=0&limit=10", held1Session, undefined);
    expect(held1Page.status).toBe(200);
    expect((await call("POST", "/v1/admin/reset", ADMIN, { scope: "all" })).status).toBe(200);
    const again = await call("GET", "/v1/events?since=0&limit=10", held1Session, undefined);
    expect(again.status).toBe(200);
    expect(again.epoch).toMatch(/^[0-9]+$/);
    expect(again.json).toMatchObject({ resetPerson: null });
  });

  it("antwortet bei beendeter oder abgelaufener Sitzung mit session_ended und Epoche", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const session = sessionOf(linked.json);
    expect((await call("POST", "/v1/admin/identity/unlink", ADMIN, { personId: "Held1" })).status).toBe(200);
    const ended = await call("GET", "/v1/events?since=0&limit=10", session, undefined);
    expect(ended.status).toBe(401);
    expect(ended.json).toEqual({ code: "session_ended" });
    expect(ended.epoch).toMatch(/^[0-9]+$/);

    await call("POST", "/v1/join", FAMILY, { deviceId: HELD3, personId: "Held3" });
    const child = await call("POST", "/v1/identity/link", ADMIN, {
      idToken: await token({ sub: "google-sub-held3" }),
      deviceId: HELD3,
    });
    const childSession = sessionOf(child.json);
    await testEnv.DB.prepare("UPDATE sessions SET expires_at = ? WHERE device_id = ?")
      .bind("2000-01-01T00:00:00.000Z", HELD3)
      .run();
    const expired = await call("GET", "/v1/events?since=0&limit=10", childSession, undefined);
    expect(expired.status).toBe(401);
    expect(expired.json).toEqual({ code: "session_ended" });
    expect(expired.epoch).toMatch(/^[0-9]+$/);

    const unknown = await call("GET", "/v1/events?since=0&limit=10", "unknown-token-value", undefined);
    expect(unknown.status).toBe(401);
    expect(unknown.json).toEqual({ code: "unauthorized" });
    expect(unknown.epoch).toBeNull();
  });

  it("meldet nach dem Reset dasselbe Gerät an, ohne einen neuen Platz", async () => {
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD3, personId: "Held3" });
    const linked = await call("POST", "/v1/identity/link", ADMIN, {
      idToken: await token({ sub: "google-sub-held3" }),
      deviceId: HELD3,
    });
    expect(linked.status).toBe(200);
    const before = await deviceCount("Held3");
    expect((await call("POST", "/v1/admin/reset", ADMIN, { scope: "all" })).status).toBe(200);
    const signed = await call("POST", "/v1/identity/signin", null, {
      idToken: await token({ sub: "google-sub-held3" }),
      deviceId: HELD3,
    });
    expect(signed.status).toBe(200);
    expect(signed.json).toMatchObject({ deviceId: HELD3, personId: "Held3" });
    expect(await deviceCount("Held3")).toBe(before);
  });

  it("lässt bei der Rotation Identitäten und Google-Sitzungen bestehen", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1" });
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD2, personId: "Held2", deviceKey: HELD2_KEY });
    await call("POST", "/v1/identity/link", ADMIN, { idToken: await token({ sub: SUB }), deviceId: HELD1 });
    const held2 = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: HELD2_SUB }),
      deviceId: HELD2,
      deviceKey: HELD2_KEY,
    });
    const session = sessionOf(held2.json);
    const before = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM devices").first<{ n: number }>();
    const eventsBefore = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM events").first<{ n: number }>();
    expect((await call("POST", "/v1/admin/rotate", ADMIN, { newToken: ROTATED, keepDeviceId: HELD1 })).status).toBe(200);
    expect((await call("GET", "/v1/events?since=0&limit=10", session, undefined)).status).toBe(200);
    expect((await call("GET", "/v1/events?since=0&limit=10", FAMILY, undefined)).status).toBe(401);
    expect((await call("GET", "/v1/events?since=0&limit=10", ROTATED, undefined)).status).toBe(200);
    const held2Identity = await testEnv.DB.prepare("SELECT google_sub FROM identities WHERE person_id = 'Held2'").first<{ google_sub: string }>();
    expect(held2Identity?.google_sub).toBe(HELD2_SUB);
    const held1Kept = await testEnv.DB.prepare("SELECT google_sub FROM identities WHERE person_id = 'Held1'").first<{ google_sub: string }>();
    expect(held1Kept?.google_sub).toBe(SUB);
    const after = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM devices").first<{ n: number }>();
    expect(Number(after?.n)).toBe(Number(before?.n));
    const eventsAfter = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM events").first<{ n: number }>();
    expect(Number(eventsAfter?.n)).toBe(Number(eventsBefore?.n));
  });

  it("beendet Anmeldungen nur als Admin und lässt Identitäten und Einträge stehen", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const first = sessionOf(linked.json);
    const second = await call("POST", "/v1/identity/signin", null, { idToken: await token({ sub: SUB }), deviceId: HELD1_B });
    const other = sessionOf(second.json);
    const posted = await call("POST", "/v1/events", first, { events: [event("01ARZ3NDEKTSV4RRFFQ69G5FD0", HELD1, "Held1")] }, { "CaliFit-Epoch": "0" });
    expect(posted.status).toBe(200);
    expect((await call("POST", "/v1/admin/sessions/revoke", FAMILY, { personId: "Held1" })).status).toBe(401);
    expect((await call("POST", "/v1/admin/sessions/revoke", null, { personId: "Held1" })).status).toBe(401);
    const revoked = await call("POST", "/v1/admin/sessions/revoke", ADMIN, { personId: "Held1" });
    expect(revoked.status).toBe(200);
    expect(revoked.json).toEqual({ personId: "Held1", revoked: true });
    for (const session of [first, other]) {
      const ended = await call("GET", "/v1/events?since=0&limit=10", session, undefined);
      expect(ended.status).toBe(401);
      expect(ended.json).toEqual({ code: "session_ended" });
    }
    const identity = await testEnv.DB.prepare("SELECT google_sub FROM identities WHERE person_id = 'Held1'").first<{ google_sub: string }>();
    expect(identity?.google_sub).toBe(SUB);
    const events = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM events").first<{ n: number }>();
    expect(Number(events?.n)).toBe(1);
    const devices = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM devices WHERE revoked = 0").first<{ n: number }>();
    expect(Number(devices?.n)).toBe(2);
  });

  it("stoppt die elfte Anmeldung in einer Stunde", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    expect((await call("POST", "/v1/identity/link", FAMILY, { idToken: await token({ sub: SUB }), deviceId: HELD1, deviceKey: HELD1_KEY })).status).toBe(200);
    for (let index = 1; index < 10; index += 1) {
      const signed = await call("POST", "/v1/identity/signin", null, { idToken: await token({ sub: SUB }), deviceId: HELD1 });
      expect(signed.status).toBe(200);
    }
    const blocked = await call("POST", "/v1/identity/signin", null, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1_E,
    });
    expect(blocked.status).toBe(429);
    expect(blocked.json).toEqual({ code: "session_limit" });
    const sessions = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM sessions").first<{ n: number }>();
    expect(Number(sessions?.n)).toBe(10);
  });

  it("lässt bei ausgeschaltetem Schalter nur das Familien-Token gelten", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const session = sessionOf(linked.json);
    testEnv.GOOGLE_LOGIN = "off";
    expect((await call("GET", "/v1/events?since=0&limit=10", session, undefined)).status).toBe(401);
    expect((await call("GET", "/v1/events?since=0&limit=10", FAMILY, undefined)).status).toBe(200);
    expect((await call("POST", "/v1/identity/signin", null, { idToken: "x", deviceId: HELD1 })).status).toBe(404);
  });

  it("ändert bestehende Tabellen und Zeilen durch die Migration nicht", async () => {
    await testEnv.DB.prepare(
      "INSERT INTO devices (device_id, person_id, joined_at, revoked) VALUES (?, 'Held1', '2026-11-28T00:00:00Z', 0)",
    )
      .bind(HELD1)
      .run();
    await testEnv.DB.prepare(
      "INSERT INTO events (id, seq, person_id, device_id, type, local_date, created_at, schema_version, body) VALUES (?, 1, 'Held1', ?, 'ExerciseLogged', '2026-11-28', '2026-11-28T00:00:00Z', 1, '{}')",
    )
      .bind("01ARZ3NDEKTSV4RRFFQ69G5FB1", HELD1)
      .run();
    await testEnv.DB.prepare(
      "INSERT INTO profiles (person_id, rev, updated_at, device_id, data) VALUES ('Held1', 1, '2026-11-28T00:00:00Z', ?, '{}')",
    )
      .bind(HELD1)
      .run();
    await testEnv.DB.prepare("INSERT INTO family (id, rev, data) VALUES ('family', 1, '{}')").run();
    await testEnv.DB.prepare("INSERT INTO meta (key, value) VALUES ('epoch', '0')").run();
    const before = await counts();
    const schemaBefore = await oldSchema();
    const sql = testEnv.MIGRATION_0002;
    const expiry = testEnv.MIGRATION_0003;
    expect(sql.toUpperCase()).not.toContain("DROP");
    expect(sql.toUpperCase()).not.toContain("ALTER");
    expect(expiry.toUpperCase()).not.toContain("DROP");
    expect(expiry.toUpperCase()).not.toContain("DELETE");
    expect(expiry.toLowerCase()).toContain("expires_at");
    expect(expiry.toLowerCase()).not.toContain("events");
    const executable = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    for (const statement of executable.split(";")) {
      const trimmed = statement.trim();
      if (trimmed.length === 0) {
        continue;
      }
      await testEnv.DB.prepare(trimmed).run();
    }
    const present = await testEnv.DB.prepare("PRAGMA table_info(sessions)").all<{ name: string }>();
    if (!present.results.some((column) => column.name === "expires_at")) {
      const addColumn = expiry
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim()
        .replace(/;$/, "");
      await testEnv.DB.prepare(addColumn).run();
    }
    expect(await counts()).toEqual(before);
    expect(await oldSchema()).toEqual(schemaBefore);
    const columns = await testEnv.DB.prepare("PRAGMA table_info(sessions)").all<{ name: string }>();
    expect(columns.results.map((column) => column.name)).toContain("expires_at");
    const created = await testEnv.DB.prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name IN ('identities', 'sessions') ORDER BY name",
    ).all<{ name: string; sql: string }>();
    expect(created.results.map((row) => row.name)).toEqual(["identities", "sessions"]);
    expect(created.results.map((row) => row.sql).join(" ").toLowerCase()).not.toContain("email");
  });

  it("beendet bei /v1/identity/signout nur die aktuelle Sitzung und lässt andere Geräte aktiv", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    const first = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const sessionA = sessionOf(first.json);
    const second = await call("POST", "/v1/identity/signin", null, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1_E,
    });
    const sessionB = sessionOf(second.json);

    const out = await call("POST", "/v1/identity/signout", sessionA, undefined);
    expect(out.status).toBe(200);
    expect(out.json).toEqual({ signedOut: true });

    const afterA = await call("GET", "/v1/events?since=0&limit=10", sessionA, undefined);
    expect(afterA.status).toBe(401);
    expect(afterA.json).toEqual({ code: "session_ended" });

    const afterB = await call("GET", "/v1/events?since=0&limit=10", sessionB, undefined);
    expect(afterB.status).toBe(200);
  });

  it("gibt Admins Google-Sitzung auf jedem Gerät Admin-Rechte, aber Kindern nicht", async () => {
    await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY });
    await call("POST", "/v1/join", FAMILY, { deviceId: HELD2, personId: "Held2", deviceKey: HELD2_KEY });
    const held1Linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1,
      deviceKey: HELD1_KEY,
    });
    const held2Linked = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: "sub-held2-admin-test" }),
      deviceId: HELD2,
      deviceKey: HELD2_KEY,
    });
    const held1Second = await call("POST", "/v1/identity/signin", null, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1_E,
    });
    const held1Session = sessionOf(held1Second.json);
    const held2Session = sessionOf(held2Linked.json);
    expect(held1Linked.status).toBe(200);

    // Held1 on a brand-new device (NO ADMIN_TOKEN!) can read requests and revoke sessions
    const held1Reqs = await call("GET", "/v1/admin/requests", held1Session, undefined);
    expect(held1Reqs.status).toBe(200);
    const held1Revoke = await call("POST", "/v1/admin/sessions/revoke", held1Session, { personId: "Held2" });
    expect(held1Revoke.status).toBe(200);

    // Non-Held1 session is strictly forbidden from admin routes
    const held2Reqs = await call("GET", "/v1/admin/requests", held2Session, undefined);
    expect(held2Reqs.status).toBe(401);
  });

  it("blockiert Admin-Übernahme über Familien-Token auch vor erster Verknüpfung und ohne Google-Login [P1-15]", async () => {
    // 1. GOOGLE_LOGIN="on", noch keine Google-Identität in DB -> FAMILY-Join als Held1 wird mit 403 abgelehnt
    expect((await call("POST", "/v1/join", FAMILY, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY })).status).toBe(403);

    // 2. GOOGLE_LOGIN="off" -> ADMIN setzt admin_device=HELD1; ein per FAMILY registriertes Zweitgerät HELD1_B darf keine Roster-Events senden oder verknüpfen
    testEnv.GOOGLE_LOGIN = "off";
    expect((await call("POST", "/v1/join", ADMIN, { deviceId: HELD1, personId: "Held1", deviceKey: HELD1_KEY })).status).toBe(200);
    expect((await call("POST", "/v1/join", FAMILY, { deviceId: HELD1_B, personId: "Held1", deviceKey: HELD1_KEY })).status).toBe(200);

    const rosterEvent = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5FB8",
      type: "MemberAdded",
      personId: "Held1",
      deviceId: HELD1_B,
      createdAt: "2026-11-28T08:00:00Z",
      localDate: "2026-11-28",
      schemaVersion: 1,
      payload: { memberId: "m_kind1", name: "Test", role: "member" },
    };
    expect((await call("POST", "/v1/events", FAMILY, { events: [rosterEvent] })).status).toBe(403);

    const rosterEventAdmin = { ...rosterEvent, id: "01ARZ3NDEKTSV4RRFFQ69G5FB9", deviceId: HELD1 };
    expect((await call("POST", "/v1/events", FAMILY, { events: [rosterEventAdmin] })).status).toBe(200);

    // 3. Nicht-admin_device HELD1_B darf selbst mit FAMILY + deviceKey keine Google-Identität verknüpfen
    testEnv.GOOGLE_LOGIN = "on";
    const hijackLink = await call("POST", "/v1/identity/link", FAMILY, {
      idToken: await token({ sub: SUB }),
      deviceId: HELD1_B,
      deviceKey: HELD1_KEY,
    });
    expect(hijackLink.status).toBe(403);
  });
});

async function token(extra: Record<string, unknown>, key: CryptoKey = privateKey, kid = "test-key"): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT", kid }));
  const payload = base64Url(
    JSON.stringify({
      iss: "https://accounts.google.com",
      aud: CLIENT,
      sub: SUB,
      iat: now,
      exp: now + 3600,
      ...extra,
    }),
  );
  const signature = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    new TextEncoder().encode(`${header}.${payload}`),
  );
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

async function deviceCount(personId: string): Promise<number> {
  const row = await testEnv.DB.prepare("SELECT COUNT(*) AS n FROM devices WHERE person_id = ? AND revoked = 0")
    .bind(personId)
    .first<{ n: number }>();
  return Number(row?.n ?? 0);
}

function sessionOf(body: unknown): string {
  if (typeof body !== "object" || body === null || !("sessionToken" in body) || typeof body.sessionToken !== "string") {
    throw new Error("session");
  }
  return body.sessionToken;
}

function event(id: string, deviceId: string, personId: string): Record<string, unknown> {
  return {
    id,
    type: "ExerciseLogged",
    personId,
    deviceId,
    createdAt: "2026-11-28T08:00:00Z",
    localDate: "2026-11-28",
    schemaVersion: 1,
    payload: { exercise: "PUSHUP", amount: 3 },
  };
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

async function oldSchema(): Promise<string[]> {
  const rows = await testEnv.DB.prepare(
    "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name IN ('events', 'devices', 'profiles', 'family', 'meta') ORDER BY name",
  ).all<{ name: string; sql: string }>();
  return rows.results.map((row) => `${row.name}:${row.sql}`);
}

async function call(
  method: string,
  path: string,
  tokenValue: string | null,
  body: unknown,
  extra?: Record<string, string>,
): Promise<{ status: number; json: unknown; epoch: string | null }> {
  const headers = new Headers(extra);
  if (tokenValue) {
    headers.set("Authorization", `Bearer ${tokenValue}`);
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
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  return { status: response.status, json: parsed, epoch: response.headers.get(EPOCH_HEADER) };
}
