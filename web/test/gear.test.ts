import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { sampleLook } from "../src/bilderbuch/colors";
import { dollMarkup } from "../src/bilderbuch/doll";
import { PERSON_LOOK } from "../src/bilderbuch/colors";
import { contactEdges, contactGrid } from "../src/bilderbuch/ausruestung-sheet-model";
import { ARMOR_ROOT, GEAR_CLASSES, RARITY_INK, gearStyle, gearTheme, itemArt, rarityInk, type GearClass } from "../src/bilderbuch/gear/art";
import { UNIQUE_DRAWINGS } from "../src/bilderbuch/gear/uniques";
import { equippedDoll } from "../src/bilderbuch/gear/wear";
import { FIST, GRIP_2H } from "../src/bilderbuch/parts/arme";
import { HEM, oberteil } from "../src/bilderbuch/parts/oberteil";

const GEAR = resolve(import.meta.dirname, "../src/bilderbuch/gear");

describe("Ausrüstung 0.7.6", () => {
  it("bleibt ohne Ausrüstung zeichengleich und hält die Modulgröße", () => {
    let bytes = 0;
    for (const name of readdirSync(GEAR)) {
      if (name.endsWith(".ts")) {
        bytes += readFileSync(resolve(GEAR, name)).byteLength;
      }
    }
    expect(bytes).toBeLessThan(60 * 1024);
    expect(Object.keys(UNIQUE_DRAWINGS).sort()).toEqual([
      "donnerkeil",
      "glutherz",
      "laubwacht",
      "moorlaeufer",
      "nordstern",
      "seelenfinder",
      "spiegelbollwerk",
      "sturmherz",
      "vulkanbrecher",
      "wellenschild",
      "zeitgreifer",
    ]);
    for (const sex of ["m", "w"] as const) {
      for (const hair of [0, 1, 2, 3, 4] as const) {
        const look = sampleLook(sex, hair);
        const bare = dollMarkup({ look, id: `bare-${sex}${hair}`, label: "Figur" });
        expect(equippedDoll({ look, id: `bare-${sex}${hair}`, label: "Figur", height: 170 })).toBe(bare);
        expect(equippedDoll({ look, id: `bare-${sex}${hair}`, label: "Figur", height: 170, pieces: [] })).toBe(bare);
        expect(
          equippedDoll({
            look,
            id: `bare-${sex}${hair}`,
            label: "Figur",
            height: 48,
            pieces: [{ slot: "waffe", ilvl: 5 }],
          }),
        ).toBe(bare);
      }
    }
  });

  it("wählt Palette und Rahmen und lässt die Figur ohne Seltenheit", () => {
    expect(gearTheme(Number.NaN)).toBe(3);
    expect(gearTheme(0)).toBe(3);
    expect(gearTheme(1)).toBe(1);
    expect(gearTheme(10)).toBe(1);
    expect(gearTheme(10.9)).toBe(1);
    expect(gearTheme(11)).toBe(2);
    expect(gearTheme(18)).toBe(2);
    expect(gearTheme(19)).toBe(3);
    expect(gearTheme(25)).toBe(3);
    expect(gearTheme(26)).toBe(4);
    expect(gearTheme(28)).toBe(4);
    expect(gearTheme(29)).toBe(5);
    expect(gearTheme(32)).toBe(5);
    expect(gearTheme(33)).toBe(5);
    expect(gearTheme(180)).toBe(5);
    expect(rarityInk(undefined)).toBe(RARITY_INK[0]);
    expect(rarityInk(0)).toBe(RARITY_INK[0]);
    expect(rarityInk(1)).toBe(RARITY_INK[1]);
    expect(rarityInk(2)).toBe(RARITY_INK[2]);
    expect(rarityInk(3)).toBe(RARITY_INK[3]);
    expect(rarityInk(4)).toBe(RARITY_INK[4]);
    expect(rarityInk(5)).toBe(RARITY_INK[5]);
    expect(rarityInk(9)).toBe(RARITY_INK[5]);
    const plain = itemArt({ slot: "waffe", ilvl: 5 }, "m");
    const named = itemArt({ id: `a&"<`, slot: "waffe", ilvl: 5, quality: 4, uniqueId: "fehlt" }, "w");
    expect(plain.figur).not.toContain("--selten");
    expect(named.figur).not.toContain("--selten");
    expect(named.figur).toContain("data-item=\"a&amp;&quot;&lt;\"");
    expect(named.kachel).toContain(`--selten:${RARITY_INK[4]}`);
    expect(plain.kachel).toContain(`--selten:${RARITY_INK[0]}`);
    expect(itemArt({ slot: "schild", ilvl: 30 }, "m").figur).toContain("#d95b38");
    expect(itemArt({ slot: "schild", ilvl: 33 }, "m").figur).toContain("#d95b38");
    expect(itemArt({ slot: "schild", ilvl: 22 }, "m").figur).toContain("#6fb3e0");
    expect(itemArt({ slot: "schild", ilvl: 5 }, "m").figur).toContain("#7aa35a");
    expect(itemArt({ slot: "schild", ilvl: 14 }, "m").figur).toContain("#4fb3b0");
    expect(oberteil("w", "id")).toContain(`${HEM.w.left},226`);
    expect(oberteil("m", "id")).toContain(`${HEM.m.left},222`);
  });

  it("zeichnet jede Klasse, beide Geschlechter und beide Hände", () => {
    for (const slot of GEAR_CLASSES) {
      for (const sex of ["m", "w"] as const) {
        for (const ilvl of [5, 14, 22, 28]) {
          const art = itemArt({ slot, ilvl, quality: 1 }, sex, { zier: true });
          expect(strokes(art.figur + art.kachel)).toBe(true);
          expect(art.kachel).toContain(`data-gear="${slot}"`);
          if (slot === "ring" || slot === "amulett") {
            expect(art.figur).toBe("");
          } else {
            expect(art.figur).toContain(`data-gear="${slot}"`);
            expect(art.figur).toContain('data-zier="1"');
            expect(art.figur).not.toContain("data-slot");
          }
          const quiet = itemArt({ slot, ilvl }, sex, { zier: false });
          expect(quiet.figur + quiet.kachel).not.toContain("data-zier");
        }
      }
    }
    const woman = itemArt({ slot: "ruestung", ilvl: 5 }, "w").figur;
    const man = itemArt({ slot: "ruestung", ilvl: 5 }, "m").figur;
    expect(woman).toContain(`${HEM.w.left},228`);
    expect(woman).toContain(`${HEM.w.right},160`);
    expect(man).toContain(`${HEM.m.left},224`);
    expect(man).toContain(`${HEM.m.right},160`);
    expect(woman).not.toBe(man);
    expect(itemArt({ slot: "beine", ilvl: 5 }, "w").figur).not.toBe(itemArt({ slot: "beine", ilvl: 5 }, "m").figur);
    expect(woman).toContain(`${ARMOR_ROOT.left - 4},${ARMOR_ROOT.y - 16}`);
    expect(covers(woman, ARMOR_ROOT.left, ARMOR_ROOT.y)).toBe(true);
    expect(covers(man, ARMOR_ROOT.right, ARMOR_ROOT.y)).toBe(true);
    const off = itemArt({ id: "rechts", slot: "waffe", ilvl: 5 }, "m", { hand: "off" });
    expect(off.figur).toContain(`translate(${FIST.right} ${FIST.y}) rotate(28) scale(-1 1)`);
    expect(off.figur).toContain('data-hand="off"');
    const main = itemArt({ id: "links", slot: "waffe", ilvl: 5 }, "m");
    expect(main.figur).toContain(`translate(${FIST.left} ${FIST.y}) rotate(-28) scale(1 1)`);
    expect(main.figur).not.toContain('data-hand="off"');
    expect(main.kachel).toContain(`translate(${FIST.left} ${FIST.y}) rotate(-14) scale(1 1)`);
    const axe = itemArt({ slot: "waffe", style: 1, ilvl: 5 }, "m", { hand: "off" });
    expect(axe.figur).toContain("M-3,-76");
    const thunderOff = itemArt({ slot: "waffe", uniqueId: "donnerkeil", ilvl: 22 }, "m", { hand: "off" });
    expect(thunderOff.figur).toContain("rotate(-26) scale(0.86)");
    const zweiArt = itemArt({ slot: "zweihand", ilvl: 5 }, "m");
    expect(zweiArt.figur).toContain('data-grip="2h"');
    expect(zweiArt.figur).toContain(`cx="${GRIP_2H.left.x}" cy="${GRIP_2H.left.y}"`);
    expect(zweiArt.figur).toContain(`cx="${GRIP_2H.right.x}" cy="${GRIP_2H.right.y}"`);
    expect(zweiArt.kachel).toContain("scale(1.4 1.4)");
    expect(zweiArt.kachel).toContain(`translate(${FIST.left} ${FIST.y})`);
    const shield = itemArt({ slot: "schild", ilvl: 5 }, "m").figur;
    const tile = itemArt({ slot: "schild", ilvl: 5 }, "m").kachel;
    expect(shield).toContain('data-schild="koerper"');
    expect(shield).not.toContain('r="27"');
    expect(shield).not.toContain(`cx="${FIST.right}"`);
    expect(shield).not.toContain("var(--haut)");
    expect(tile).not.toContain("var(--haut)");
    expect(tile).toContain('viewBox="108 104 88 184"');
    expect(shield).toContain("translate(170 188)");
    const body = /data-schild="koerper" d="([^"]+)"/.exec(shield)?.[1] ?? "";
    const tips = pathTips(body);
    expect(tips.top.x).toBeCloseTo(158, 0);
    expect(tips.bottom.x).toBeCloseTo(158, 0);
    expect(Math.abs(tips.top.x - tips.bottom.x)).toBeLessThanOrEqual(0.5);
    expect(tips.bottom.y - tips.top.y).toBeGreaterThanOrEqual(100);
    expect(tips.maxX - tips.minX).toBeGreaterThanOrEqual(60);
    expect(tips.minX).toBeGreaterThanOrEqual(10);
    expect(tips.maxX).toBeLessThanOrEqual(190);
    expect(tips.minY).toBeGreaterThanOrEqual(0);
    expect(tips.maxY).toBeLessThanOrEqual(296);
    expect(insidePath(body, FIST.right, FIST.y)).toBe(true);
    expect(insidePath(body, FIST.right - 10.5, FIST.y)).toBe(true);
    expect(insidePath(body, FIST.right, FIST.y + 10.5)).toBe(true);
    expect(insidePath(body, 128, 178)).toBe(true);
    expect(insidePath(body, FIST.left, FIST.y)).toBe(false);
    const gloves = itemArt({ slot: "handschuhe", ilvl: 5 }, "w").figur;
    expect(gloves).toContain(`r="${FIST.r + 1.5}"`);
    expect(FIST.r + 1.5).toBeLessThanOrEqual(FIST.r + 1.5);
    const boots = itemArt({ slot: "schuhe", ilvl: 5 }, "m").figur;
    expect(boots).toContain("99.5,264");
    expect(boots).toContain("100.5,264");
    expect(boots).toContain('data-foot="l"');
    expect(boots).toContain('data-foot="r"');
    const cape = itemArt({ slot: "umhang", ilvl: 5 }, "w").figur;
    expect(cape).toContain("M66,150");
    expect(cape).toContain("L162,240");
    expect(cape).toContain("38,240");
  });

  it("setzt die Ebenen, die Hände und die Höhenregel", () => {
    const look = PERSON_LOOK.Held3;
    const mid = equippedDoll({
      look,
      id: "mid",
      label: "Held3",
      height: 90,
      pieces: [{ id: "schwert", slot: "waffe", ilvl: 5 }],
    });
    expect(mid).toContain('data-slot="waffe"');
    expect(mid).not.toContain("data-zier");
    const tall = equippedDoll({
      look,
      id: "tall",
      label: "Held3",
      height: 100,
      happy: true,
      viewBox: "0 0 200 300",
      pieces: [{ slot: "umhang", ilvl: 5 }, { slot: "waffe", ilvl: 5 }],
    });
    expect(tall).toContain("data-zier");
    expect(tall).toContain('viewBox="0 0 200 300"');
    expect(tall.indexOf('data-slot="umhang"')).toBeLessThan(tall.indexOf('data-layer="haarHinten"'));
    expect(tall.indexOf('data-slot="waffe"')).toBeLessThan(tall.indexOf('data-layer="hals"'));
    const zwei = equippedDoll({
      look,
      id: "zwei",
      label: "Held3",
      height: 170,
      pieces: [
        { id: "stange", slot: "zweihand", ilvl: 5 },
        { id: "brett", slot: "schild", ilvl: 5 },
      ],
    });
    expect(zwei).toContain('data-slot="waffe"');
    expect(zwei).not.toContain('data-slot="nebenhand"');
    expect(zwei).toContain('data-anchor="waffe-hinten"');
    const pair = equippedDoll({
      look,
      id: "paar",
      label: "Held3",
      height: 170,
      pieces: [
        { id: "links", slot: "waffe", ilvl: 5 },
        { id: "rechts", slot: "waffe", ilvl: 5 },
        { id: "brett", slot: "schild", ilvl: 5 },
      ],
    });
    expect(pair).toContain('data-item="links"');
    expect(pair).toContain('data-item="rechts"');
    expect(pair).toContain('data-hand="off"');
    expect(pair).not.toContain('data-gear="schild"');
    const guarded = equippedDoll({
      look,
      id: "schild",
      label: "Held3",
      height: 60,
      pieces: [
        { slot: "waffe", ilvl: 5 },
        { slot: "schild", ilvl: 5 },
        { slot: "ring", ilvl: 5 },
        { slot: "amulett", ilvl: 5 },
        { slot: "ruestung", ilvl: 5 },
        { slot: "beine", ilvl: 5 },
        { slot: "schuhe", ilvl: 5 },
        { slot: "handschuhe", ilvl: 5 },
      ],
    });
    expect(guarded).toContain('data-slot="nebenhand"');
    expect(guarded).toContain('data-slot="ruestung"');
    expect(guarded).toContain('data-slot="handschuhe"');
    expect(guarded.indexOf('data-slot="waffe"')).toBeLessThan(guarded.indexOf('data-slot="handschuhe"'));
    expect(guarded.indexOf('data-slot="beine"')).toBeLessThan(guarded.indexOf('data-slot="schuhe"'));
    expect(guarded).not.toContain("data-zier");
    expect(guarded).not.toContain("amulett");
    const onlyCape = equippedDoll({
      look: PERSON_LOOK.Held2,
      id: "umhang",
      label: "Held2",
      height: 170,
      pieces: [{ slot: "umhang", ilvl: 14 }],
    });
    expect(onlyCape).toContain('data-slot="umhang"');
    expect(onlyCape).not.toContain('data-slot="waffe"');
  });

  it("legt den Kontaktbogen und die Zierteile fest", () => {
    const grid = contactGrid();
    expect(grid.map((area) => area.id)).toEqual([1, 2, 3, 4, 5]);
    expect(grid[0]?.rows.map((row) => row.slot)).toEqual([...GEAR_CLASSES]);
    expect(grid[0]?.rows[0]?.figures).toHaveLength(4);
    const edges = contactEdges();
    expect(edges.map((edge) => edge.key)).toContain("pony");
    expect(edges.map((edge) => edge.key)).toContain("lang");
    expect(edges.map((edge) => edge.key)).toContain("zweihand");
    expect(edges.map((edge) => edge.key)).toContain("zwei-einhand");
    const hairs = edges.filter((edge) => edge.key.startsWith("haar-"));
    expect(hairs).toHaveLength(10);
    const small = edges.find((edge) => edge.key === "hoehe-90");
    const mini = edges.find((edge) => edge.key === "hoehe-48");
    expect(small && mini).toBeTruthy();
    if (small && mini) {
      const quiet = equippedDoll({ look: small.look, id: small.key, label: small.who, height: small.height, pieces: small.pieces });
      const bare = equippedDoll({ look: mini.look, id: mini.key, label: mini.who, height: mini.height, pieces: mini.pieces });
      expect(quiet).not.toContain("data-zier");
      expect(quiet).toContain('data-slot="waffe"');
      expect(bare).not.toContain("data-slot");
    }
    for (const ilvl of [5, 14, 22]) {
      for (const slot of ["waffe", "schild", "umhang"] as const satisfies readonly GearClass[]) {
        const art = itemArt({ slot, ilvl }, "m");
        expect(art.figur).toContain('data-zier="1"');
        expect(ornamentSpan(art.figur)).toBeGreaterThanOrEqual(12);
      }
    }
    for (const slot of ["waffe", "schild", "umhang"] as const satisfies readonly GearClass[]) {
      expect(itemArt({ slot, ilvl: 28 }, "m").figur).toContain('data-zier="1"');
    }
  });

  it("liefert 3 deterministische, klar verschiedene Handwerks-Formen je Klasse (0.10.0)", () => {
    expect(gearStyle({})).toBe(0);
    const seenStyles = new Set<number>();
    for (let i = 0; i < 30; i += 1) {
      const id = `01TESTITEM00000000000000${String(i).padStart(2, "0")}`;
      const s = gearStyle({ id });
      expect(gearStyle({ id })).toBe(s);
      seenStyles.add(s);
    }
    expect(seenStyles).toEqual(new Set([0, 1, 2]));

    for (const slot of GEAR_CLASSES) {
      const tiles = ([0, 1, 2] as const).map((style) => itemArt({ slot, ilvl: 14, quality: 2, style }, "m"));
      for (const art of tiles) {
        expect(strokes(art.figur + art.kachel), slot).toBe(true);
      }
      expect(new Set(tiles.map((t) => t.kachel)).size, `${slot} kacheln`).toBe(3);
    }
  });
});

function strokes(markup: string): boolean {
  const drawing = markup.replace(/style="--selten:[^"]*"/g, "");
  if (drawing.includes("non-scaling-stroke")) {
    return false;
  }
  const widths = drawing.match(/stroke-width="[^"]*"/g) ?? [];
  if (widths.some((width) => width !== 'stroke-width="3"' && width !== 'stroke-width="4"')) {
    return false;
  }
  const paints = drawing.match(/stroke="[^"]*"/g) ?? [];
  return paints.every((paint) => paint === 'stroke="var(--kontur)"');
}

function covers(markup: string, x: number, y: number): boolean {
  return markup.split("<path").some((part) => {
    const d = /d="([^"]+)"/.exec(part)?.[1];
    if (!d) {
      return false;
    }
    const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      minX = Math.min(minX, nums[i] ?? 0);
      maxX = Math.max(maxX, nums[i] ?? 0);
      minY = Math.min(minY, nums[i + 1] ?? 0);
      maxY = Math.max(maxY, nums[i + 1] ?? 0);
    }
    return x >= minX && x <= maxX && y >= minY && y <= maxY;
  });
}

type Pt = { x: number; y: number };

function pathTips(d: string): { top: Pt; bottom: Pt; minX: number; maxX: number; minY: number; maxY: number } {
  const pts = pathSamples(d);
  let top = pts[0] ?? { x: 0, y: 0 };
  let bottom = top;
  let minX = top.x;
  let maxX = top.x;
  for (const point of pts) {
    if (point.y < top.y) {
      top = point;
    }
    if (point.y > bottom.y) {
      bottom = point;
    }
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
  }
  return { top, bottom, minX, maxX, minY: top.y, maxY: bottom.y };
}

function insidePath(d: string, x: number, y: number): boolean {
  const pts = pathSamples(d);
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

function pathSamples(d: string): Pt[] {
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
      for (let step = 1; step <= 24; step += 1) {
        const t = step / 24;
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
      for (let step = 1; step <= 24; step += 1) {
        const t = step / 24;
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

function ornamentSpan(markup: string): number {
  const found = /data-zier="1" transform="translate\([0-9. -]+\) rotate\([0-9. -]+\)" d="([^"]+)"/.exec(markup);
  const d = found?.[1] ?? "";
  const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = nums[i] ?? 0;
    const y = nums[i + 1] ?? 0;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return Math.min(maxX - minX, maxY - minY);
}
