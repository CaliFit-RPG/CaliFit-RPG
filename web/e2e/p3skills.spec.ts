import { mkdirSync } from "node:fs";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const HEIGHTS = [915, 892] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("twelve skills sit inside their buttons at both phone heights", async ({ page }) => {
  test.setTimeout(60_000);
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await page.goto("/skills-bogen.html");
    await expect(page.locator("[data-skill='charge']").first()).toBeVisible();
    await expect(page.locator(".skill-card")).toHaveCount(12);
    await expect(page.locator("#charge")).toContainText("Ansturm");
    await expect(page.locator("#breath")).toContainText("Heilung");
    await expect(page.locator("#spurt")).toContainText("400");
    await expect(page.locator("#notfunke")).toContainText("1500");
    await expect(page.locator("#charge .skill-gold")).toHaveCount(0);
    await expect(page.locator("[data-slot='0']")).toHaveAttribute("data-skill", "charge");
    await expect(page.locator("[data-slot='1']")).toHaveAttribute("data-skill", "breath");
    await expect(page.locator("[data-slot='2']")).toHaveAttribute("data-skill", "");
    await expect(page.locator("[data-slot='3']")).toHaveAttribute("data-skill", "");
    const inside = await page.evaluate(() => {
      const faces = [...document.querySelectorAll(".skill-face")];
      return faces.every((face) => {
        const box = face.getBoundingClientRect();
        const svg = face.querySelector("svg");
        if (svg === null) {
          return face.closest(".is-empty") !== null;
        }
        const mark = svg.getBoundingClientRect();
        return mark.left >= box.left && mark.top >= box.top && mark.right <= box.right + 0.5 && mark.bottom <= box.bottom + 0.5;
      });
    });
    expect(inside).toBe(true);
    if (height === 915) {
      const board = page.locator(".skill-sheet");
      await board.scrollIntoViewIfNeeded();
      const box = await board.boundingBox();
      expect(box).toBeTruthy();
      await page.screenshot({ path: `${SHOTS}/p3-faehigkeiten-412x${height}.png`, clip: box ?? undefined });
    }
  }
  await page.setViewportSize({ width: 412, height: 892 });
  const board = page.locator(".skill-grid");
  await board.scrollIntoViewIfNeeded();
  const box = await board.boundingBox();
  expect(box).toBeTruthy();
  await page.screenshot({ path: `${SHOTS}/p3-katalog-412x892.png`, clip: box ?? undefined });
});
