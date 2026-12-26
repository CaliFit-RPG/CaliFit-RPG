import { chromium } from "@playwright/test";
import { describe, expect, it } from "vitest";
import { HC, SKIN, sampleLook } from "../src/bilderbuch/colors";
import { dollMarkup } from "../src/bilderbuch/doll";
import { haarVorne, isCurls } from "../src/bilderbuch/parts/haar-vorne";

describe("Locken schließen die Stirn", () => {
  it("behält die Haar-ID und ändert nur m/3", () => {
    expect(isCurls("m", 3)).toBe(true);
    expect(isCurls("m", 0)).toBe(false);
    expect(isCurls("w", 3)).toBe(false);
    for (const sex of ["m", "w"] as const) {
      for (const hair of [0, 1, 2, 3, 4] as const) {
        for (const hairColor of HC) {
          const look = { ...sampleLook(sex, hair), hairColor };
          const markup = dollMarkup({ look, id: `${sex}${hair}`, label: `${sex} ${hair}` });
          if (sex === "m" && hair === 3) {
            expect(markup).toContain('cx="90" cy="60"');
            expect(markup).not.toBe(markup.replace(haarVorne("m", 3, `${sex}${hair}`), oldCurls()));
          } else {
            expect(markup).not.toContain('cx="90" cy="60"');
          }
        }
      }
    }
  });

  it("lässt im Stirnband höchstens 100 Hautpixel und sonst nichts", async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
    try {
      for (const hairColor of HC) {
        const look = { ...sampleLook("m", 3), hairColor };
        const id = "locken";
        const next = dollMarkup({ look, id, label: "Locken" });
        const prev = next.replace(haarVorne("m", 3, id), oldCurls());
        const report = await page.evaluate(compare, {
          prev,
          next,
          oldHair: hairSvg(oldCurls()),
          newHair: hairSvg(haarVorne("m", 3, id)),
          css: hostCss(hairColor),
        });
        expect(report.beforeSkin, JSON.stringify(report)).toBeGreaterThan(2000);
        expect(report.skin, JSON.stringify(report)).toBeLessThanOrEqual(100);
        expect(report.outside).toBe(0);
        expect(report.changed).toBeGreaterThan(0);
      }
      const still = await page.evaluate(compare, {
        prev: dollMarkup({ look: sampleLook("m", 0), id: "gleich", label: "gleich" }),
        next: dollMarkup({ look: sampleLook("m", 0), id: "gleich", label: "gleich" }),
        oldHair: "<svg></svg>",
        newHair: "<svg></svg>",
        css: hostCss(HC[0]),
      });
      expect(still.changed).toBe(0);
    } finally {
      await browser.close();
    }
  });
});

function oldCurls(): string {
  const rings: ReadonlyArray<readonly [number, number, number]> = [
    [40, 104, 18], [34, 80, 18], [50, 54, 20], [76, 34, 22], [104, 28, 22], [130, 36, 22], [152, 56, 20], [166, 82, 18], [160, 106, 18],
    [62, 86, 16], [86, 80, 16], [112, 82, 16], [138, 86, 16],
  ];
  const outline = rings.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + 2}" fill="var(--kontur)"/>`).join("");
  const shade = rings.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r - 0.5}" fill="var(--haar-schatten)"/>`).join("");
  const light = rings.map(([x, y, r]) => `<circle cx="${x - 2}" cy="${y - 3}" r="${r - 4}" fill="var(--haar)"/>`).join("");
  const lines = rings.slice(9).map(([x, y]) => `<path d="M${x - 8},${y + 4} Q${x},${y + 10} ${x + 8},${y + 4}" fill="none" stroke="var(--kontur)" stroke-width="2.5" stroke-linecap="round"/>`).join("");
  return `<g class="layer-haar-vorne" data-layer="haarVorne" transform="translate(100,40) scale(1.09,1.07) translate(-100,-40)">${outline}${shade}${light}${lines}</g>`;
}

function hairSvg(layer: string): string {
  return `<svg class="doll" viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg">${layer}</svg>`;
}

function hostCss(hair: string): string {
  return `#host{--haut:${SKIN};--haut-schatten:#e0b89a;--wange:#f3907e;--kontur:#3a2416;--haar:${hair};--haar-schatten:#5a3418;--oberteil:#7aa35a;--hose:#8a5a36;--schuhe:#5a3a22;--augen:#3d6fb6;--band:#f2b31c;--perle:#f15a12}`;
}

function compare(input: { prev: string; next: string; oldHair: string; newHair: string; css: string }): Promise<{ skin: number; beforeSkin: number; outside: number; changed: number }> {
  const w = 400;
  const h = 600;
  document.documentElement.replaceChildren(document.createElement("head"), document.createElement("body"));
  const style = document.createElement("style");
  style.textContent = `html,body{margin:0;background:transparent}${input.css}svg.doll{width:400px;height:600px;display:block}`;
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
  return (async () => {
    const before = await paint(input.prev);
    const after = await paint(input.next);
    const oldA = await paint(input.oldHair);
    const newA = await paint(input.newHair);
    const solid = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p += 1) {
      if ((oldA[p * 4 + 3] ?? 0) > 20 || (newA[p * 4 + 3] ?? 0) > 20) {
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
          const span = Math.floor(Math.sqrt(radius * radius - dy * dy));
          for (let dx = -span; dx <= span; dx += 1) {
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
    const tone = (data: Uint8ClampedArray, x: number, y: number) => {
      const i = (y * w + x) * 4;
      const dr = (data[i] ?? 0) - 246;
      const dg = (data[i + 1] ?? 0) - 210;
      const db = (data[i + 2] ?? 0) - 180;
      return (data[i + 3] ?? 0) > 200 && dr * dr + dg * dg + db * db < 40 * 40;
    };
    const largest = (hit: (x: number, y: number) => boolean) => {
      let best = 0;
      const seen = new Uint8Array(w * h);
      for (let y = 88; y < 144; y += 1) {
        for (let x = 112; x < 288; x += 1) {
          const start = y * w + x;
          if (!hit(x, y) || seen[start] === 1) {
            continue;
          }
          const stack = [start];
          seen[start] = 1;
          let count = 0;
          while (stack.length > 0) {
            const p = stack.pop() ?? 0;
            count += 1;
            const px = p % w;
            const py = Math.floor(p / w);
            for (const n of [p - 1, p + 1, p - w, p + w]) {
              const nx = n % w;
              const ny = Math.floor(n / w);
              if (nx < 112 || nx >= 288 || ny < 88 || ny >= 144 || seen[n] === 1 || !hit(nx, ny)) {
                continue;
              }
              if (Math.abs(nx - px) + Math.abs(ny - py) !== 1) {
                continue;
              }
              seen[n] = 1;
              stack.push(n);
            }
          }
          if (count > best) {
            best = count;
          }
        }
      }
      return best;
    };
    return { skin: largest((x, y) => tone(after, x, y)), beforeSkin: largest((x, y) => tone(before, x, y)), outside, changed };
  })();
}
