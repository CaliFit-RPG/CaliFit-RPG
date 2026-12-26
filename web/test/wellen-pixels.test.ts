import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PERSON_LOOK, type DollLook } from "../src/bilderbuch/colors";
import { dollMarkup } from "../src/bilderbuch/doll";
import { itemArt } from "../src/bilderbuch/gear/art";
import { equippedDoll } from "../src/bilderbuch/gear/wear";

const SHOTS = join(tmpdir(), "califit-artifacts");

function hostCss(look: DollLook): string {
  return `#host{--haut:#f6d2b4;--haut-schatten:color-mix(in srgb,#f6d2b4 86%,#3a2416);--wange:#f3907e;--kontur:#3a2416;--haar:${look.hairColor};--haar-schatten:color-mix(in srgb,${look.hairColor} 78%,#3a2416);--oberteil:${look.top};--oberteil-schatten:color-mix(in srgb,${look.top} 78%,#3a2416);--hose:${look.pants};--hose-schatten:color-mix(in srgb,${look.pants} 78%,#3a2416);--schuhe:${look.shoes};--schuhe-schatten:color-mix(in srgb,${look.shoes} 78%,#3a2416);--augen:${look.eye};--band:#f2b31c;--perle:#f15a12}`;
}

const PIECE = [{ id: "wellenschild", slot: "ruestung" as const, ilvl: 18, quality: 4 as const, uniqueId: "wellenschild" }];

describe("Wellenpanzer-Pixeldiff 0.8.1", () => {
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
    it(`ändert bei 412×${height} nur Pixel in der Rüstungsmaske`, async () => {
      await page.setViewportSize({ width: 412, height });
      const held2 = PERSON_LOOK.Held2;
      const held3 = PERSON_LOOK.Held3;
      const report = await page.evaluate(compare, {
        css: hostCss(held2),
        bare: dollMarkup({ look: held2, id: "figur", label: "Held2" }),
        after: equippedDoll({ look: held2, id: "figur", label: "Held2", height: 170, pieces: PIECE }),
        item: `<svg class="doll" viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg">${itemArt({ slot: "ruestung", ilvl: 18, quality: 4, uniqueId: "wellenschild" }, "w").figur}</svg>`,
        manCss: hostCss(held3),
        manBare: dollMarkup({ look: held3, id: "mann", label: "Held3" }),
        manAfter: equippedDoll({ look: held3, id: "mann", label: "Held3", height: 170, pieces: PIECE }),
        manItem: `<svg class="doll" viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg">${itemArt({ slot: "ruestung", ilvl: 18, quality: 4, uniqueId: "wellenschild" }, "m").figur}</svg>`,
      });
      expect(report.outside, JSON.stringify(report)).toBe(0);
      expect(report.changed).toBeGreaterThan(0);
      expect(report.manOutside, JSON.stringify(report)).toBe(0);
      expect(report.overflow).toBeLessThanOrEqual(1);
      writeFileSync(`${SHOTS}/p2b-panzer-pixeldiff-412x${height}.json`, `${JSON.stringify(report)}\n`);
      await page.screenshot({ path: `${SHOTS}/p2b-panzer-held2-412x${height}.png` });
      if (height === 915) {
        await page.evaluate(
          ({ markup, css }) => {
            const style = document.querySelector("style");
            if (style) {
              style.textContent = `html,body{margin:0;background:#f3e6c8}${css}svg.doll{width:400px;height:600px;display:block}`;
            }
            const host = document.querySelector("#host");
            if (host) {
              host.innerHTML = markup;
            }
          },
          { markup: equippedDoll({ look: held3, id: "mann", label: "Held3", height: 170, pieces: PIECE }), css: hostCss(held3) },
        );
        await page.screenshot({ path: `${SHOTS}/p2b-panzer-held3-412x915.png` });
      }
    });
  }
});

async function compare(input: {
  css: string;
  bare: string;
  after: string;
  item: string;
  manCss: string;
  manBare: string;
  manAfter: string;
  manItem: string;
}): Promise<{ outside: number; changed: number; manOutside: number; overflow: number }> {
  const w = 400;
  const h = 600;
  document.documentElement.replaceChildren(document.createElement("head"), document.createElement("body"));
  const style = document.createElement("style");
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
      if ((el.getAttribute("fill") ?? "").startsWith("var(")) {
        node.setAttribute("fill", cs.fill);
      }
      if ((el.getAttribute("stroke") ?? "").startsWith("var(")) {
        node.setAttribute("stroke", cs.stroke);
      }
    }
    clone.setAttribute("width", "400");
    clone.setAttribute("height", "600");
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml;charset=utf-8" }));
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
  const count = (before: Uint8ClampedArray, after: Uint8ClampedArray, item: Uint8ClampedArray) => {
    const solid = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p += 1) {
      if ((item[p * 4 + 3] ?? 0) > 20) {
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
            if (xx >= 0 && xx < w) {
              mask[yy * w + xx] = 1;
            }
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
    return { changed, outside };
  };
  style.textContent = `html,body{margin:0;background:#f3e6c8}${input.css}svg.doll{width:400px;height:600px;display:block}`;
  const held2 = count(await paint(input.bare), await paint(input.after), await paint(input.item));
  style.textContent = `html,body{margin:0;background:#f3e6c8}${input.manCss}svg.doll{width:400px;height:600px;display:block}`;
  const man = count(await paint(input.manBare), await paint(input.manAfter), await paint(input.manItem));
  style.textContent = `html,body{margin:0;background:#f3e6c8}${input.css}svg.doll{width:400px;height:600px;display:block}`;
  host.innerHTML = input.after;
  return {
    outside: held2.outside,
    changed: held2.changed,
    manOutside: man.outside,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}
