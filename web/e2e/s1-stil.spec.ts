import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function waitForStil(page: import("@playwright/test").Page) {
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".band-art, .stil-pill img")].every((node) => {
      const img = node as HTMLImageElement;
      return img.complete && img.naturalWidth > 0;
    }),
  );
}

test("stil frame on character, capture, board and menu", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await waitForStil(page);
  await expect(page.locator(".header .stil-pill")).toHaveCount(1);
  await expect(page.locator(".header .stil-pill img")).toHaveAttribute("src", "/art/stil/xp.webp");
  await expect(page.locator(".stil-wood")).toBeVisible();
  await expect(page.getByTestId("nav-capture").locator("img")).toHaveAttribute("src", "/art/stil/kettlebell.webp");
  await expect(page.getByTestId("nav-character").locator("img")).toHaveAttribute("src", "/art/stil/schild.webp");
  await expect(page.getByTestId("nav-gear").locator("img")).toHaveAttribute("src", "/art/stil/rucksack.webp");
  await expect(page.getByTestId("nav-quests").locator("img")).toHaveAttribute("src", "/art/stil/schriftrolle.webp");
  await expect(page.getByTestId("nav-board").locator("img")).toHaveAttribute("src", "/art/stil/pokal.webp");
  await expect(page.getByTestId("top-menu")).toHaveAttribute("aria-label", "Menü");
  await page.screenshot({ path: `${SHOTS}/s1-charakter-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/s1-charakter-412x892.png` });

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-sync")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s1-menue-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/s1-menue-412x892.png` });
  await page.getByTestId("top-menu").click();

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("nav-capture").click();
  await expect(page.getByTestId("nav-capture")).toHaveAttribute("aria-current", "page");
  await page.screenshot({ path: `${SHOTS}/s1-erfassen-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/s1-erfassen-412x892.png` });

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("screen-board")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s1-bestenliste-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/s1-bestenliste-412x892.png` });
});

const BLOCKS = [
  "stil-pill",
  "stil-lv",
  "stil-bar-lp",
  "stil-bar-xp",
  "stil-stat-sta",
  "stil-stat-ges",
  "stil-stat-ver",
  "stil-stat-aus",
  "stil-parch",
  "stil-earth",
  "stil-wood",
  "stil-modal",
  "stil-tile",
  "stil-tile-on",
  "stil-orange",
] as const;

async function expectBlocks(page: import("@playwright/test").Page) {
  await page.goto("/bausteine.html");
  for (const id of BLOCKS) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  await expect(page.getByTestId("stil-lv")).toHaveAttribute("aria-label", "Level 1");
  await expect(page.getByTestId("stil-bar-lp")).toHaveAttribute("aria-label", "70/70");
  await expect(page.getByTestId("stil-bar-xp")).toHaveAttribute("aria-label", "20/29");
  await expect(page.getByTestId("stil-stat-ver")).toHaveAttribute("aria-label", "VER 5");
  await expect(page.getByTestId("stil-stat-sta")).toHaveAttribute("aria-label", "STÄ 6");
  await expect(page.getByTestId("stil-modal")).toHaveAttribute("aria-label", "Liegestütz");
  await expect(page.getByRole("button", { name: "Schließen" })).toBeVisible();
  await expect(page.getByTestId("stil-orange")).toHaveText("Fertig");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() =>
    [...document.querySelectorAll("img")].every((img) => img.complete && img.naturalWidth > 0),
  );
}

test("stil gallery shows every building block", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await expectBlocks(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SHOTS}/s1-galerie-412x915.png`, fullPage: true });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectBlocks(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SHOTS}/s1-galerie-412x892.png`, fullPage: true });
});
