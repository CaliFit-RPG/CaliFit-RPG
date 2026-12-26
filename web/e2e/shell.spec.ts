import { expect, test } from "./pixel8-fixture";

test("start page shows CaliFit title", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "CaliFit" })).toBeVisible();
  await expect(page).toHaveTitle("CaliFit");
});

test("manifest is linked", async ({ page }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBe("/manifest.webmanifest");
  const res = await page.request.get(href!);
  expect(res.ok()).toBeTruthy();
  const json = (await res.json()) as { display?: string; orientation?: string };
  expect(json.display).toBe("standalone");
  expect(json.orientation).toBe("portrait");
});

test("shell smoke screenshot", async ({ page }) => {
  await page.goto("/");
  await page.screenshot({ path: "e2e/artifacts/califit-shell.png", fullPage: true });
});