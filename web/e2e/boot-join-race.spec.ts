import { passHero } from "./pass-hero";
import { expectSync } from "./abgleich";
import { expect, test } from "./pixel8-fixture";
import { deviceId, familyToken, joinUrl, resetFamilyDb } from "./family-helpers";

test.beforeEach(() => {
  resetFamilyDb();
});

test("join during boot runs once and one device id", async ({ page }) => {
  let joinPosts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/v1/join")) {
      joinPosts += 1;
    }
  });
  const fragment = encodeURIComponent(familyToken);
  const navigation = page.goto(`/join?delay=1200#v=1&t=${fragment}`);
  await page.waitForTimeout(80);
  await page.evaluate((value) => {
    location.hash = value;
  }, `v=1&t=${fragment}`);
  await navigation;
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible({ timeout: 20_000 });
  const beforePick = await deviceId(page);
  await page.getByTestId("person-Held3").click();
  await passHero(page);
  await expectSync(page, "synchron", 20_000);
  expect(joinPosts).toBe(1);
  const afterPick = await deviceId(page);
  expect(afterPick.length).toBe(26);
  expect(afterPick).toBe(beforePick);
  expect(joinUrl(familyToken)).not.toContain("?delay=");
});