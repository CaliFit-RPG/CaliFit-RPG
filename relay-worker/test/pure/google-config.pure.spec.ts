import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

function readText(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url).href), "utf8");
}

const PLACEHOLDER = "__SET_BY_DEPLOY__";

describe("Google-Konfiguration", () => {
  it("nutzt Platzhalter statt fester Client-IDs in Staging und Produktion und lässt den Schalter aus", () => {
    for (const name of ["wrangler.staging.toml", "wrangler.prod.toml"]) {
      const text = readText(`../../${name}`);
      expect(text.includes(`GOOGLE_CLIENT_ID = "${PLACEHOLDER}"`)).toBe(true);
      expect(text.includes('GOOGLE_LOGIN = "off"')).toBe(true);
      expect(text.includes("__SET_BY_TL__")).toBe(false);
    }
    const local = readText("../../wrangler.toml");
    expect(local.includes('GOOGLE_LOGIN = "off"')).toBe(true);
    expect(/\d{10,}-[a-z0-9]+\.apps\.googleusercontent\.com/i.test(local)).toBe(false);
  });
});
