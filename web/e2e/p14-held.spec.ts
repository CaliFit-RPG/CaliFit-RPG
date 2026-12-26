import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const PORTRAIT = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function openHero(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByTestId("person-Held2").click();
  await expect(page.getByTestId("hero-screen")).toBeVisible();
}

async function figureInside(page: Page, viewportHeight: number): Promise<void> {
  const live = await page.getByTestId("hero-live").boundingBox();
  const figure = await page.locator(".hero-live .figure").boundingBox();
  const done = await page.getByTestId("hero-done").boundingBox();
  expect(live).not.toBeNull();
  expect(figure).not.toBeNull();
  expect(done).not.toBeNull();
  expect(figure!.y).toBeGreaterThanOrEqual(live!.y - 1);
  expect(figure!.y + figure!.height).toBeLessThanOrEqual(live!.y + live!.height + 1);
  expect(done!.height).toBeGreaterThanOrEqual(48);
  expect(done!.y).toBeGreaterThanOrEqual(-1);
  expect(done!.y + done!.height).toBeLessThanOrEqual(viewportHeight + 1);
}

test("Held bleibt auf den drei Hochformaten von Kopf bis Fuß im Bild", async ({ page }) => {
  await openHero(page);
  for (const size of PORTRAIT) {
    await page.setViewportSize(size);
    await figureInside(page, size.height);
    const before = await page.locator(".hero-live .figure").getAttribute("data-hair");
    const next = before === "1" ? "0" : "1";
    await page.getByTestId(`hero-hair-${next}`).click();
    await expect(page.locator(".hero-live .figure")).toHaveAttribute("data-hair", next);
    const swatch = page.locator(".hero-swatch").last();
    await swatch.scrollIntoViewIfNeeded();
    const swatchBox = await swatch.boundingBox();
    expect(swatchBox).not.toBeNull();
    expect(swatchBox!.height).toBeGreaterThanOrEqual(48);
    expect(swatchBox!.y + swatchBox!.height).toBeLessThanOrEqual(size.height + 1);
    await figureInside(page, size.height);
    await page.screenshot({ path: `${SHOTS}/p14-held-${size.width}x${size.height}.png` });
  }
});
