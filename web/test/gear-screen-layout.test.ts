import { readFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import { describe, expect, it } from "vitest";
import { PERSON_LOOK } from "../src/bilderbuch/colors";
import { GEAR_CLASSES, itemArt, type GearClass } from "../src/bilderbuch/gear/art";
import { equippedDoll } from "../src/bilderbuch/gear/wear";

const css = readFileSync(new URL("../src/ui/gear-screen.css", import.meta.url), "utf8");

describe("Ausrüstungsplätze halten die Kachel", () => {
  it("setzt den Platz auf verdeckte, eingepasste Kacheln", () => {
    expect(block(css, ".gear-slot")).toMatch(/overflow:\s*hidden/);
    expect(block(css, ".gear-slot .gear-art")).toMatch(/position:\s*absolute/);
    expect(block(css, ".gear-tile")).not.toMatch(/position:\s*absolute/);
    expect(css).toContain(".gear-slot .gear-art > span:not(.gear-2h)");
  });

  it("lässt das 2H-Abzeichen im angelegten Waffenslot kompakt und verdeckt nicht das Waffensymbol", async () => {
    const art = itemArt({ slot: "zweihand", ilvl: 3, quality: 2 }, "m");
    const html = `<div class="gear-slot is-worn" data-slot="zweihand"><span class="gear-art"><span>${art.kachel}</span><span class="gear-2h">2H</span></span></div>`;
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
    try {
      await page.setContent(`<!doctype html><style>*{box-sizing:border-box}body{margin:16px}${css}</style>${html}`);
      const box = await page.evaluate(() => {
        const slot = document.querySelector(".gear-slot")!.getBoundingClientRect();
        const badge = document.querySelector(".gear-2h")!.getBoundingClientRect();
        const svg = document.querySelector("svg.kachel")!.getBoundingClientRect();
        return {
          slotW: slot.width,
          slotH: slot.height,
          badgeW: badge.width,
          badgeH: badge.height,
          svgW: svg.width,
          svgH: svg.height,
        };
      });
      expect(box.svgW).toBeGreaterThan(40);
      expect(box.svgH).toBeGreaterThan(40);
      expect(box.badgeW).toBeLessThan(32);
      expect(box.badgeH).toBeLessThan(22);
      expect(box.badgeW).toBeLessThan(box.slotW * 0.5);
      expect(box.badgeH).toBeLessThan(box.slotH * 0.4);
    } finally {
      await browser.close();
    }
  });

  it("rendert jede Klasse innerhalb des Platzes", async () => {
    const report = await draw(classes());
    expect(report.filter((row) => !row.inside)).toEqual([]);
    for (const row of report) {
      expect(row.vw).toBeGreaterThan(0);
      expect(row.vh).toBeGreaterThanOrEqual(50);
    }
    const shield = report.find((row) => row.slot === "schild");
    const weapon = report.find((row) => row.slot === "waffe");
    const plate = report.find((row) => row.slot === "ruestung");
    expect(shield?.vh).toBeLessThanOrEqual(66.5);
    expect(shield?.vh).toBeGreaterThanOrEqual(53);
    expect(weapon?.vh).toBeLessThanOrEqual(66.5);
    expect(plate?.vh).toBeGreaterThanOrEqual(53);
  });

  it("ändert die Figur nur in der Anzeigegröße", () => {
    const held2 = PERSON_LOOK.Held2;
    const pieces = [{ slot: "schild" as const, ilvl: 5 }];
    const small = equippedDoll({ look: held2, id: "figur", label: "Held2", height: 170, pieces });
    const large = equippedDoll({ look: held2, id: "figur", label: "Held2", height: 200, pieces });
    expect(large).toBe(small);
    expect(small).toContain("M158,140");
  });

  it("lässt Beutelkachel und Figur pixelgleich", async () => {
    const art = itemArt({ slot: "schild", ilvl: 14, quality: 1 }, "w");
    const tile = `<button class="gear-tile"><span class="gear-art"><span>${art.kachel}</span></span></button>`;
    const legacy = css
      .replace("border-style: dashed;\n  overflow: hidden;", "border-style: dashed;")
      .replace(/\.gear-slot \.gear-art \{[^}]*\}\n\n/, "")
      .replace(/\.gear-slot \.gear-art > span \{[^}]*\}\n\n/, "");
    expect(legacy).not.toContain("inset: 0");
    const bag = await pixels(tile, css, legacy);
    expect(bag).toBe(0);
    const held2 = PERSON_LOOK.Held2;
    const doll = equippedDoll({
      look: held2,
      id: "figur",
      label: "Held2",
      height: 170,
      pieces: [{ slot: "schild", ilvl: 5 }],
    });
    const host = `#host{--haut:#f6d2b4;--haut-schatten:#e0b89a;--kontur:#3a2416;--haar:${held2.hairColor};--haar-schatten:#8a6840;--oberteil:${held2.top};--oberteil-schatten:#6a4030;--hose:${held2.pants};--hose-schatten:#4a3020;--schuhe:${held2.shoes};--schuhe-schatten:#2a1a10;--augen:${held2.eye}}`;
    const figure = await pixels(`<div id="host">${doll}</div>`, `${host}${css}svg.doll{width:226px;height:340px}`, `${host}svg.doll{width:226px;height:340px}`);
    expect(figure).toBe(0);
  });
});

function classes(): string {
  const pieces: { slot: GearClass; uniqueId?: string }[] = GEAR_CLASSES.map((slot) => ({ slot }));
  pieces.push({ slot: "ruestung", uniqueId: "wellenschild" }, { slot: "amulett", uniqueId: "sturmherz" });
  return pieces
    .map((piece) => {
      const art = itemArt({ slot: piece.slot, ilvl: 14, quality: piece.uniqueId ? 4 : 1, uniqueId: piece.uniqueId }, "w");
      const name = piece.uniqueId === "wellenschild" ? `<b class="gear-name">Wellenpanzer</b>` : "";
      return `<div class="gear-slot" data-slot="${piece.uniqueId ?? piece.slot}"><span class="gear-art"><span>${art.kachel}</span>${name}</span></div>`;
    })
    .join("");
}

function block(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matches = source.match(new RegExp(`${escaped}\\s*\\{[^}]*\\}`, "g")) ?? [];
  return matches.join("\n");
}

async function draw(body: string): Promise<{ slot: string; vw: number; vh: number; inside: boolean }[]> {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
  try {
    return await measure(page, body);
  } finally {
    await browser.close();
  }
}

async function pixels(body: string, leftCss: string, rightCss: string): Promise<number> {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
  try {
    return await page.evaluate(diffPaint, { body, leftCss, rightCss });
  } finally {
    await browser.close();
  }
}

async function diffPaint(input: { body: string; leftCss: string; rightCss: string }): Promise<number> {
  const paint = async (rules: string) => {
    document.head.replaceChildren();
    document.body.replaceChildren();
    const style = document.createElement("style");
    style.textContent = `*{box-sizing:border-box}${rules}`;
    document.head.append(style);
    document.body.innerHTML = input.body;
    const svg = document.querySelector("svg");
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
    const box = svg.getBoundingClientRect();
    const width = Math.max(1, Math.round(box.width));
    const height = Math.max(1, Math.round(box.height));
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml;charset=utf-8" }));
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("canvas");
    }
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    URL.revokeObjectURL(url);
    return { width, height, data: ctx.getImageData(0, 0, width, height).data };
  };
  const left = await paint(input.leftCss);
  const right = await paint(input.rightCss);
  if (left.width !== right.width || left.height !== right.height) {
    return Math.abs(left.width - right.width) + Math.abs(left.height - right.height) + 1;
  }
  let changed = 0;
  for (let i = 0; i < left.data.length; i += 1) {
    if (left.data[i] !== right.data[i]) {
      changed += 1;
    }
  }
  return changed;
}

async function measure(page: Page, body: string): Promise<{ slot: string; vw: number; vh: number; inside: boolean }[]> {
  await page.setContent(`<!doctype html><style>*{box-sizing:border-box}body{margin:16px;display:flex;flex-wrap:wrap;gap:6px}${css}</style>${body}`);
  return page.evaluate(() =>
    [...document.querySelectorAll(".gear-slot")].map((slot) => {
      const svg = slot.querySelector("svg.kachel");
      const sb = slot.getBoundingClientRect();
      const vb = svg instanceof SVGSVGElement ? svg.getBoundingClientRect() : sb;
      return {
        slot: slot.getAttribute("data-slot") ?? "",
        vw: Number(vb.width.toFixed(1)),
        vh: Number(vb.height.toFixed(1)),
        inside: vb.width > 0 && vb.left >= sb.left - 0.5 && vb.right <= sb.right + 0.5 && vb.top >= sb.top - 0.5 && vb.bottom <= sb.bottom + 0.5,
      };
    }),
  );
}
