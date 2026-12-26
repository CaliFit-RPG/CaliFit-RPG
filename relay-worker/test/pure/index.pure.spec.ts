import { describe, expect, it } from "vitest";
import { KNOWN_SCHEMA, MIN_APP_VERSION } from "../../src/constants";
import { handleRequest } from "../../src/index";
import type { Env } from "../../src/types";

describe("index handleRequest (node)", () => {
  it("GET /v1/health", async () => {
    const env = {
      GOOGLE_LOGIN: "off",
      FAMILY_JOIN: "on",
      ADMIN_TOKEN: "admin",
      FAMILY_TOKEN_HASH: "hash",
      DB: {} as D1Database,
    } as Env;
    const response = await handleRequest(new Request("http://127.0.0.1/v1/health"), env);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { schemaVersion: number; minAppVersion: string; familyJoin: boolean; googleClientId?: string };
    expect(body.schemaVersion).toBe(KNOWN_SCHEMA);
    expect(body.minAppVersion).toBe(MIN_APP_VERSION);
    expect(body.familyJoin).toBe(true);
    expect(body.googleClientId).toBeUndefined();
  });

  it("health nennt die Client-Kennung nur bei GOOGLE_LOGIN=on", async () => {
    const base = { ADMIN_TOKEN: "admin", FAMILY_TOKEN_HASH: "hash", DB: {} as D1Database } as Env;
    const on = await handleRequest(
      new Request("http://127.0.0.1/v1/health"),
      { ...base, GOOGLE_LOGIN: "on", GOOGLE_CLIENT_ID: "califit-test.apps.googleusercontent.com", FAMILY_JOIN: "on" },
    );
    expect(await on.json()).toEqual({
      schemaVersion: KNOWN_SCHEMA,
      minAppVersion: MIN_APP_VERSION,
      familyJoin: true,
      googleClientId: "califit-test.apps.googleusercontent.com",
    });
    const closed = await handleRequest(new Request("http://127.0.0.1/v1/health"), { ...base, GOOGLE_LOGIN: "on", GOOGLE_CLIENT_ID: "califit-test.apps.googleusercontent.com", FAMILY_JOIN: "off" });
    expect(await closed.json()).toEqual({
      schemaVersion: KNOWN_SCHEMA,
      minAppVersion: MIN_APP_VERSION,
      familyJoin: false,
      googleClientId: "califit-test.apps.googleusercontent.com",
    });
    const empty = await handleRequest(new Request("http://127.0.0.1/v1/health"), { ...base, GOOGLE_LOGIN: "on", GOOGLE_CLIENT_ID: "", FAMILY_JOIN: "on" });
    const emptyBody = (await empty.json()) as { googleClientId?: string; familyJoin: boolean };
    expect(emptyBody.familyJoin).toBe(true);
    expect(emptyBody.googleClientId).toBeUndefined();
    const off = await handleRequest(new Request("http://127.0.0.1/v1/health"), { ...base, GOOGLE_LOGIN: "off", GOOGLE_CLIENT_ID: "califit-test.apps.googleusercontent.com" });
    const offBody = (await off.json()) as { googleClientId?: string };
    expect(offBody.googleClientId).toBeUndefined();
  });
});