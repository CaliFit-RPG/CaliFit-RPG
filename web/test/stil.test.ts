import { describe, expect, it } from "vitest";
import { barFillPercent } from "../src/ui/stil/bar-fill";
import { statPillText } from "../src/ui/stil/stat-text";

describe("stil bars and stat pills", () => {
  it("clamps the fill to the track", () => {
    expect(barFillPercent(-4)).toBe(0);
    expect(barFillPercent(0)).toBe(0);
    expect(barFillPercent(50.4)).toBe(50);
    expect(barFillPercent(50.5)).toBe(51);
    expect(barFillPercent(140)).toBe(100);
  });

  it("puts every abbreviation on its color, including Verteidigung", () => {
    expect(statPillText("sta", 6)).toEqual({ abbrev: "STÄ", swatch: "STÄ", valueText: "6", label: "STÄ 6" });
    expect(statPillText("ges", 5)).toEqual({ abbrev: "GES", swatch: "GES", valueText: "5", label: "GES 5" });
    expect(statPillText("aus", 5)).toEqual({ abbrev: "AUS", swatch: "AUS", valueText: "5", label: "AUS 5" });
    expect(statPillText("ver", 5)).toEqual({ abbrev: "VER", swatch: "VER", valueText: "5", label: "VER 5" });
  });
});
