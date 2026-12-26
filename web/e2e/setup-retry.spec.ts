import { expect, test } from "./pixel8-fixture";
import { adminToken, expectHeld1Home, familyToken, resetFamilyDb, setupUrl } from "./family-helpers";

test.beforeEach(() => {
  resetFamilyDb();
});

test("setup survives a failed family call and retries without a second family", async ({ page }) => {
  let familyPosts = 0;
  let failOnce = true;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/v1/admin/family")) {
      familyPosts += 1;
    }
  });
  await page.route("**/v1/admin/family", async (route) => {
    if (failOnce) {
      failOnce = false;
      await route.fulfill({ status: 503, contentType: "application/json", body: '{"code":"server_error"}' });
      return;
    }
    await route.continue();
  });

  await page.goto(setupUrl());
  await expect(page.getByTestId("setup-error")).toBeVisible();
  await expect(page.getByTestId("menu-share")).toHaveCount(0);
  expect(familyPosts).toBe(1);

  await page.reload();
  await expect(page.getByTestId("setup-error")).toBeVisible();
  await page.getByTestId("setup-retry").click();
  await expectHeld1Home(page, 15_000);
  expect(familyPosts).toBe(2);
  expect(page.url().includes(familyToken)).toBe(false);
  expect(page.url().includes(adminToken)).toBe(false);
});

test("invalid fragment encoding does not open the fatal load screen", async ({ page }) => {
  resetFamilyDb();
  await page.goto(`/setup#v=1&t=%ZZ&a=${encodeURIComponent(adminToken)}`);
  await expect(page.getByTestId("load-error")).toHaveCount(0);
  await expect(page.getByTestId("setup-error")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => location.hash)).toBe("");
});