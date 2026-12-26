import { describe, expect, it } from "vitest";
import { personAllowed } from "../../src/identity";

describe("identity (node)", () => {
  it("personAllowed nur für Session-Caller", () => {
    expect(personAllowed({ kind: "family" }, "Held1")).toBe(true);
    expect(personAllowed({ kind: "session", deviceId: "d1", personId: "Held1" }, "Held1")).toBe(true);
    expect(personAllowed({ kind: "session", deviceId: "d1", personId: "Held1" }, "Held2")).toBe(false);
  });
});
