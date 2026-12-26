import { describe, expect, it } from "vitest";
import { IDLE_PAUSE_MS, idleFoeIndex, shouldPause } from "../src/ui/idle-scene-model";

describe("Leerlauf-Szene", () => {
  it("wählt den Gegner nur aus 1 bis 8", () => {
    const seen = new Set<number>();
    for (let stage = 0; stage <= 500; stage += 1) {
      const index = idleFoeIndex(stage);
      expect(index).toBeGreaterThanOrEqual(1);
      expect(index).toBeLessThanOrEqual(8);
      expect(index).not.toBe(9);
      expect(idleFoeIndex(stage)).toBe(index);
      seen.add(index);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(idleFoeIndex(0)).toBe(1);
    expect(idleFoeIndex(7)).toBe(8);
    expect(idleFoeIndex(8)).toBe(1);
  });

  it("pausiert bei Verstecken, Overlay, Kampf oder 120 s Ruhe", () => {
    const rows = [
      { hidden: false, overlay: false, fight: false, idleMs: 0, pause: false },
      { hidden: true, overlay: false, fight: false, idleMs: 0, pause: true },
      { hidden: false, overlay: true, fight: false, idleMs: 0, pause: true },
      { hidden: false, overlay: false, fight: true, idleMs: 0, pause: true },
      { hidden: false, overlay: false, fight: false, idleMs: IDLE_PAUSE_MS - 1, pause: false },
      { hidden: false, overlay: false, fight: false, idleMs: IDLE_PAUSE_MS, pause: true },
      { hidden: true, overlay: true, fight: true, idleMs: IDLE_PAUSE_MS, pause: true },
    ];
    for (const row of rows) {
      expect(shouldPause(row), JSON.stringify(row)).toBe(row.pause);
    }
  });
});
