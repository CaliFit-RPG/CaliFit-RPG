import { mkdirSync } from "node:fs";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("Frisur 4 Locken ohne kahle Stirn", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await page.getByTestId("person-Held1").click();
  await expect(page.getByTestId("hero-screen")).toBeVisible();
  await page.getByTestId("hero-sex-m").click();
  for (const size of [
    { width: 412, height: 915 },
    { width: 412, height: 892 },
  ] as const) {
    await page.setViewportSize(size);
    for (let hair = 0; hair < 5; hair += 1) {
      await page.getByTestId(`hero-hair-${hair}`).click();
      await expect(page.getByTestId(`hero-hair-${hair}`)).toHaveAttribute("aria-pressed", "true");
    }
    await page.getByTestId("hero-hair-3").click();
    const rings = await page.locator("[data-testid='hero-live'] svg.doll").evaluate((node) => node.innerHTML.includes('cx="90"') && node.innerHTML.includes('cy="60"'));
    expect(rings).toBe(true);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `${SHOTS}/p4-locken-${size.width}x${size.height}.png`, animations: "disabled" });
  }
});
