import { createHash } from "node:crypto";
import { chromium } from "@playwright/test";
import { describe, expect, it } from "vitest";
import { BONUS_KEYS, type BonusName } from "../src/game/bonus-keys";
import { bonusSvg } from "../src/ui/gear-bonus-icons";

const KEYS = Object.keys(BONUS_KEYS) as BonusName[];

describe("Bonus-Symbole", () => {
  it("gibt jedem Schlüssel ein eigenes SVG", () => {
    const seen = new Set<string>();
    for (const key of KEYS) {
      const svg = bonusSvg(key);
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg).toContain(`aria-label="${BONUS_KEYS[key].label}"`.replace(`aria-label="${BONUS_KEYS[key].label}"`, "viewBox"));
      seen.add(svg);
    }
    expect(seen.size).toBe(KEYS.length);
    expect(() => bonusSvg("fremd" as BonusName)).toThrow(/kein Symbol/);
  });

  it("ist bei 16 und 32 px paarweise verschieden", async () => {
    const html = KEYS.map((key) => `<div data-key="${key}" style="width:16px;height:16px">${bonusSvg(key)}</div><div data-key="${key}" data-big="1" style="width:32px;height:32px">${bonusSvg(key)}</div>`).join("");
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 200, height: 400 }, deviceScaleFactor: 1 });
    try {
      await page.setContent(`<style>:root{--ink:#2b1d12;--lp:#e0302a;--xp-gold:#f0a91a;--gold:#b8893f;--parchment:#efe1c4} svg{width:100%;height:100%;display:block}</style>${html}`);
      const hashes = new Map<string, string>();
      for (const size of [16, 32]) {
        for (const key of KEYS) {
          const shot = await page.locator(`[data-key="${key}"]${size === 32 ? "[data-big]" : ":not([data-big])"}`).screenshot();
          hashes.set(`${size}:${key}`, createHash("sha256").update(shot).digest("hex"));
        }
      }
      for (const size of [16, 32]) {
        const values = KEYS.map((key) => hashes.get(`${size}:${key}`));
        expect(new Set(values).size).toBe(KEYS.length);
      }
    } finally {
      await browser.close();
    }
  });
});
