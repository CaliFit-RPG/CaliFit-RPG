import { describe, expect, it } from "vitest";
import { KNOWN_SCHEMA, MIN_APP_VERSION } from "../../src/constants";
import { handleRequest } from "../../src/index";
import type { Env } from "../../src/types";

describe("index handleRequest (node)", () => {
  it("GET /v1/health liefert nur reine Cloudflare-Felder ohne Google-Altlasten", async () => {
    const env = {
      FAMILY_JOIN: "off",
      ADMIN_TOKEN: "admin",
      FAMILY_TOKEN_HASH: "hash",
      DB: {} as D1Database,
    } as Env;
    const response = await handleRequest(new Request("http://127.0.0.1/v1/health"), env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      schemaVersion: KNOWN_SCHEMA,
      minAppVersion: MIN_APP_VERSION,
      familyJoin: false,
    });
  });

  it("arbeitet ohne D1-Bindung und sperrt alte Endpunkte mit 404", async () => {
    const zeroDbEnv = { FAMILY_JOIN: "off" } as unknown as Env;
    const oauth = await handleRequest(
      new Request("https://califit.example/v1/oauth/exchange", { method: "POST" }),
      zeroDbEnv,
    );
    expect(oauth.status).toBe(404);
    const signin = await handleRequest(
      new Request("https://califit.example/v1/identity/signin", { method: "POST" }),
      zeroDbEnv,
    );
    expect(signin.status).toBe(404);
  });
});
