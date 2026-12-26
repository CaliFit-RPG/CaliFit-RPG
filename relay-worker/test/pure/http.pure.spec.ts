import { describe, expect, it } from "vitest";
import { isRecord, json } from "../../src/http";

describe("http (node)", () => {
  it("isRecord erkennt Plain Objects", () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord(null)).toBe(false);
  });

  it("json Response", async () => {
    const res = json({ ok: true }, 200);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});