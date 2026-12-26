import { applyD1Migrations, env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { resetCloudRateLimit } from "../src/cloud";
import worker from "../src/index";
import type { Env } from "../src/types";

interface TestEnv extends Env {
  TEST_MIGRATIONS: { name: string; queries: string[] }[];
}

const ORIGIN = "https://califit-rpg.test";
const testEnv = env as unknown as TestEnv;

function cloudEnv(): Env {
  return { ...testEnv, CLOUD_SYNC: "on", GOOGLE_LOGIN: "off", FAMILY_JOIN: "off" };
}

function makeUlid(n: number): string {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let out = "01JC000D";
  let v = n;
  while (out.length < 26) {
    out = out + alphabet[v % 32];
    v = Math.floor(v / 32) + (out.length * 7);
  }
  return out.slice(0, 26);
}

function sampleEvent(index: number, personId = "Held1", createdAt = "2026-12-26T08:00:00.000Z"): string {
  return JSON.stringify({
    schemaVersion: 1,
    id: makeUlid(index + 1),
    type: "ExerciseLogged",
    personId,
    deviceId: makeUlid(999),
    localDate: createdAt.slice(0, 10),
    createdAt,
    payload: {
      exercise: "PUSHUP",
      amount: 10,
    },
  });
}

function cookieFrom(res: Response): string {
  const raw = res.headers.get("Set-Cookie") ?? "";
  return raw.split(";")[0] ?? "";
}

async function post(path: string, body: unknown, cookie = "", ip = "198.51.100.1"): Promise<Response> {
  const headers: Record<string, string> = {
    Origin: ORIGIN,
    "Content-Type": "application/json",
    "CF-Connecting-IP": ip,
  };
  if (cookie) {
    headers.Cookie = cookie;
  }
  return worker.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
    cloudEnv(),
  );
}

async function get(path: string, cookie = ""): Promise<Response> {
  const headers: Record<string, string> = {};
  if (cookie) {
    headers.Cookie = cookie;
  }
  return worker.fetch(new Request(`${ORIGIN}${path}`, { headers }), cloudEnv());
}

beforeEach(async () => {
  resetCloudRateLimit();
  await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
  await testEnv.DB.batch([
    testEnv.DB.prepare("DELETE FROM cloud_config"),
    testEnv.DB.prepare("DELETE FROM cloud_events"),
    testEnv.DB.prepare("DELETE FROM cloud_backups"),
    testEnv.DB.prepare("DELETE FROM cloud_secrets"),
  ]);
});

describe("Cloudflare D1 Familien-Sync (/v1/cloud/*)", () => {
  it("liefert 404 wenn CLOUD_SYNC aus ist", async () => {
    const res = await worker.fetch(new Request(`${ORIGIN}/v1/cloud/backups`), { ...testEnv, CLOUD_SYNC: "off" });
    expect(res.status).toBe(404);
  });

  it("Setup, Doppelschutz (409), Login per Passwort & Einladungslink, Rate-Limit (429)", async () => {
    const h0 = (await (await get("/v1/health")).json()) as Record<string, unknown>;
    expect(h0.cloudSync).toBe(true);
    expect(h0.cloudSetupDone).toBe(false);
    expect(h0.cloudAuthenticated).toBe(false);

    const setup = await post("/v1/cloud/setup", { passcode: "familienpass1", events: [sampleEvent(1)] });
    expect(setup.status).toBe(200);
    const setupJson = (await setup.json()) as { inviteToken: string; stateRev: number; maxSeq: number; acceptedIds: string[] };
    expect(setupJson.inviteToken.length).toBeGreaterThan(20);
    expect(setupJson.maxSeq).toBe(1);
    const adminCookie = cookieFrom(setup);
    expect(adminCookie).toContain("califit_cs=");

    const dup = await post("/v1/cloud/setup", { passcode: "anderespass" });
    expect(dup.status).toBe(409);

    const h1 = (await (await get("/v1/health", adminCookie)).json()) as Record<string, unknown>;
    expect(h1.cloudSetupDone).toBe(true);
    expect(h1.cloudAuthenticated).toBe(true);

    const bad = await post("/v1/cloud/login", { passcode: "falsch" }, "", "198.51.100.7");
    expect(bad.status).toBe(401);

    const byInvite = await post("/v1/cloud/login", { inviteToken: setupJson.inviteToken }, "", "198.51.100.8");
    expect(byInvite.status).toBe(200);
    expect(cookieFrom(byInvite)).toContain("califit_cs=");

    for (let i = 0; i < 10; i += 1) {
      await post("/v1/cloud/login", { passcode: "falsch" }, "", "198.51.100.9");
    }
    const limited = await post("/v1/cloud/login", { passcode: "familienpass1" }, "", "198.51.100.9");
    expect(limited.status).toBe(429);
  });

  it("synchronisiert 2 Geräte idempotent, unterstützt Reset/fullReload, Backups, Export, Rotation & Passwortwechsel", async () => {
    const ev1 = sampleEvent(10, "Held1", "2026-12-26T08:00:00.000Z");
    const ev2 = sampleEvent(11, "Held2", "2026-12-26T09:00:00.000Z");
    const setup = await post("/v1/cloud/setup", { passcode: "start123", events: [ev1] });
    const setupJson = (await setup.json()) as { inviteToken: string };
    const cookieA = cookieFrom(setup);
    const loginB = await post("/v1/cloud/login", { inviteToken: setupJson.inviteToken });
    const cookieB = cookieFrom(loginB);

    // Gerät B sendet ev2 und bekommt ev1 zurück
    const syncB = await post("/v1/cloud/sync", { sinceSeq: 0, knownStateRev: 1, events: [ev2] }, cookieB);
    expect(syncB.status).toBe(200);
    const syncBJson = (await syncB.json()) as { events: string[]; acceptedIds: string[]; nextSeq: number; hasMore: boolean };
    expect(syncBJson.events).toHaveLength(2);
    expect(syncBJson.acceptedIds).toHaveLength(1);

    // Idempotenter Doppel-Push durch Gerät A
    const syncA = await post("/v1/cloud/sync", { sinceSeq: 1, knownStateRev: 1, events: [ev1] }, cookieA);
    const syncAJson = (await syncA.json()) as { events: string[]; acceptedIds: string[] };
    expect(syncAJson.events).toHaveLength(1);
    expect(syncAJson.acceptedIds).toHaveLength(1);

    // Backup anlegen & listen
    const bkRes = await post("/v1/cloud/backups", { reason: "manual", force: true }, cookieA);
    expect(bkRes.status).toBe(200);
    const bkJson = (await bkRes.json()) as { backup: { id: string; eventCount: number } };
    expect(bkJson.backup.eventCount).toBe(2);

    const listRes = await get("/v1/cloud/backups", cookieB);
    const listJson = (await listRes.json()) as { backups: Array<{ id: string }> };
    expect(listJson.backups).toHaveLength(1);

    const bkContent = await (await get(`/v1/cloud/backups/${bkJson.backup.id}`, cookieA)).text();
    expect(bkContent.trim().split("\n")).toHaveLength(2);

    // Export prüfen
    const exp = await (await get("/v1/cloud/export", cookieA)).text();
    expect(exp.trim().split("\n")).toHaveLength(2);

    // Reset für Held1 -> löscht ev1, behält ev2; Gerät B bekommt fullReload
    const resetRes = await post(
      "/v1/cloud/reset",
      { resetState: { all: 0, persons: { Held1: Date.parse("2026-12-26T08:30:00.000Z") } } },
      cookieA,
    );
    expect(resetRes.status).toBe(200);
    const afterResetB = (await (
      await post("/v1/cloud/sync", { sinceSeq: syncBJson.nextSeq, knownStateRev: 1, events: [] }, cookieB)
    ).json()) as { fullReload: boolean; events: string[]; stateRev: number };
    expect(afterResetB.fullReload).toBe(true);
    expect(afterResetB.events).toHaveLength(1);
    expect(afterResetB.stateRev).toBe(2);

    // Stabiler Einladungslink (2x GET liefert identischen Token ohne Rotation)
    const inv1 = (await (await get("/v1/cloud/invite", cookieA)).json()) as { inviteToken: string };
    const inv2 = (await (await get("/v1/cloud/invite", cookieA)).json()) as { inviteToken: string };
    expect(inv1.inviteToken).toBe(setupJson.inviteToken);
    expect(inv2.inviteToken).toBe(setupJson.inviteToken);

    // Einladungslink rotieren -> alter Link wird abgelehnt, GET liefert neuen
    const rot = (await (await post("/v1/cloud/invite/rotate", {}, cookieA)).json()) as { inviteToken: string };
    expect((await post("/v1/cloud/login", { inviteToken: setupJson.inviteToken })).status).toBe(401);
    expect((await post("/v1/cloud/login", { inviteToken: rot.inviteToken })).status).toBe(200);
    const inv3 = (await (await get("/v1/cloud/invite", cookieA)).json()) as { inviteToken: string };
    expect(inv3.inviteToken).toBe(rot.inviteToken);

    // Falsches aktuelles Passwort -> 403 (nicht 401!)
    const badPw = await post("/v1/cloud/passcode", { currentPasscode: "falsch!", newPasscode: "neuespass99" }, cookieA);
    expect(badPw.status).toBe(403);
    expect(((await badPw.json()) as { code: string }).code).toBe("invalid_credentials");

    // Passwortwechsel -> altes Cookie von Gerät B ist sofort ungültig, neues Cookie von A funktioniert
    const pwRes = await post("/v1/cloud/passcode", { currentPasscode: "start123", newPasscode: "neuespass99" }, cookieA);
    expect(pwRes.status).toBe(200);
    const newCookieA = cookieFrom(pwRes);
    expect((await get("/v1/cloud/backups", cookieB)).status).toBe(401);
    expect((await get("/v1/cloud/backups", newCookieA)).status).toBe(200);
  });

  it("verliert keine Events bei parallelem Sync zweier Geräte", async () => {
    const setup = await post("/v1/cloud/setup", { passcode: "parallel123", events: [] });
    const cookie = cookieFrom(setup);
    const batchA = Array.from({ length: 12 }, (_, i) => sampleEvent(200 + i, "Held1", "2026-12-26T10:00:00.000Z"));
    const batchB = Array.from({ length: 12 }, (_, i) => sampleEvent(400 + i, "Held2", "2026-12-26T10:01:00.000Z"));
    const [resA, resB] = await Promise.all([
      post("/v1/cloud/sync", { sinceSeq: 0, knownStateRev: 1, events: batchA }, cookie),
      post("/v1/cloud/sync", { sinceSeq: 0, knownStateRev: 1, events: batchB }, cookie),
    ]);
    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    const jA = (await resA.json()) as { acceptedIds: string[] };
    const jB = (await resB.json()) as { acceptedIds: string[] };
    expect(jA.acceptedIds).toHaveLength(12);
    expect(jB.acceptedIds).toHaveLength(12);
    const countRow = await testEnv.DB.prepare("SELECT COUNT(*) AS cnt FROM cloud_events").first<{ cnt: number }>();
    expect(Number(countRow?.cnt ?? 0)).toBe(24);
  });
});
