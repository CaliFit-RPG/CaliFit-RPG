import { describe, expect, it } from "vitest";
import { RARITY_INK, itemArt } from "../src/bilderbuch/gear/art";
import { UNIQUE_DRAWINGS, uniqueDrawing } from "../src/bilderbuch/gear/uniques";
import { equippedDoll } from "../src/bilderbuch/gear/wear";
import { PERSON_LOOK } from "../src/bilderbuch/colors";
import { dollMarkup } from "../src/bilderbuch/doll";
import { HEM } from "../src/bilderbuch/parts/oberteil";
import { areaById, monsterLevel } from "../src/game/areas";
import { bonusFromGear } from "../src/game/worn";
import { ALL_STANDARD_UNIQUES, UNIQUES, WORLD_UNIQUES } from "../src/game/uniques";
import { MIN_APP_VERSION } from "../src/sync/protocol";
import { APP_VERSION } from "../src/ui/theme";

const KEY = /^[a-z][a-zA-Z0-9]{1,23}$/;

describe("Uniques 0.7.7", () => {
  it("nennt drei Trophäen der sichtbaren Bosse", () => {
    expect(APP_VERSION).toBe("1.7.0");
    expect(MIN_APP_VERSION).toBe("0.8.0");
    expect(UNIQUES.map((item) => item.uniqueId)).toEqual(["laubwacht", "wellenschild", "sturmherz", "moorlaeufer", "vulkanbrecher"]);
    const sums = { life: 0, dmg: 0, dodge: 0, magicFind: 0, critChance: 0, critDmg: 0 };
    for (const item of UNIQUES) {
      expect(item.uniqueId).toMatch(KEY);
      expect(item.name.length).toBeGreaterThan(0);
      if (item.uniqueId !== "vulkanbrecher") {
        expect(item.slot).not.toBe("zweihand");
      }
      const keys = Object.keys(item.bonus);
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.length).toBeLessThanOrEqual(6);
      const area = areaById(item.areaId);
      expect(area?.boss).toBe(item.bossStage);
      expect(monsterLevel(item.bossStage)).toBe(item.ilvl);
      for (const [key, value] of Object.entries(item.bonus)) {
        expect(key === "dmg" || key === "life" || key === "dodge" || key === "magicFind" || key === "critChance" || key === "critDmg").toBe(true);
        expect(Number.isInteger(value)).toBe(true);
        sums[key as keyof typeof sums] += value;
      }
    }
    expect(sums).toEqual({ life: 50, dmg: 38, dodge: 6, magicFind: 16, critChance: 6, critDmg: 14 });
    const worn = UNIQUES.map((item) => ({
      itemId: `01ARZ3NDEKTSV4RRFFQ69G5FA${item.areaId}`,
      slot: item.slot,
      ilvl: item.ilvl,
      quality: 4 as const,
      uniqueId: item.uniqueId,
      bonus: item.bonus,
    }));
    const bonus = bonusFromGear(worn, 10);
    expect(bonus.life).toBeLessThanOrEqual(120);
    expect(bonus.dmg).toBeLessThanOrEqual(40);
    expect(bonus.magicFind).toBeLessThanOrEqual(60);
    expect(bonus.life).toBe(48.9);
    expect(bonus.dmg).toBe(38);
    expect(bonus.dodge).toBe(6);
    expect(bonus.magicFind).toBe(16);
    expect(bonus.critChance).toBe(6);
    expect(bonus.critDmg).toBe(14);
  });

  it("zeichnet die eigene Silhouette, Gold nur am Rahmen, und lässt die Figur ohne Ausrüstung gleich", () => {
    const look = PERSON_LOOK.Held3;
    const bare = dollMarkup({ look, id: "frisch", label: "Held3" });
    expect(equippedDoll({ look, id: "frisch", label: "Held3", height: 170 })).toBe(bare);
    for (const item of UNIQUES) {
      const art = itemArt({ slot: item.slot, ilvl: item.ilvl, quality: 5, uniqueId: item.uniqueId }, look.sex);
      const plain = itemArt({ slot: item.slot, ilvl: item.ilvl, quality: 5 }, look.sex);
      expect(art).toBe(uniqueDrawing(item.uniqueId, look.sex));
      expect(art.kachel).toContain(`--selten:${RARITY_INK[5]}`);
      expect(art.kachel).toContain(`data-gear="${item.slot}"`);
      expect(art.figur).not.toContain("--selten");
      expect(art.figur).not.toContain(RARITY_INK[5]);
      expect(strokes(art.figur + art.kachel)).toBe(true);
      expect(art.kachel).not.toBe(plain.kachel);
      if (item.slot === "amulett") {
        expect(art.figur).toBe("");
      } else {
        expect(art.figur).toContain(`data-gear="${item.slot}"`);
        const path = /d="([^"]+)"/.exec(art.figur)?.[1] ?? "";
        for (const point of samples(path)) {
          expect(point.x).toBeGreaterThanOrEqual(10);
          expect(point.y).toBeGreaterThanOrEqual(0);
          expect(point.x).toBeLessThanOrEqual(190);
          expect(point.y).toBeLessThanOrEqual(296);
        }
      }
    }
    const cape = UNIQUE_DRAWINGS.laubwacht?.figur ?? "";
    const woman = uniqueDrawing("wellenschild", "w");
    const man = uniqueDrawing("wellenschild", "m");
    expect(cape).not.toContain("M66,150");
    expect(cape).not.toContain("Q100,138");
    expect(inside(/d="([^"]+)"/.exec(cape)?.[1] ?? "", 100, 170)).toBe(true);
    expect(inside(/d="([^"]+)"/.exec(cape)?.[1] ?? "", 70, 190)).toBe(true);
    expect(inside(/d="([^"]+)"/.exec(cape)?.[1] ?? "", 130, 190)).toBe(true);
    expect(cape).toContain('x="90" y="148"');
    expect(woman?.figur).toContain('data-gear="ruestung"');
    expect(man?.figur).toContain('data-gear="ruestung"');
    expect(woman?.figur).not.toBe(man?.figur);
    expect(woman?.figur).toContain(`${HEM.w.left},228`);
    expect(man?.figur).toContain(`${HEM.m.left},224`);
    expect(woman?.figur).not.toContain('cx="152" cy="192" r="27"');
    expect(woman?.figur).not.toContain("var(--haut)");
    expect(woman?.kachel).not.toContain("var(--haut)");
    expect(UNIQUES.find((item) => item.uniqueId === "wellenschild")?.name).toBe("Wellenpanzer");
    expect(UNIQUES.find((item) => item.uniqueId === "wellenschild")?.slot).toBe("ruestung");
    const worn = equippedDoll({
      look,
      id: "laub",
      label: "Held3",
      height: 170,
      pieces: [{ id: "laubwacht", slot: "umhang", ilvl: 10, quality: 4, uniqueId: "laubwacht" }],
    });
    expect(worn).toContain('class="doll-bob"');
    expect(worn).toContain('data-slot="umhang"');
    expect(worn).toContain('data-gear="umhang"');
    expect(worn.indexOf('data-slot="umhang"')).toBeLessThan(worn.indexOf('data-layer="haarHinten"'));
    const jewel = equippedDoll({
      look: PERSON_LOOK.Held2,
      id: "herz",
      label: "Held2",
      height: 340,
      pieces: [{ slot: "amulett", ilvl: 25, quality: 4, uniqueId: "sturmherz" }],
    });
    expect(jewel).not.toContain("data-slot");
    expect(jewel).not.toContain("data-gear");
  });

  it("definiert die 3 gebietsunabhängigen Welt-Uniques mit konformem SVG", () => {
    expect(WORLD_UNIQUES.map((u) => u.uniqueId)).toEqual(["donnerkeil", "seelenfinder", "zeitgreifer", "spiegelbollwerk", "glutherz"]);
    expect(ALL_STANDARD_UNIQUES).toHaveLength(10);
    const look = PERSON_LOOK.Held1;
    for (const item of WORLD_UNIQUES) {
      expect(item.uniqueId).toMatch(KEY);
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.legendaryPower).toBeDefined();
      const art = itemArt({ slot: item.slot, ilvl: item.ilvl, quality: 5, uniqueId: item.uniqueId }, look.sex);
      const plain = itemArt({ slot: item.slot, ilvl: item.ilvl, quality: 3 }, look.sex);
      expect(strokes(art.figur + art.kachel)).toBe(true);
      expect(art.kachel).not.toBe(plain.kachel);
      if (item.slot === "ring") {
        expect(item.bonus).toEqual({});
        expect(art.figur).toBe("");
      } else {
        expect(art.figur).toContain(`data-gear="${item.slot}"`);
        const matches = [...art.figur.matchAll(/d="([^"]+)"/g)].map((m) => m[1] ?? "");
        if (item.uniqueId === "donnerkeil") {
          expect(matches.length).toBeGreaterThan(0);
        }
        for (const path of matches) {
          for (const point of samples(path)) {
            expect(point.x).toBeGreaterThanOrEqual(10);
            expect(point.y).toBeGreaterThanOrEqual(0);
            expect(point.x).toBeLessThanOrEqual(190);
            expect(point.y).toBeLessThanOrEqual(296);
          }
        }
      }
    }
  });
});

function strokes(markup: string): boolean {
  const drawing = markup.replace(/style="--selten:[^"]*"/g, "");
  const widths = drawing.match(/stroke-width="[^"]*"/g) ?? [];
  if (widths.some((width) => width !== 'stroke-width="3"' && width !== 'stroke-width="4"')) {
    return false;
  }
  const paints = drawing.match(/stroke="[^"]*"/g) ?? [];
  return paints.every((paint) => paint === 'stroke="var(--kontur)"');
}

type Pt = { x: number; y: number };

function samples(d: string): Pt[] {
  const tokens = d.match(/[MLQCZ]|-?\d+(?:\.\d+)?/g) ?? [];
  const pts: Pt[] = [];
  let i = 0;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let cmd = "";
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const token = tokens[i] ?? "";
    if (/[MLQCZ]/.test(token)) {
      cmd = token;
      i += 1;
      if (cmd === "Z") {
        pts.push({ x: sx, y: sy });
        cx = sx;
        cy = sy;
      }
      continue;
    }
    if (cmd === "M") {
      cx = num();
      cy = num();
      sx = cx;
      sy = cy;
      pts.push({ x: cx, y: cy });
      cmd = "L";
    } else if (cmd === "L") {
      cx = num();
      cy = num();
      pts.push({ x: cx, y: cy });
    } else if (cmd === "Q") {
      const x1 = num();
      const y1 = num();
      const x = num();
      const y = num();
      for (let step = 1; step <= 16; step += 1) {
        const t = step / 16;
        const u = 1 - t;
        pts.push({ x: u * u * cx + 2 * u * t * x1 + t * t * x, y: u * u * cy + 2 * u * t * y1 + t * t * y });
      }
      cx = x;
      cy = y;
    } else if (cmd === "C") {
      const x1 = num();
      const y1 = num();
      const x2 = num();
      const y2 = num();
      const x = num();
      const y = num();
      for (let step = 1; step <= 16; step += 1) {
        const t = step / 16;
        const u = 1 - t;
        pts.push({
          x: u * u * u * cx + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x,
          y: u * u * u * cy + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y,
        });
      }
      cx = x;
      cy = y;
    } else {
      break;
    }
  }
  return pts;
}

function inside(d: string, x: number, y: number): boolean {
  const pts = samples(d);
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const a = pts[i];
    const b = pts[j];
    if (!a || !b || a.y === b.y) {
      continue;
    }
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      hit = !hit;
    }
  }
  return hit;
}
