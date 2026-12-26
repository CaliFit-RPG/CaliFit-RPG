import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { givenNameOf, resetGoogleCertCache, verifyGoogleIdToken } from "../../src/google";
import { GOOGLE_CLIENT_ID, installGoogleCerts } from "./google-fixture";

describe("google (node)", () => {
  it("rejects malformed tokens", async () => {
    resetGoogleCertCache();
    expect(await verifyGoogleIdToken("", "client", 1_700_000_000)).toBeNull();
    expect(await verifyGoogleIdToken("a.b", "client", 1_700_000_000)).toBeNull();
    expect(await verifyGoogleIdToken("a.b.c", "", 1_700_000_000)).toBeNull();
  });

  it("rejects invalid base64 segments", async () => {
    resetGoogleCertCache();
    expect(await verifyGoogleIdToken("%%% .b.c", "client", 1_700_000_000)).toBeNull();
  });

  it("verwirft Nicht-Strings, leere Namen und @", () => {
    expect(givenNameOf(undefined)).toBe("");
    expect(givenNameOf(null)).toBe("");
    expect(givenNameOf(12)).toBe("");
    expect(givenNameOf("")).toBe("");
    expect(givenNameOf("   \n\u0000")).toBe("");
    expect(givenNameOf("a@b")).toBe("");
    expect(givenNameOf("Lina@")).toBe("");
    expect(givenNameOf("  \u0001Lina\u007F  ")).toBe("Lina");
    expect(givenNameOf("A".repeat(41))).toBe("A".repeat(40));
  });
});

describe("verifyGoogleIdToken gibt den Vornamen mit", () => {
  let certs: Awaited<ReturnType<typeof installGoogleCerts>>;

  beforeAll(async () => {
    certs = await installGoogleCerts();
  });

  afterAll(() => {
    certs.restore();
  });

  it("liefert einen leeren Vornamen, wenn given_name fehlt", async () => {
    resetGoogleCertCache();
    const now = Math.floor(Date.now() / 1000);
    const identity = await verifyGoogleIdToken(await certs.token({ sub: "sub-ohne" }), GOOGLE_CLIENT_ID, now);
    expect(identity).toEqual({ sub: "sub-ohne", givenName: "" });
  });

  it("liefert den bereinigten Vornamen", async () => {
    resetGoogleCertCache();
    const now = Math.floor(Date.now() / 1000);
    const identity = await verifyGoogleIdToken(
      await certs.token({ sub: "sub-lina", given_name: "  Lina  " }),
      GOOGLE_CLIENT_ID,
      now,
    );
    expect(identity).toEqual({ sub: "sub-lina", givenName: "Lina" });
  });
});