import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const PEOPLE = ["Held1", "Held2", "Held3", "Held4"] as const;
const PERIODS = ["week", "month", "year", "all"] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function shot(page: Page, name: string, prepare?: () => Promise<void>) {
  for (const height of [915, 892]) {
    await page.setViewportSize({ width: 412, height });
    if (prepare) {
      await prepare();
    }
    await page.screenshot({ path: `${SHOTS}/s4-${name}-412x${height}.png` });
  }
  await page.setViewportSize({ width: 412, height: 915 });
}

async function held1(page: Page) {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

test("the start screen picks every person", async ({ page, browser }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "CaliFit" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  for (const person of PEOPLE) {
    const box = await page.getByTestId(`person-${person}`).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
  }
  await shot(page, "start");

  for (const person of PEOPLE) {
    const context = await browser.newContext();
    const fresh = await context.newPage();
    await fresh.setViewportSize({ width: 412, height: 892 });
    await fresh.goto("/");
    await fresh.getByTestId(`person-${person}`).click();
    await passHero(fresh);
    await expect(fresh.getByTestId("xp-next")).toBeVisible();
    await context.close();
  }
});

test("the board keeps ranks and marks the own row", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("screen-board")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bestenliste" })).toBeVisible();
  const ranks: Record<string, string | null> = {};
  for (const person of PEOPLE) {
    ranks[person] = await page.getByTestId(`board-${person}`).getAttribute("data-rank");
  }
  const tops: number[] = [];
  for (const period of PERIODS) {
    const button = page.getByTestId(`period-${period}`);
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
    tops.push(box?.y ?? -1);
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    for (const person of PEOPLE) {
      await expect(page.getByTestId(`board-${person}`)).toHaveAttribute("data-rank", ranks[person] ?? "");
    }
  }
  expect(new Set(tops).size).toBe(1);
  await expect(page.getByTestId("board-Held1")).toHaveClass(/mine/);
  await expect(page.getByTestId("period-all")).toHaveAttribute("aria-pressed", "true");
  await shot(page, "bestenliste-alltime");
  await page.getByTestId("period-week").click();
  await expect(page.getByTestId("period-week")).toHaveAttribute("aria-pressed", "true");
  await shot(page, "bestenliste-woche");

  for (const height of [915, 892]) {
    await page.setViewportSize({ width: 412, height });
    const row = page.getByTestId("board-Held1");
    const closed = await row.boundingBox();
    expect(closed).toBeTruthy();
    expect(closed?.y ?? -1).toBeGreaterThanOrEqual(0);
    expect((closed?.y ?? 0) + (closed?.height ?? 0)).toBeLessThanOrEqual(height);
    expect(closed?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((closed?.x ?? 0) + (closed?.width ?? 0)).toBeLessThanOrEqual(412);
    await page.getByTestId("top-menu").click();
    const open = await row.boundingBox();
    expect(Math.abs((open?.y ?? 0) - (closed?.y ?? 0))).toBeLessThanOrEqual(1);
    expect(Math.abs((open?.x ?? 0) - (closed?.x ?? 0))).toBeLessThanOrEqual(1);
    expect((open?.y ?? 0) + (open?.height ?? 0)).toBeLessThanOrEqual(height);
    const covered = await row.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return top?.closest(".menu, .menu-dim") !== null;
    });
    expect(covered).toBe(true);
    if (height === 915) {
      await page.screenshot({ path: `${SHOTS}/s4-menue-bestenliste-412x915.png` });
    } else {
      await page.screenshot({ path: `${SHOTS}/s4-menue-bestenliste-412x892.png` });
    }
    await page.getByTestId("top-menu").click();
    await expect(page.getByTestId("menu-about")).toHaveCount(0);
  }
});

test("the menu closes three ways and opens every visible page", async ({ page }) => {
  await held1(page);
  await page.setViewportSize({ width: 412, height: 915 });

  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-about")).toBeVisible();
  await shot(page, "menue");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("menu-about")).toHaveCount(0);
  await expect(page.getByTestId("top-menu")).toBeFocused();

  await page.getByTestId("top-menu").click();
  const menu = await page.locator(".header .menu").boundingBox();
  expect(menu).not.toBeNull();
  await page.mouse.click((menu?.x ?? 0) + 12, (menu?.y ?? 0) + (menu?.height ?? 0) + 36);
  await expect(page.getByTestId("menu-about")).toHaveCount(0);
  await expect(page.getByTestId("top-menu")).toBeFocused();

  await page.getByTestId("top-menu").click();
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-about")).toHaveCount(0);
  await expect(page.getByTestId("top-menu")).toBeFocused();

  const pages = [
    ["menu-sync", "Abgleich"],
    ["menu-profile", "Profil"],
    ["menu-about", "Über CaliFit"],
    ["menu-export", "Datenexport"],
  ] as const;
  for (const [id, heading] of pages) {
    await page.getByTestId("top-menu").click();
    await page.getByTestId(id).click();
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    if (id === "menu-about") {
      await shot(page, "ueber");
    }
    await page.getByTestId("nav-back").click();
    await expect(page.getByRole("heading", { name: heading })).toHaveCount(0);
  }

  await page.getByTestId("top-menu").click();
  if ((await page.getByTestId("menu-reset").count()) === 1) {
    await page.getByTestId("menu-reset").click();
    await expect(page.getByTestId("screen-reset")).toBeVisible();
    await page.getByTestId("nav-back").click();
  }
  await page.getByTestId("top-menu").click();
  if ((await page.getByTestId("menu-leave").count()) === 1) {
    await page.getByTestId("menu-leave").click();
    await expect(page.getByTestId("screen-leave")).toBeVisible();
    await page.getByTestId("nav-back").click();
  }
});

test("plank hides zero pills and the amount focus stays gold", async ({ page }) => {
  await held1(page);
  await expect(page.locator("svg.exercise-icon")).toHaveCount(0);
  await expect(page.getByTestId("record-PUSHUP").locator("img.exercise-icon")).toHaveAttribute("src", /ex-PUSHUP\.webp/);
  await page.getByTestId("nav-capture").click();
  await expect(page.locator("svg.exercise-icon")).toHaveCount(0);
  await expect(page.getByTestId("tile-JOG").locator("img")).toHaveAttribute("src", /ex-JOG\.webp/);
  await page.getByTestId("tile-PLANK").click();
  await page.getByTestId("add-30").click();
  await expect(page.getByTestId("amount")).toHaveValue("0:30");
  await expect(page.getByTestId("preview-xp")).toHaveCount(0);
  await expect(page.getByTestId("preview-STR")).toHaveCount(0);
  await expect(page.getByTestId("preview-DEX")).toHaveCount(0);
  await expect(page.getByTestId("preview-DEF")).toHaveCount(0);
  await expect(page.getByTestId("preview-END")).toHaveCount(0);
  await expect(page.getByText("Sekunden oder 1:30")).toHaveCount(0);
  await expect(page.getByTestId("amount")).toHaveAttribute("aria-label", "Sekunden oder 1:30");
  await shot(page, "plank");

  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await expect(page.getByTestId("preview-STR")).toHaveCount(0);
  await expect(page.getByText("Wie viele?")).toHaveCount(0);
  await expect(page.getByTestId("amount")).toHaveAttribute("aria-label", "Wie viele?");
  await shot(page, "fokus", async () => {
    await page.getByTestId("amount").click();
  });
  await page.getByTestId("amount").click();
  const paint = await page.getByTestId("amount").evaluate((node) => {
    const style = getComputedStyle(node);
    return { border: style.borderTopColor, outline: style.outlineColor };
  });
  expect(paint.border).toBe("rgb(184, 137, 63)");
  expect(paint.outline).toBe("rgb(240, 169, 26)");

  await page.getByRole("button", { name: "Schließen" }).click();
  await page.getByTestId("nav-gear").click();
  await expect(page.getByRole("heading", { name: "Ausrüstung" })).toBeVisible();
  await expect(page.getByText("kommt bald")).toHaveCount(0);
  await shot(page, "ausruestung");
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("mission-go")).toBeVisible();
  await expect(page.getByText("kommt bald")).toHaveCount(0);
  await shot(page, "missionen");
});
