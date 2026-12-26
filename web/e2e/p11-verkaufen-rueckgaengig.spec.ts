import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";
import { countSold, openGear, PIECES, PORTRAIT } from "./p11-verkaufen-seed";

test("die Geister-Kachel holt den Gegenstand zurück", async ({ page }) => {
  test.setTimeout(60_000);
  await openGear(page, PORTRAIT[0], 60);
  const before = Number(await page.getByTestId("gear-gold").textContent());
  const sold = await countSold(page);
  await page.getByTestId(`gear-item-${PIECES[3].id}`).tap();
  await page.getByTestId("gear-sell").tap();
  const ghost = page.getByTestId("gear-undo");
  await expect(ghost).toBeVisible();
  const box = await ghost.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { w: rect.width, h: rect.height, label: node.getAttribute("aria-label"), text: (node as HTMLElement).innerText.trim(), page: document.body.innerText.includes("Rückgängig") };
  });
  expect(box.w).toBeGreaterThanOrEqual(72);
  expect(box.h).toBeGreaterThanOrEqual(72);
  expect(box.label).toBe("Rückgängig");
  expect(box.text).toBe("↶");
  expect(box.page).toBe(false);
  await page.screenshot({ path: "/opt/cursor/artifacts/p11-geist-412x915.png", animations: "disabled" });
  await ghost.tap();
  await expect(page.getByTestId("gear-gold")).toHaveText(String(before));
  await expect(page.getByTestId(`gear-item-${PIECES[3].id}`)).toBeVisible();
  expect(await countSold(page)).toBe(sold);
});

test("nach fünf Sekunden ist der Gegenstand verkauft", async ({ page }) => {
  test.setTimeout(60_000);
  await openGear(page, PORTRAIT[1], 60);
  const sold = await countSold(page);
  const before = Number(await page.getByTestId("gear-gold").textContent());
  await page.getByTestId(`gear-item-${PIECES[0].id}`).tap();
  const price = Number((await page.getByTestId("gear-sell").textContent())!.replace("+", ""));
  await page.getByTestId("gear-sell").tap();
  await expect(page.getByTestId("gear-gold")).toHaveText(String(before + price));
  await page.waitForTimeout(5_200);
  await expect(page.getByTestId("gear-undo")).toHaveCount(0);
  await expect(page.getByTestId(`gear-item-${PIECES[0].id}`)).toHaveCount(0);
  expect(await countSold(page)).toBe(sold + 1);
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("mission-gold")).toHaveText(String(before + price));
});

test("der nächste Verkauf bucht den offenen sofort", async ({ page }) => {
  test.setTimeout(60_000);
  await openGear(page, PORTRAIT[0], 60);
  const sold = await countSold(page);
  await page.getByTestId(`gear-item-${PIECES[0].id}`).tap();
  await page.getByTestId("gear-sell").tap();
  await page.getByTestId(`gear-item-${PIECES[1].id}`).tap();
  await page.getByTestId("gear-sell").tap();
  await expect(page.getByTestId(`gear-item-${PIECES[0].id}`)).toHaveCount(0);
  await expect(page.getByTestId("gear-undo")).toBeVisible();
  expect(await countSold(page)).toBe(sold + 1);
});

test("Hintergrund und pagehide buchen einmal", async ({ page }) => {
  test.setTimeout(60_000);
  await openGear(page, PORTRAIT[2], 60);
  const sold = await countSold(page);
  await page.getByTestId(`gear-item-${PIECES[0].id}`).tap();
  await page.getByTestId("gear-sell").tap();
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => countSold(page)).toBe(sold + 1);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });
  await page.getByTestId(`gear-item-${PIECES[1].id}`).tap();
  await page.getByTestId("gear-sell").tap();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false })));
  await expect.poll(() => countSold(page)).toBe(sold + 2);
  const gold = Number(await page.getByTestId("gear-gold").textContent());
  await page.waitForTimeout(5_500);
  expect(await countSold(page)).toBe(sold + 2);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await expect(page.getByTestId("gear-gold")).toHaveText(String(gold));
});
