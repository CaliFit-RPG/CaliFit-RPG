import { passHero } from "./pass-hero";
import { expectSync } from "./abgleich";
import { expect, test } from "./pixel8-fixture";
import { joinUrl, resetFamilyDb } from "./family-helpers";

test.beforeEach(() => {
  resetFamilyDb();
});

test("fresh character shows series starter copy", async ({ page }) => {
  await page.goto(joinUrl());
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("series-Held1")).toHaveCount(0);
  await expect(page.getByTestId("nav-back")).toHaveCount(0);
  await expectSync(page, "synchron", 20_000);
});

test("synchron status appears only once, in the menu", async ({ page }) => {
  await page.goto(joinUrl());
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  await expectSync(page, "synchron", 20_000);
  await expect(page.getByTestId("last-sync")).toHaveCount(0);
  const screen = await page.getByTestId("screen-sync").innerText();
  expect(screen.match(/synchron/g) ?? []).toHaveLength(1);
  const headerText = await page.locator("header").innerText();
  expect(headerText.match(/synchron/g) ?? []).toHaveLength(0);
});