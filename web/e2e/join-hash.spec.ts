import { passHero } from "./pass-hero";
import { expectSync } from "./abgleich";
import { expect, test } from "./pixel8-fixture";
import {
  joinUrl,
  readFamilyToken,
  resetFamilyDb,
  rejoinWithNewCode,
  setupUrl,
  expectHeld1Home,
} from "./family-helpers";

test.beforeEach(() => {
  resetFamilyDb();
});

test("setup leaves the address on / without fragment", async ({ page }) => {
  await page.goto(setupUrl());
  await expectHeld1Home(page, 20_000);
  expect(new URL(page.url()).pathname).toBe("/");
  expect(await page.evaluate(() => location.hash)).toBe("");
});

test("first join leaves the address on / without fragment", async ({ page }) => {
  await page.goto(joinUrl());
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  await expectSync(page, "synchron", 20_000);
  expect(new URL(page.url()).pathname).toBe("/");
  expect(await page.evaluate(() => location.hash)).toBe("");
});

test("hash change opens join in an already open window", async ({ page, browser }) => {
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  const ctx = await browser.newContext();
  const peer = await ctx.newPage();
  await peer.goto(joinUrl());
  await peer.getByTestId("person-Held2").click();
  await passHero(peer);
  await expectSync(peer, "synchron", 20_000);

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-profile").click();
  await page.getByTestId("renew-code").click();
  await expect(page.getByTestId("renew-code")).toBeEnabled({ timeout: 20_000 });
  const newToken = await readFamilyToken(page);

  await peer.reload();
  await expectSync(peer, "Neuen Familien-Code scannen", 20_000);
  expect(new URL(peer.url()).pathname).toBe("/");

  await rejoinWithNewCode(peer, "Held2", newToken);

  const cdp = await peer.context().newCDPSession(peer);
  const history = await cdp.send("Page.getNavigationHistory");
  await cdp.detach();
  for (const entry of history.entries) {
    expect(entry.url.includes("#")).toBe(false);
    expect(entry.url.includes(newToken)).toBe(false);
  }
  await ctx.close();
});