import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import { joinUrl as absoluteJoinUrl } from "../src/sync/join-link";
import { expect, test, pixel8Context } from "./pixel8-fixture";
import { expectHeld1Home, familyToken, joinUrl, readFamilyToken, resetFamilyDb, setupUrl } from "./family-helpers";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test.beforeEach(() => {
  resetFamilyDb();
});

test("menu-share is only there for Held1 with admin rights and a family", async ({ page, browser }) => {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-share")).toHaveCount(0);
  await expect(page.getByTestId("menu-reset")).toHaveCount(0);

  const held1Context = await browser.newContext(pixel8Context);
  const held1 = await held1Context.newPage();
  await held1.goto(setupUrl());
  await passHero(held1);
  await held1.getByTestId("top-menu").click();
  await expect(held1.getByTestId("menu-share")).toBeVisible();
  await expect(held1.getByTestId("menu-reset")).toBeVisible();
  await expect(held1.getByTestId("join-qr")).toHaveCount(0);
  const menu = await held1.locator(".menu").innerHTML();
  expect(menu.includes("/join#")).toBe(false);
  expect(menu.includes(familyToken)).toBe(false);
  await held1.getByTestId("menu-profile").click();
  await expect(held1.getByTestId("renew-code")).toBeVisible();

  await held1.getByTestId("person-Held2").click();
  await passHero(held1);
  await expect(held1.locator(".hero")).toHaveAttribute("data-person", "Held2");
  await held1.getByTestId("top-menu").click();
  await expect(held1.getByTestId("menu-share")).toHaveCount(0);
  await expect(held1.getByTestId("menu-reset")).toHaveCount(0);
  await held1.getByTestId("menu-profile").click();
  await expect(held1.getByTestId("renew-code")).toHaveCount(0);

  await held1.getByTestId("person-Held1").click();
  await passHero(held1);
  await expect(held1.locator(".hero")).toHaveAttribute("data-person", "Held1");
  await held1.getByTestId("top-menu").click();
  await expect(held1.getByTestId("menu-share")).toBeVisible();
  await expect(held1.getByTestId("menu-reset")).toBeVisible();
  await held1.close();
  await held1Context.close();

  const context = await browser.newContext(pixel8Context);
  const held2 = await context.newPage();
  await held2.goto(joinUrl());
  await held2.getByTestId("person-Held2").click();
  await passHero(held2);
  await expect(held2.locator(".hero")).toHaveAttribute("data-person", "Held2");
  await held2.getByTestId("top-menu").click();
  await expect(held2.getByTestId("menu-share")).toHaveCount(0);
  await expect(held2.getByTestId("menu-reset")).toHaveCount(0);
  await held2.getByTestId("menu-profile").click();
  await expect(held2.getByTestId("renew-code")).toHaveCount(0);
  await held2.close();
  await context.close();
});

test("share passes the existing join url and nothing else", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { __shareCalls: string[] }).__shareCalls = calls;
    navigator.share = (data?: { url?: string }) => {
      calls.push(data?.url ?? "");
      return Promise.resolve();
    };
  });
  await page.goto(setupUrl());
  await passHero(page);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-share").click();
  const expected = absoluteJoinUrl(new URL(page.url()).origin, await readFamilyToken(page));
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __shareCalls: string[] }).__shareCalls)).toEqual([expected]);
  await expect(page.getByTestId("menu-share")).toHaveText("Link teilen");
});

test("without share the button copies the same url and says Kopiert", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { __copyCalls: string[] }).__copyCalls = calls;
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (value: string) => {
          calls.push(value);
          return Promise.resolve();
        },
      },
    });
  });
  await page.goto(setupUrl());
  await passHero(page);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-share").click();
  const expected = absoluteJoinUrl(new URL(page.url()).origin, await readFamilyToken(page));
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __copyCalls: string[] }).__copyCalls)).toEqual([expected]);
  await expect(page.getByTestId("menu-share")).toHaveText("Kopiert");
});

test("sheet and menu at both phone heights", async ({ page, browser }) => {
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  await page.getByTestId("week-chart-slot").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/q1-bogen-412x915.png` });
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-share")).toHaveText("Link teilen");
  await page.screenshot({ path: `${SHOTS}/q1-menu-412x915.png` });
  await page.getByTestId("top-menu").click();

  await page.setViewportSize({ width: 412, height: 892 });
  await page.getByTestId("week-chart-slot").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/q1-bogen-412x892.png` });
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-share")).toHaveText("Link teilen");
  await page.screenshot({ path: `${SHOTS}/q1-menu-412x892.png` });

  const context = await browser.newContext(pixel8Context);
  const held2 = await context.newPage();
  await held2.goto(joinUrl());
  await held2.getByTestId("person-Held2").click();
  await passHero(held2);
  await expect(held2.locator(".hero")).toHaveAttribute("data-person", "Held2");
  await held2.getByTestId("top-menu").click();
  await expect(held2.getByTestId("menu-leave")).toHaveCount(0);
  await expect(held2.locator(".menu, [data-testid='top-menu']").first()).toBeVisible();
  await held2.screenshot({ path: `${SHOTS}/q1-menu-held2-412x915.png` });
  await held2.close();
  await context.close();
});
