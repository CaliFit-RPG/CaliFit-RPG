import { describe, expect, it } from "vitest";
import { linkIdentity, personAllowed, signInIdentity } from "../../src/identity";
import type { Env } from "../../src/types";

const HELD1 = "01ADMNADMNADMNADMNADMNADMN";

describe("identity (node)", () => {
  it("personAllowed nur für Session-Caller", () => {
    expect(personAllowed({ kind: "family" }, "Held1")).toBe(true);
    expect(personAllowed({ kind: "session", deviceId: "d1", personId: "Held1" }, "Held1")).toBe(true);
    expect(personAllowed({ kind: "session", deviceId: "d1", personId: "Held1" }, "Held2")).toBe(false);
  });

  it("ein ungültiges Google-Token ergibt google_rejected", async () => {
    const env = {
      GOOGLE_CLIENT_ID: "client.apps.googleusercontent.com",
      DB: {
        prepare: () => ({
          bind: () => ({
            first: async () => ({ person_id: "Held1", revoked: 0 }),
          }),
        }),
      },
    } as unknown as Env;
    const linked = await linkIdentity(post({ idToken: "kein-jwt", deviceId: HELD1 }), env, null, true);
    expect(linked.status).toBe(401);
    expect(await linked.json()).toEqual({ code: "google_rejected" });
    const signed = await signInIdentity(post({ idToken: "kein-jwt", deviceId: HELD1 }), env);
    expect(signed.status).toBe(401);
    expect(await signed.json()).toEqual({ code: "google_rejected" });
  });
});

function post(body: unknown): Request {
  return new Request("http://127.0.0.1/v1/identity/link", {
    method: "POST",
    body: JSON.stringify(body),
  });
}