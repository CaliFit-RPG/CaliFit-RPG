import { mkdirSync } from "node:fs";
import { fight, freshHeld1, PORTRAIT, seedDays, seedFor } from "./p12-truhe-seed";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
// Hochformat 412×915, 412×892, 360×640.

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

for (const count of [9, 10, 11] as const) {
  test(`${count} Funde bleiben auf der Bühne`, async ({ page }) => {
    test.setTimeout(180_000);
    const seed = seedFor(count);
    for (const size of PORTRAIT) {
      await page.setViewportSize(size);
      await freshHeld1(page);
      await seedDays(page, 3);
      await page.getByTestId("nav-quests").click();
      await fight(page, seed, 1);
      await expect(page.getByTestId("mission-banner")).toHaveText("GESCHAFFT!", { timeout: 20_000 });
      await expect.poll(async () => page.getByTestId("mission-found-item").count()).toBe(count);
      await page.getByTestId("mission-chest").click();
      const fit = await page.evaluate(() => {
        const items = [...document.querySelectorAll("[data-testid=mission-found-item]")].map((node) => node.getBoundingClientRect());
        const rows = new Set(items.map((box) => Math.round(box.top)));
        const done = document.querySelector("[data-testid=mission-done]")!.getBoundingClientRect();
        const banner = document.querySelector("[data-testid=mission-banner]")!.getBoundingClientRect();
        const result = document.querySelector(".mission-result")!;
        const overlaps = items.some((box, index) =>
          items.some((other, otherIndex) => otherIndex > index && box.left < other.right - 1 && other.left < box.right - 1 && box.top < other.bottom - 1 && other.top < box.bottom - 1),
        );
        const outside = items.some((box) => box.left < -1 || box.top < -1 || box.right > window.innerWidth + 1 || box.bottom > window.innerHeight + 1);
        return {
          rows: rows.size,
          overlaps,
          outside,
          overflow: result.scrollHeight - result.clientHeight,
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          doneTop: done.top,
          doneBottom: done.bottom,
          bannerTop: banner.top,
          height: window.innerHeight,
        };
      });
      expect(fit.rows).toBe(2);
      expect(fit.overlaps).toBe(false);
      expect(fit.outside).toBe(false);
      expect(fit.overflow).toBeLessThanOrEqual(1);
      expect(fit.page).toBeLessThanOrEqual(1);
      expect(fit.doneTop).toBeGreaterThanOrEqual(0);
      expect(fit.doneBottom).toBeLessThanOrEqual(fit.height + 1);
      if (size.height === 640) {
        expect(fit.bannerTop).toBeGreaterThanOrEqual(56);
      }
      if (count === 11 && size.height === 640) {
        await page.screenshot({ path: `${SHOTS}/p12-truhe-elf-${size.width}x${size.height}.png`, animations: "disabled" });
      }
    }
  });
}
