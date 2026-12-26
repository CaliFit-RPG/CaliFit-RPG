import { expect, test } from "./pixel8-fixture";
import { openBag } from "./p13-goldflug-seed";

test("ein Tipp auf die Auswahl öffnet die Karte während die Münzen fliegen", async ({ page }) => {
  test.setTimeout(60_000);
  await openBag(page, { width: 412, height: 915 });
  await page.getByTestId("mission-pouch").tap();
  await page.getByTestId("area-open").tap();
  await expect(page.locator(".area-map")).toBeVisible();
});

test("Los! startet den Kampf während die Münzen fliegen", async ({ page }) => {
  test.setTimeout(60_000);
  const purse = await openBag(page, { width: 412, height: 892 });
  await page.evaluate(() => {
    (window as unknown as { __califitFightHold: number }).__califitFightHold = 1;
  });
  await page.getByTestId("mission-pouch").tap();
  await page.getByTestId("mission-go").tap();
  await expect(page.getByTestId("mission-stage")).toBeVisible();
  expect(purse.added).toBeGreaterThan(0);
});

test("eine Größenänderung führt die Bahn nicht nach", async ({ page }) => {
  test.setTimeout(60_000);
  const purse = await openBag(page, { width: 412, height: 915 });
  await page.getByTestId("mission-pouch").tap();
  const before = await page.evaluate(() => {
    const coin = document.querySelector<HTMLElement>("[data-testid=coin-flight-coin]");
    return coin === null ? null : `${coin.style.getPropertyValue("--x1")}|${coin.style.getPropertyValue("--y1")}`;
  });
  expect(before).not.toBeNull();
  await page.setViewportSize({ width: 360, height: 640 });
  const after = await page.evaluate(() => {
    const coin = document.querySelector<HTMLElement>("[data-testid=coin-flight-coin]");
    return coin === null ? null : `${coin.style.getPropertyValue("--x1")}|${coin.style.getPropertyValue("--y1")}`;
  });
  expect(after).toBe(before);
  await expect(page.getByTestId("mission-gold")).toHaveText(String(purse.before + purse.added), { timeout: 2_000 });
});
