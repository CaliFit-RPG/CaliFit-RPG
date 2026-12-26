import { describe, expect, it } from "vitest";
import { hexToBytes, bytesToHex } from "../../src/auth";

describe("auth (node)", () => {
  it("hexToBytes roundtrip", () => {
    const hex = "ab".repeat(32);
    const bytes = hexToBytes(hex);
    expect(bytes).not.toBeNull();
    expect(bytesToHex(bytes!)).toBe(hex);
  });
});