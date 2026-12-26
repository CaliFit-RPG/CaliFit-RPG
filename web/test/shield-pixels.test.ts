import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PERSON_LOOK, type DollLook } from "../src/bilderbuch/colors";
import { dollMarkup } from "../src/bilderbuch/doll";
import { itemArt } from "../src/bilderbuch/gear/art";
import { equippedDoll } from "../src/bilderbuch/gear/wear";
import { FIST } from "../src/bilderbuch/parts/arme";

const SHOTS = join(tmpdir(), "califit-artifacts");
const O4 = `stroke="var(--kontur)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"`;
const O3 = `stroke="var(--kontur)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

/** Eingefrorene Grundform 0.8.0: Kreis Radius 27 und Faustkreis auf dem Schild. */
function oldShield(zier: boolean): string {
  const fill = (color: string, stroke: "4" | "3" = "4") => `fill="${color}" ${stroke === "4" ? O4 : O3}`;
  const gem = zier
    ? `<path data-zier="1" transform="translate(166 180) rotate(28)" d="M0,-9 C-8,-3 -8,6 0,9 C8,6 8,-3 0,-9 Z M0,-6 V7" ${fill("#d4693a", "3")}/>`
    : "";
  return `<g data-gear="schild"><circle cx="152" cy="192" r="27" ${fill("#7aa35a")}/><circle cx="152" cy="192" r="18" ${fill("#8a5a36", "3")}/>${gem}<circle cx="${FIST.right}" cy="${FIST.y}" r="${FIST.r}" fill="var(--haut)" ${O4}/></g>`;
}

function sheet(inner: string): string {
  return `<svg class="doll" viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
}

function hostCss(look: DollLook): string {
  return `#host{--haut:#f6d2b4;--haut-schatten:color-mix(in srgb,#f6d2b4 86%,#3a2416);--wange:#f3907e;--kontur:#3a2416;--haar:${look.hairColor};--haar-schatten:color-mix(in srgb,${look.hairColor} 78%,#3a2416);--oberteil:${look.top};--oberteil-schatten:color-mix(in srgb,${look.top} 78%,#3a2416);--hose:${look.pants};--hose-schatten:color-mix(in srgb,${look.pants} 78%,#3a2416);--schuhe:${look.shoes};--schuhe-schatten:color-mix(in srgb,${look.shoes} 78%,#3a2416);--augen:${look.eye};--band:#f2b31c;--perle:#f15a12}`;
}

type Report = {
  bareChanged: number;
  changed: number;
  outside: number;
  skinInFist: number;
  skinOnWeapon: number;
  overflow: number;
  manOutside: number;
  manSkinInFist: number;
};

describe("Schild-Pixeldiff 0.8.1", () => {
  let page: Page;

  beforeAll(async () => {
    mkdirSync(SHOTS, { recursive: true });
    const browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
  });

  afterAll(async () => {
    await page?.context().browser()?.close();
  });

  for (const height of [915, 892] as const) {
    it(`lässt die Figur bei 412×${height} außerhalb der Schildmaske unverändert`, async () => {
      await page.setViewportSize({ width: 412, height });
      const held2 = PERSON_LOOK.Held2;
      const held3 = PERSON_LOOK.Held3;
      const bare = dollMarkup({ look: held2, id: "frisch", label: "Held2" });
      const before = dollMarkup({ look: held2, id: "figur", label: "Held2", slots: { nebenhand: oldShield(true) } });
      const after = equippedDoll({
        look: held2,
        id: "figur",
        label: "Held2",
        height: 170,
        pieces: [{ slot: "schild", ilvl: 5 }],
      });
      const manBefore = dollMarkup({
        look: held3,
        id: "mann",
        label: "Held3",
        slots: { nebenhand: oldShield(true) },
      });
      const manAfter = equippedDoll({
        look: held3,
        id: "mann",
        label: "Held3",
        height: 170,
        pieces: [{ slot: "schild", ilvl: 5 }],
      });
      const report = await page.evaluate(compare, {
        css: hostCss(held2),
        bare,
        before,
        after,
        oldItem: sheet(oldShield(true)),
        newItem: sheet(itemArt({ slot: "schild", ilvl: 5 }, held2.sex).figur),
        manCss: hostCss(held3),
        manBefore,
        manAfter,
        manItemOld: sheet(oldShield(true)),
        manItemNew: sheet(itemArt({ slot: "schild", ilvl: 5 }, held3.sex).figur),
        fistX: FIST.right * 2,
        fistY: FIST.y * 2,
        weaponX: FIST.left * 2,
      });
      expect(report.bareChanged, JSON.stringify(report)).toBe(0);
      expect(report.outside, JSON.stringify(report)).toBe(0);
      expect(report.changed).toBeGreaterThan(0);
      expect(report.skinInFist, JSON.stringify(report)).toBe(0);
      expect(report.skinOnWeapon).toBeGreaterThan(0);
      expect(report.overflow).toBeLessThanOrEqual(1);
      expect(report.manOutside, JSON.stringify(report)).toBe(0);
      expect(report.manSkinInFist).toBe(0);
      await page.screenshot({ path: `${SHOTS}/p2b-schild-held2-412x${height}.png` });
    });
  }

  it("lässt auf Schild- und Rüstungskacheln oben und unten Luft", async () => {
    const shield = itemArt({ slot: "schild", ilvl: 5, quality: 1 }, "w");
    const plate = itemArt({ slot: "ruestung", ilvl: 5, quality: 1 }, "w");
    const coast = itemArt({ slot: "schild", ilvl: 14, quality: 2 }, "m");
    const panzer = itemArt({ slot: "ruestung", ilvl: 18, quality: 4, uniqueId: "wellenschild" }, "w");
    const panzerMan = itemArt({ slot: "ruestung", ilvl: 18, quality: 4, uniqueId: "wellenschild" }, "m");
    const report = await page.evaluate(tileAir, {
      tiles: [shield.kachel, plate.kachel, coast.kachel, panzer.kachel, panzerMan.kachel],
    });
    expect(report).toEqual([
      { top: 0, bottom: 0 },
      { top: 0, bottom: 0 },
      { top: 0, bottom: 0 },
      { top: 0, bottom: 0 },
      { top: 0, bottom: 0 },
    ]);
  });
});

async function tileAir(input: { tiles: string[] }): Promise<{ top: number; bottom: number }[]> {
  const out: { top: number; bottom: number }[] = [];
  for (const markup of input.tiles) {
    const host = document.createElement("div");
    host.innerHTML = markup;
    const svg = host.querySelector("svg");
    if (!(svg instanceof SVGSVGElement)) {
      throw new Error("kachel");
    }
    svg.setAttribute("width", "64");
    svg.setAttribute("height", "64");
    const xml = new XMLSerializer().serializeToString(svg);
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("canvas");
    }
    ctx.clearRect(0, 0, 64, 64);
    ctx.drawImage(img, 0, 0, 64, 64);
    URL.revokeObjectURL(url);
    const data = ctx.getImageData(0, 0, 64, 64).data;
    const band = (y0: number, y1: number) => {
      let hits = 0;
      for (let y = y0; y < y1; y += 1) {
        for (let x = 0; x < 64; x += 1) {
          if ((data[(y * 64 + x) * 4 + 3] ?? 0) > 20) {
            hits += 1;
          }
        }
      }
      return hits;
    };
    out.push({ top: band(0, 10), bottom: band(52, 64) });
  }
  return out;
}

async function compare(input: {
  css: string;
  bare: string;
  before: string;
  after: string;
  oldItem: string;
  newItem: string;
  manCss: string;
  manBefore: string;
  manAfter: string;
  manItemOld: string;
  manItemNew: string;
  fistX: number;
  fistY: number;
  weaponX: number;
}): Promise<Report> {
  const w = 400;
  const h = 600;
  const style = document.createElement("style");
  document.documentElement.replaceChildren(document.createElement("head"), document.createElement("body"));
  document.head.append(style);
  const host = document.createElement("div");
  host.id = "host";
  document.body.append(host);

  const paint = async (markup: string) => {
    host.innerHTML = markup;
    const svg = host.querySelector("svg");
    if (!(svg instanceof SVGSVGElement)) {
      throw new Error("svg");
    }
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const live = [...svg.querySelectorAll("*")];
    const copy = [...clone.querySelectorAll("*")];
    for (let i = 0; i < live.length; i += 1) {
      const el = live[i];
      const node = copy[i];
      if (!(el instanceof Element) || !(node instanceof Element)) {
        continue;
      }
      const cs = getComputedStyle(el);
      const fill = el.getAttribute("fill");
      const stroke = el.getAttribute("stroke");
      if (fill !== null && fill.startsWith("var(")) {
        node.setAttribute("fill", cs.fill);
      }
      if (stroke !== null && stroke.startsWith("var(")) {
        node.setAttribute("stroke", cs.stroke);
      }
    }
    clone.setAttribute("width", "400");
    clone.setAttribute("height", "600");
    const xml = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("canvas");
    }
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    return ctx.getImageData(0, 0, w, h).data;
  };

  const count = (before: Uint8ClampedArray, after: Uint8ClampedArray, oldItem: Uint8ClampedArray, newItem: Uint8ClampedArray) => {
    const solid = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p += 1) {
      if ((oldItem[p * 4 + 3] ?? 0) > 20 || (newItem[p * 4 + 3] ?? 0) > 20) {
        solid[p] = 1;
      }
    }
    const mask = new Uint8Array(w * h);
    const radius = 4;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (solid[y * w + x] !== 1) {
          continue;
        }
        for (let dy = -radius; dy <= radius; dy += 1) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) {
            continue;
          }
          for (let dx = -radius; dx <= radius; dx += 1) {
            if (dx * dx + dy * dy > radius * radius) {
              continue;
            }
            const xx = x + dx;
            if (xx < 0 || xx >= w) {
              continue;
            }
            mask[yy * w + xx] = 1;
          }
        }
      }
    }
    let changed = 0;
    let outside = 0;
    for (let p = 0; p < w * h; p += 1) {
      const i = p * 4;
      if (before[i] !== after[i] || before[i + 1] !== after[i + 1] || before[i + 2] !== after[i + 2] || before[i + 3] !== after[i + 3]) {
        changed += 1;
        if (mask[p] !== 1) {
          outside += 1;
        }
      }
    }
    const skin = (data: Uint8ClampedArray, cx: number, cy: number, r: number) => {
      let hits = 0;
      for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y += 1) {
        for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x += 1) {
          const dx = x - cx;
          const dy = y - cy;
          if (dx * dx + dy * dy > r * r) {
            continue;
          }
          const i = (y * w + x) * 4;
          const dr = (data[i] ?? 0) - 246;
          const dg = (data[i + 1] ?? 0) - 210;
          const db = (data[i + 2] ?? 0) - 180;
          if (dr * dr + dg * dg + db * db < 28 * 28 && (data[i + 3] ?? 0) > 200) {
            hits += 1;
          }
        }
      }
      return hits;
    };
    return {
      changed,
      outside,
      skinInFist: skin(after, input.fistX, input.fistY, 16),
      skinOnWeapon: skin(after, input.weaponX, input.fistY, 10),
    };
  };

  style.textContent = `html,body{margin:0;background:#f3e6c8}${input.css}svg.doll{width:400px;height:600px;display:block}`;
  const bareA = await paint(input.bare);
  const bareB = await paint(input.bare);
  let bareChanged = 0;
  for (let i = 0; i < bareA.length; i += 1) {
    if (bareA[i] !== bareB[i]) {
      bareChanged += 1;
    }
  }
  const held2 = count(await paint(input.before), await paint(input.after), await paint(input.oldItem), await paint(input.newItem));
  style.textContent = `html,body{margin:0;background:#f3e6c8}${input.manCss}svg.doll{width:400px;height:600px;display:block}`;
  const man = count(await paint(input.manBefore), await paint(input.manAfter), await paint(input.manItemOld), await paint(input.manItemNew));
  style.textContent = `html,body{margin:0;background:#f3e6c8}${input.css}svg.doll{width:400px;height:600px;display:block}`;
  host.innerHTML = input.after;
  return {
    bareChanged,
    changed: held2.changed,
    outside: held2.outside,
    skinInFist: held2.skinInFist,
    skinOnWeapon: held2.skinOnWeapon,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    manOutside: man.outside,
    manSkinInFist: man.skinInFist,
  };
}
