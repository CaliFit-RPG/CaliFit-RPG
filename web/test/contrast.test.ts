import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { palette } from "../src/ui/theme";

function channel(hex: string, offset: number): number {
  const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function contrast(foreground: string, background: string): number {
  const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

describe("contrast", () => {
  it("keeps the D1 pairs at the sizes the stylesheet uses", () => {
    const css = readFileSync(resolve(import.meta.dirname, "../src/ui/app.css"), "utf8");
    for (const hex of Object.values(palette)) {
      expect(css.toUpperCase()).toContain(hex.toUpperCase());
    }
    expect(contrast(palette.ink, palette.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.wood)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.life)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.sta)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.ver)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, palette.orange)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, palette.ges)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, palette.aus)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, palette.xpGold)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, palette.gold)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, palette.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.grass)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.grassDeep)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, palette.sun)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, palette.tilePush)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, palette.tileSquat)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.tileSit)).toBeGreaterThanOrEqual(3);
    expect(contrast(palette.white, palette.tilePlank)).toBeGreaterThanOrEqual(3);
    expect(contrast(palette.form, palette.card)).toBeGreaterThanOrEqual(3);
    expect(contrast(palette.white, palette.iconPush)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.iconSquat)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.iconSit)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.iconPlank)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.white, palette.grassDeep)).toBeGreaterThanOrEqual(4.5);
    // 0.30.0 WCAG 2.2 AA Härtung auf Pergament & abgedimmten Flächen:
    expect(contrast("#146B38", "#EFE1C4")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#146B38", "#F6EEDD")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#FFFFFF", "#146B38")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#A81C17", "#EFE1C4")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#145E2D", "#EFE1C4")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#3F2D1D", "#E3D4B8")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#7D2718", "#E3D4B8")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#F3E6CF", "#4A3728")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#61120A", "#FFE5DE")).toBeGreaterThanOrEqual(4.5);
    expect(css).toContain("font-size: 1.125rem");
    expect(css).toContain("min-height: 48px");
  });
});
