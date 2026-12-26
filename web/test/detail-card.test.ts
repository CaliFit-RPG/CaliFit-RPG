import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, expect as shown } from "@playwright/test";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { placeCard, type CardBox } from "../src/ui/detail-card";
import { statSpoken, type CompareStat } from "../src/ui/gear-screen-model";

const view: CardBox = { left: 0, top: 0, width: 360, height: 640 };

function inside(card: { left: number; top: number; width: number }, height: number, bounds: CardBox): boolean {
  return card.left >= bounds.left + 16 - 0.5 && card.top >= bounds.top + 16 - 0.5 && card.left + card.width <= bounds.left + bounds.width - 16 + 0.5 && card.top + height <= bounds.top + bounds.height - 16 + 0.5;
}

describe("Detailkarte klemmt", () => {
  it("bleibt an allen vier Ecken im Slot", () => {
    const corners = [
      { left: 0, top: 0, width: 72, height: 72 },
      { left: 288, top: 0, width: 72, height: 72 },
      { left: 0, top: 560, width: 72, height: 72 },
      { left: 288, top: 560, width: 72, height: 72 },
    ];
    for (const anchor of corners) {
      const placed = placeCard(anchor, { width: 280, height: 220 }, view);
      expect(inside(placed, 220, view), JSON.stringify({ anchor, placed })).toBe(true);
      expect(placed.width).toBeLessThanOrEqual(280);
    }
  });

  it("nutzt auf einem breiten Schirm höchstens 280 px", () => {
    const wide: CardBox = { left: 40, top: 20, width: 480, height: 800 };
    const placed = placeCard({ left: 80, top: 100, width: 72, height: 72 }, { width: 400, height: 180 }, wide);
    expect(placed.width).toBe(280);
    expect(inside(placed, 180, wide)).toBe(true);
  });

  it("wird im Querformat bis 440 px breit", () => {
    const wide: CardBox = { left: 0, top: 60, width: 480, height: 184 };
    const placed = placeCard({ left: 80, top: 80, width: 72, height: 72 }, { width: 440, height: 144 }, wide, 16, 440);
    expect(placed.width).toBe(440);
    expect(inside(placed, 144, wide)).toBe(true);
  });
});

describe("gesprochener Wert", () => {
  const row = (tone: CompareStat["tone"], delta: number, asleep = false): CompareStat => ({
    key: "life",
    mine: 12,
    theirs: 12 - delta,
    delta,
    asleep,
    tone,
  });

  it("nennt das getragene Stück ohne gleich", () => {
    expect(statSpoken("Leben", row("same", 0), true)).toBe("Leben 12");
    expect(statSpoken("Leben", row("same", 0, true), true)).toBe("Leben 12, schläft noch");
  });

  it("behält den Strich, wenn ein anderes Stück gleich stark ist", () => {
    expect(statSpoken("Leben", row("same", 0), false)).toBe("Leben 12, gleich");
    expect(statSpoken("Leben", row("up", 8), false)).toBe("Leben 12, besser um 8");
    expect(statSpoken("Leben", row("down", -4), false)).toBe("Leben 12, schlechter um 4");
  });
});

describe("Detailkarten-Hülle", () => {
  it("öffnet, klemmt und schließt ohne Wissen über den Inhalt", async () => {
    const bundled = await build({
      stdin: {
        contents: `
          import { render } from "preact";
          import { useRef, useState } from "preact/hooks";
          import { DetailCard } from "./detail-card";
          function Harness() {
            const ref = useRef(null);
            const focusRef = useRef(null);
            const [open, setOpen] = useState(false);
            const [focusOpen, setFocusOpen] = useState(false);
            return (
              <div class="shell">
                <header>Kopf</header>
                <button ref={ref} id="trigger" type="button" onClick={() => setOpen((value) => !value)}>Öffnen</button>
                <button
                  ref={focusRef}
                  id="focus-preview"
                  type="button"
                  onClick={() => setFocusOpen(true)}
                  onFocus={(e) => {
                    if (e.currentTarget.dataset.detailClosed !== "1") {
                      setFocusOpen(true);
                    }
                  }}
                >
                  Vorschau
                </button>
                <div class="band-wrap"></div>
                {open ? (
                  <DetailCard anchor={ref.current} label="Probe" onClose={() => setOpen(false)} footer={<span>Fuß</span>}>
                    <p>Inhalt</p>
                  </DetailCard>
                ) : null}
                {focusOpen ? (
                  <DetailCard anchor={focusRef.current} label="FokusProbe" onClose={() => setFocusOpen(false)} footer={<span>Fuß</span>}>
                    <p>FokusInhalt</p>
                  </DetailCard>
                ) : null}
              </div>
            );
          }
          render(<Harness />, document.getElementById("root"));
        `,
        resolveDir: fileURLToPath(new URL("../src/ui/", import.meta.url)),
        loader: "tsx",
      },
      bundle: true,
      format: "iife",
      write: false,
      jsx: "automatic",
      jsxImportSource: "preact",
      plugins: [
        {
          name: "css-leer",
          setup(result) {
            result.onLoad({ filter: /\.css$/ }, () => ({ contents: "", loader: "js" }));
          },
        },
      ],
    });
    const css = readFileSync(new URL("../src/ui/detail-card.css", import.meta.url), "utf8");
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
    try {
      await page.setContent(`<!doctype html><style>
        :root { --parchment:#efe1c4; --gold:#b8893f; --dark:#3a2415; --ink:#2b1d12; --orange:#e07a2f; --xp-gold:#f0a91a; --grass:#1E8348; --white:#fff; }
        body { margin: 0; }
        .shell { width: 100vw; height: 100vh; }
        header { height: 48px; }
        .band-wrap { position: fixed; left: 0; right: 0; bottom: 0; height: 54px; }
        #trigger { position: absolute; width: 72px; height: 72px; }
        ${css}
      </style><div id="root"></div><script>${bundled.outputFiles[0]?.text ?? ""}</script>`);
      const trigger = page.locator("#trigger");
      const card = page.getByRole("dialog", { name: "Probe" });
      const corners = [
        { left: "0px", top: "48px" },
        { left: "288px", top: "48px" },
        { left: "0px", top: "500px" },
        { left: "288px", top: "500px" },
      ];
      for (const corner of corners) {
        await trigger.evaluate((node, place) => {
          node.style.left = place.left;
          node.style.top = place.top;
        }, corner);
        await trigger.click();
        await shown(card).toBeVisible();
        expect(await card.getAttribute("aria-modal")).toBeNull();
        await shown(card).toContainText("Inhalt");
        const box = await card.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(15);
        expect(box!.y).toBeGreaterThanOrEqual(15);
        expect(box!.x + box!.width).toBeLessThanOrEqual(360 - 15);
        expect(box!.y + box!.height).toBeLessThanOrEqual(640 - 15);
        await page.getByRole("button", { name: "Schließen" }).click();
        await shown(card).toHaveCount(0);
        await shown(trigger).toBeFocused();
      }
      await trigger.click();
      await page.locator("header").click();
      await shown(card).toHaveCount(0);
      await shown(trigger).toBeFocused();
      await trigger.click();
      await trigger.click();
      await shown(card).toHaveCount(0);
      await trigger.click();
      await page.keyboard.press("Escape");
      await shown(card).toHaveCount(0);
      await shown(trigger).toBeFocused();
      await shown(page.getByRole("dialog")).toHaveCount(0);

      // Focus-Restore darf Vorschau-Karte nach Schließen per Escape oder × nicht erneut öffnen
      const focusTrigger = page.locator("#focus-preview");
      const focusCard = page.getByRole("dialog", { name: "FokusProbe" });
      await focusTrigger.click();
      await shown(focusCard).toBeVisible();
      await page.keyboard.press("Escape");
      await page.waitForTimeout(30);
      await shown(focusCard).toHaveCount(0);
      await shown(focusTrigger).toBeFocused();

      await focusTrigger.click();
      await shown(focusCard).toBeVisible();
      await focusCard.getByRole("button", { name: "Schließen" }).click();
      await page.waitForTimeout(30);
      await shown(focusCard).toHaveCount(0);
      await shown(focusTrigger).toBeFocused();
    } finally {
      await browser.close();
    }
  });
});
