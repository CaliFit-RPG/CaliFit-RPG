import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { skillSvg } from "../src/bilderbuch/skills";
import { equippedDoll } from "../src/bilderbuch/gear/wear";
import { PERSON_LOOK } from "../src/bilderbuch/colors";
import { dollMarkup } from "../src/bilderbuch/doll";
import { AREA_BOSS_EXTRA } from "../src/game/hero";
import { ACTIVE_SKILLS, DEFAULT_LOADOUT, PASSIVE_SKILLS, SKILL_ID, SKILLS, skillById, skillStyleBonus, type SkillId } from "../src/game/skills";
import { MIN_APP_VERSION } from "../src/sync/protocol";
import { APP_VERSION } from "../src/ui/theme";

const EXPECTED: ReadonlyArray<readonly [SkillId, string, number, number | null, boolean]> = [
  ["charge", "Ansturm", 0, 6, true],
  ["breath", "Heilung", 0, 12, true],
  ["spurt", "Spurt", 350, 10, false],
  ["standfest", "Standfest", 450, 14, false],
  ["wirbel", "Wirbel", 500, 8, false],
  ["wachschild", "Wachschild", 600, 11, false],
  ["lebensquell", "Lebensquell", 700, 14, false],
  ["mutsprung", "Mutsprung", 750, 12, false],
  ["lichtfunke", "Lichtfunke", 1100, 9, false],
  ["wuchthieb", "Wuchthieb", 1300, 8, false],
  ["kraftschub", "Kraftschub", 1400, 11, false],
  ["schleichen", "Vorbeischleichen", 1600, null, false],
  ["felsblick", "Felsblick", 1800, 16, false],
  ["flinkstich", "Flinkstich", 1950, 7, false],
  ["donnerschlag", "Donnerschlag", 2100, 10, false],
  ["heilnebel", "Heilnebel", 2200, 14, false],
  ["ruhepol", "Ruhepol", 3000, 17, false],
  ["scharfblick", "Scharfblick", 3300, 11, false],
  ["spaltklinge", "Spaltklinge", 3600, 9, false],
  ["klingensturm", "Klingensturm", 3900, 10, false],
  ["dornenschild", "Dornenschild", 4200, 14, false],
  ["schildstoss", "Schildstoß", 4500, 11, false],
  ["kampfrausch", "Kampfrausch", 4800, 12, false],
  ["kraftwelle", "Lebenswelle", 5100, 13, false],
  ["giftklinge", "Giftklinge", 6500, 9, false],
  ["blutdurst", "Blutdurst", 7000, 15, false],
  ["erdbeben", "Erdbeben", 7500, 11, false],
  ["schattenhieb", "Schattenhieb", 8000, 10, false],
  ["brechhieb", "Brechhieb", 8500, 10, false],
  ["frostpanzer", "Frostpanzer", 9000, 14, false],
  ["spiegelwall", "Spiegelwall", 9500, 15, false],
  ["seelenfeuer", "Seelenfeuer", 10000, 14, false],
  ["sternenkomet", "Sternen-Komet", 14000, 11, false],
  ["schattenzwilling", "Schatten-Zwilling", 15000, 12, false],
  ["titanenbollwerk", "Titanen-Bollwerk", 16000, 16, false],
  ["berserkerzorn", "Berserker-Zorn", 17000, 13, false],
  ["zeitklinge", "Zeitklinge", 18000, 13, false],
  ["aegislicht", "Aegis-Licht", 19000, 16, false],
  ["sonnensturm", "Sonnensturm", 20000, 14, false],
  ["weltenbaum", "Weltenbaum", 22000, 18, false],
  ["kraftader", "Kraftader", 500, null, false],
  ["flinkfuss", "Flinkfuß", 500, null, false],
  ["eisenhaut", "Eisenhaut", 600, null, false],
  ["lebensfunke", "Lebensfunke", 550, null, false],
  ["wuchtfluss", "Wuchtfluss", 1600, null, false],
  ["adlerauge", "Adlerauge", 1600, null, false],
  ["schildwacht", "Schildwacht", 1700, null, false],
  ["glueckspfad", "Glückspfad", 1400, null, false],
  ["schmetterkraft", "Schmetterkraft", 3800, null, false],
  ["reflexblick", "Reflexblick", 3800, null, false],
  ["dornenhaut", "Dornenhaut", 4000, null, false],
  ["zweiteratem", "Zweiter Atem", 2200, null, false],
  ["goldregen", "Kriegsbeute", 8500, null, false],
  ["windgeist", "Windgeist", 8500, null, false],
  ["notfunke", "Notfunke", 9500, null, false],
  ["quellherz", "Quellherz", 9000, null, false],
  ["titanenkraft", "Titanenkraft", 17000, null, false],
  ["klingentanz", "Klingentanz", 17500, null, false],
  ["bollwerkhaut", "Bollwerkhaut", 18500, null, false],
  ["phoenixherz", "Phönix-Herz", 20000, null, false],
];

describe("Fähigkeiten 0.8.0", () => {
  it("hält den Katalog und den Default-Kampf", () => {
    expect(APP_VERSION).toBe("1.7.0");
    expect(MIN_APP_VERSION).toBe("0.8.0");
    expect(AREA_BOSS_EXTRA).toBe(1.22);
    expect(ACTIVE_SKILLS).toHaveLength(40);
    expect(PASSIVE_SKILLS).toHaveLength(20);
    expect(SKILLS.map((skill) => [skill.id, skill.name, skill.gold, skill.cdS, skill.ownedByDefault])).toEqual(EXPECTED);
    const ids = new Set<string>();
    for (const skill of SKILLS) {
      expect(skill.id).toMatch(SKILL_ID);
      expect(skill.name).not.toMatch(/Pfeilregen|Schildwall/);
      expect(ids.has(skill.id)).toBe(false);
      ids.add(skill.id);
      if (skill.ownedByDefault) {
        expect(skill.gold).toBe(0);
      } else {
        expect(skill.gold).toBeGreaterThanOrEqual(350);
        expect(skill.gold).toBeLessThanOrEqual(22000);
      }
      expect(skillStyleBonus(skill.id, { str: 99, dex: 99, def: 99, end: 99 })).toBe(0);
      expect(["STR", "DEX", "DEF", "END"]).toContain(skill.styleHint);
      if (skill.styleHint === "STR") {
        expect(skillStyleBonus(skill.id, { str: 40, dex: 10, def: 10, end: 10 })).toBe(0.1);
      } else if (skill.styleHint === "DEX") {
        expect(skillStyleBonus(skill.id, { str: 10, dex: 40, def: 10, end: 10 })).toBe(0.1);
      } else if (skill.styleHint === "DEF") {
        expect(skillStyleBonus(skill.id, { str: 10, dex: 10, def: 40, end: 10 })).toBe(0.1);
      } else {
        expect(skillStyleBonus(skill.id, { str: 10, dex: 10, def: 10, end: 40 })).toBe(0.1);
      }
    }
    const counts = { STR: 0, DEX: 0, DEF: 0, END: 0 };
    for (const s of SKILLS) {
      counts[s.styleHint] += 1;
    }
    expect(counts).toEqual({ STR: 15, DEX: 15, DEF: 15, END: 15 });
    for (const tier of [1, 2, 3, 4, 5] as const) {
      const activeInTier = ACTIVE_SKILLS.filter((s) => s.tier === tier);
      expect(activeInTier).toHaveLength(8);
      const aCounts = { STR: 0, DEX: 0, DEF: 0, END: 0 };
      for (const s of activeInTier) {
        aCounts[s.styleHint] += 1;
      }
      expect(aCounts).toEqual({ STR: 2, DEX: 2, DEF: 2, END: 2 });

      const passiveInTier = PASSIVE_SKILLS.filter((s) => s.tier === tier);
      expect(passiveInTier).toHaveLength(4);
      const pCounts = { STR: 0, DEX: 0, DEF: 0, END: 0 };
      for (const s of passiveInTier) {
        pCounts[s.styleHint] += 1;
      }
      expect(pCounts).toEqual({ STR: 1, DEX: 1, DEF: 1, END: 1 });
    }
    expect(skillById("charge")?.name).toBe("Ansturm");
    expect(skillById(undefined)).toBeUndefined();
    expect(skillById("fehlt")).toBeUndefined();
    expect(skillStyleBonus("fehlt", { str: 1, dex: 1, def: 1, end: 1 })).toBe(0);
    expect(DEFAULT_LOADOUT).toEqual(["charge", "breath", null, null]);
    const fight = readFileSync(new URL("../src/game/fight.ts", import.meta.url), "utf8");
    const hero = readFileSync(new URL("../src/game/hero.ts", import.meta.url), "utf8");
    expect(fight).not.toContain("skillStyleBonus");
    expect(fight).toContain("export function simulate(hero: HeroStats, stage: number, seed: number, boss = true)");
    expect(fight).toContain("skill1: false, skill2: false, auto: true");
    expect(hero).not.toContain("skillStyleBonus");
    const look = PERSON_LOOK.Held3;
    expect(equippedDoll({ look, id: "frisch", label: "Held3", height: 170 })).toBe(dollMarkup({ look, id: "frisch", label: "Held3" }));
  });

  it("zeichnet jedes Zeichen innen im Knopf", () => {
    for (const skill of SKILLS) {
      const svg = skillSvg(skill.id);
      expect(svg).toContain(`data-skill="${skill.id}"`);
      expect(svg).toContain('viewBox="0 0 36 36"');
      expect(svg).not.toContain("--selten");
      const bare = svg
        .replace(/viewBox="[^"]*"/g, "")
        .replace(/#[0-9a-fA-F]+/g, "")
        .replace(/stroke-width="[^"]*"/g, "");
      const numbers = [...bare.matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number(match[0]));
      expect(numbers.length).toBeGreaterThan(0);
      for (const value of numbers) {
        expect(value).toBeGreaterThanOrEqual(2);
        expect(value).toBeLessThanOrEqual(34);
      }
    }
  });
});
