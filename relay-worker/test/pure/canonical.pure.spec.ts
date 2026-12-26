import { describe, expect, it } from "vitest";
import { canonicalJson } from "../../src/canonical";

describe("canonical (node)", () => {
  it("sortiert Objektkeys stabil", () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });
});