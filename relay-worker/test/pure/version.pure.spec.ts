import { describe, expect, it } from "vitest";
import { updateRequired, versionOlder } from "../../src/version";

describe("version (node)", () => {
  it("vergleicht Semver", () => {
    expect(versionOlder("0.3.0", "0.4.0")).toBe(true);
    expect(versionOlder("0.5.0", "0.4.0")).toBe(false);
  });

  it("updateRequired respektiert APP_LOCK_VERSION", () => {
    expect(updateRequired("0.1.0", "0.3.0")).toBe(false);
  });
});