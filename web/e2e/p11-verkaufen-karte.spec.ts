import { mkdirSync } from "node:fs";
import { saleGold } from "../src/game/worn";
import { expect, test } from "./pixel8-fixture";
import { openGear, PIECES, PORTRAIT, TROPHY, WORN } from "./p11-verkaufen-seed";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("die Pille zeigt den Formelpreis und bleibt 56 hoch", async ({ page }) => {
  test.setTimeout(90_000);
  const prices = [1, 2, 3, 4].map((tier) => saleGold(60, tier as 1 | 2 | 3 | 4));
  for (const size of PORTRAIT) {
    await openGear(page, size, 60);
    for (const [index, piece] of PIECES.slice(0, 4).entries()) {
      await page.getByTestId(`gear-item-${piece.id}`).tap();
      const pill = page.getByTestId("gear-sell");
      await expect(pill).toBeVisible();
      await expect(pill).toHaveText(`+${prices[index]}`);
      await expect(pill).toHaveAttribute("aria-label", `Verkaufen, +${prices[index]}`);
      const box = await page.evaluate(() => {
        const pillBox = document.querySelector("[data-testid=gear-sell]")!.getBoundingClientRect();
        const check = document.querySelector(".detail-check")!.getBoundingClientRect();
        const card = document.querySelector("[data-testid=detail-card]")!.getBoundingClientRect();
        return {
          h: pillBox.height,
          gap: check.left - pillBox.right,
          cardX: card.x,
          cardRight: card.right,
          scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(box.h).toBeGreaterThanOrEqual(56);
      expect(box.gap).toBeGreaterThanOrEqual(48);
      expect(box.cardX).toBeGreaterThanOrEqual(16);
      expect(box.cardRight).toBeLessThanOrEqual(size.width - 16);
      expect(box.scroll).toBeLessThanOrEqual(1);
      if (index === 3) {
        console.log(`p10d pille ${size.width}x${size.height} h=${box.h.toFixed(1)} gap=${box.gap.toFixed(1)}`);
      }
      if (index === 3 && size.width === 412 && size.height === 915) {
        await page.screenshot({ path: `${SHOTS}/p11-pille-${size.width}x${size.height}.png`, animations: "disabled" });
      }
      await page.keyboard.press("Escape");
    }
    await page.getByTestId(`gear-item-${TROPHY.id}`).tap();
    await expect(page.getByTestId("detail-card")).toBeVisible();
    await expect(page.getByTestId("gear-sell")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByTestId(`gear-item-${WORN.id}`).tap();
    await expect(page.getByTestId("gear-sell")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByTestId("gear-slot-ring1").tap();
    await expect(page.getByTestId("gear-sell")).toHaveCount(0);
    await page.keyboard.press("Escape");
  }
});

test("lange Preise halten Abstand zum Haken", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PORTRAIT[2]);
  for (const top of [60, 120, 200, 300, 500]) {
    await openGear(page, PORTRAIT[2], top);
    await page.getByTestId(`gear-item-${PIECES[3].id}`).tap();
    const gap = await page.evaluate(() => {
      const pill = document.querySelector("[data-testid=gear-sell]")!.getBoundingClientRect();
      const check = document.querySelector(".detail-check")!.getBoundingClientRect();
      return { h: pill.height, gap: check.left - pill.right, scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(gap.h, String(top)).toBeGreaterThanOrEqual(56);
    expect(gap.gap, String(top)).toBeGreaterThanOrEqual(top === 500 ? 40 : 48);
    expect(gap.scroll, String(top)).toBeLessThanOrEqual(1);
    console.log(`p10d pille etappe ${top} h=${gap.h.toFixed(1)} gap=${gap.gap.toFixed(1)}`);
    await page.keyboard.press("Escape");
  }
});
