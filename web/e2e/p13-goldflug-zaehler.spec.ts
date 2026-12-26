import { expect, test } from "./pixel8-fixture";
import { countIdle, openBag } from "./p13-goldflug-seed";

test("der Zähler hält den alten Stand bis die letzte Münze landet", async ({ page }) => {
  test.setTimeout(60_000);
  const purse = await openBag(page, { width: 412, height: 915 });
  const gold = page.getByTestId("mission-gold");
  await page.evaluate(() => {
    const node = document.querySelector("[data-testid=mission-gold]");
    if (node === null) {
      return;
    }
    const watch = new MutationObserver(() => {
      if (node.className.includes("is-pulse")) {
        (window as unknown as { __pulsed?: boolean }).__pulsed = true;
      }
    });
    watch.observe(node, { attributes: true, attributeFilter: ["class"] });
  });
  await page.getByTestId("mission-pouch").tap();
  await expect(gold).toHaveText(String(purse.before));
  await page.waitForTimeout(400);
  await expect(gold).toHaveText(String(purse.before));
  await expect(gold).toHaveText(String(purse.before + purse.added), { timeout: 2_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __pulsed?: boolean }).__pulsed === true)).toBe(true);
  await expect(page.locator(".mission-coin-fly")).toHaveCount(0);
});

test("ohne Bewegung springt der Zähler sofort", async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const purse = await openBag(page, { width: 412, height: 892 });
  await page.getByTestId("mission-pouch").tap();
  const now = await page.evaluate(() => ({
    coins: document.querySelectorAll("[data-testid=coin-flight-coin]").length,
    names: document.getAnimations().map((anim) => (anim as CSSAnimation).animationName ?? ""),
  }));
  expect(now.coins).toBe(0);
  expect(now.names.some((name) => name.startsWith("coin-flight"))).toBe(false);
  await expect(page.getByTestId("mission-gold")).toHaveText(String(purse.before + purse.added), { timeout: 1_000 });
});

test("ohne animationend steht der Zähler nach 1,2 Sekunden", async ({ page }) => {
  test.setTimeout(60_000);
  const purse = await openBag(page, { width: 360, height: 640 });
  const gold = page.getByTestId("mission-gold");
  await page.getByTestId("mission-pouch").tap();
  await page.evaluate(() => {
    for (const anim of document.getAnimations()) {
      if (((anim as CSSAnimation).animationName ?? "").startsWith("coin-flight")) {
        anim.cancel();
      }
    }
  });
  await expect(gold).toHaveText(String(purse.before));
  await page.waitForTimeout(700);
  await expect(gold).toHaveText(String(purse.before));
  await expect(gold).toHaveText(String(purse.before + purse.added), { timeout: 800 });
});

test("ein Doppeltipp bucht das Gold einmal", async ({ page }) => {
  test.setTimeout(60_000);
  const purse = await openBag(page, { width: 412, height: 915 });
  await page.evaluate(() => {
    const button = document.querySelector("[data-testid=mission-pouch]");
    button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await expect(page.getByTestId("mission-gold")).toHaveText(String(purse.before + purse.added), { timeout: 2_000 });
  expect(await countIdle(page)).toBe(1);
});

test("ein Tabwechsel mitten im Flug bucht einmal", async ({ page }) => {
  test.setTimeout(60_000);
  const purse = await openBag(page, { width: 412, height: 892 });
  await page.getByTestId("mission-pouch").tap();
  await page.getByTestId("nav-gear").click();
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("mission-gold")).toHaveText(String(purse.before + purse.added));
  expect(await countIdle(page)).toBe(1);
});
