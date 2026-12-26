import { describe, expect, it } from "vitest";
import { updateRequired } from "../src/version";

describe("Versionssperre", () => {
  it("bleibt aus, solange das Minimum unter 0.4.0 liegt", () => {
    expect(updateRequired("0.3.0", "0.3.0")).toBe(false);
    expect(updateRequired("", "0.3.0")).toBe(false);
    expect(updateRequired("0.2.0", "0.3.0")).toBe(false);
  });

  it("antwortet ab Minimum 0.4.0 mit Sperre für ältere und fehlende Köpfe", () => {
    expect(updateRequired("0.3.1", "0.4.0")).toBe(true);
    expect(updateRequired("", "0.4.0")).toBe(true);
    expect(updateRequired("0.4.0", "0.4.0")).toBe(false);
  });
});
