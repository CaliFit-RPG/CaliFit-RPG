import { describe, expect, it } from "vitest";
import { ENGINE_ID, EXERCISES, FAMILY_IDS, project } from "../src/engine";

describe("engine", () => {
  it("exposes a stable shell id", () => {
    expect(ENGINE_ID).toBe("califit-engine-w0");
  });

  it("exposes the family projection", () => {
    expect(FAMILY_IDS).toEqual(["Held1", "Held2", "Held3", "Held4"]);
    expect(EXERCISES.PUSHUP.hardMax).toBe(300);
    const family = project([], "2026-01-05");
    expect(family.Held1.view.level).toBe(1);
    expect(family.Held1.view.lifetimeTenths).toBe(0);
    expect(family.Held1.board.resting).toBe(true);
    expect(family.Held4.board.level).toBe(1);
  });
});