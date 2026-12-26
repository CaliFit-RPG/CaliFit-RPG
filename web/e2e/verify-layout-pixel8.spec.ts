import { passHero } from "./pass-hero";
import { expect, test } from "@playwright/test";

async function assertNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(2);
}

async function assertMenuButtonOnLeft(page: import("@playwright/test").Page) {
  const header = await page.locator(".header").boundingBox();
  const button = await page.getByTestId("top-menu").boundingBox();
  expect(header).toBeTruthy();
  expect(button).toBeTruthy();
  expect(Math.abs((button?.x ?? 0) - (header?.x ?? 0))).toBeLessThanOrEqual(16);
}

async function readyFamilyHome(page: import("@playwright/test").Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

async function openBoard(page: import("@playwright/test").Page) {
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("screen-board")).toBeVisible();
}

/** Layout-Smoke für Verify 412×892 (Pixel-8-Höhe). */
test.describe("layout 412x892", () => {
  test("Viewport und Titel", async ({ page }) => {
    await page.goto("/");
    const vp = page.viewportSize();
    expect(vp?.width).toBe(412);
    expect(vp?.height).toBe(892);
    await expect(page.getByRole("heading", { name: "CaliFit" })).toBeVisible();
  });

  test("kein horizontaler Überlauf auf der Startseite", async ({ page }) => {
    await page.goto("/");
    await assertNoHorizontalOverflow(page);
  });

  test("Manifest und Hochformat", async ({ page }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(href).toBe("/manifest.webmanifest");
    const res = await page.request.get(href!);
    const json = (await res.json()) as { orientation?: string };
    expect(json.orientation).toBe("portrait");
  });

  test("Bogen (Charakter): kein Überlauf, Menü links", async ({ page }) => {
    await readyFamilyHome(page);
    await page.getByTestId("nav-character").click();
    await expect(page.getByTestId("attr-STR")).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await assertMenuButtonOnLeft(page);
  });

  test("Bogen: Menü offen, Knopf links", async ({ page }) => {
    await readyFamilyHome(page);
    await page.getByTestId("nav-character").click();
    await page.getByTestId("top-menu").click();
    await expect(page.getByTestId("menu-sync")).toBeVisible();
    await assertMenuButtonOnLeft(page);
    await assertNoHorizontalOverflow(page);
  });

  test("Erfassen: kein Überlauf, Menü links", async ({ page }) => {
    await readyFamilyHome(page);
    await page.getByTestId("nav-capture").click();
    await expect(page.getByRole("dialog", { name: "Training" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await assertMenuButtonOnLeft(page);
  });

  test("Bestenliste: kein Überlauf, Menü links (zu)", async ({ page }) => {
    await readyFamilyHome(page);
    await openBoard(page);
    await assertNoHorizontalOverflow(page);
    await assertMenuButtonOnLeft(page);
  });

  test("Bestenliste: Menü offen, Knopf links", async ({ page }) => {
    await readyFamilyHome(page);
    await openBoard(page);
    await page.getByTestId("top-menu").click();
    await expect(page.getByTestId("menu-sync")).toBeVisible();
    await assertMenuButtonOnLeft(page);
    await assertNoHorizontalOverflow(page);
  });
});