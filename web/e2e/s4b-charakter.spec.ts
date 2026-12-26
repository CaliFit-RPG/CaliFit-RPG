import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function shot(page: Page, name: string) {
  for (const height of [915, 892]) {
    await page.setViewportSize({ width: 412, height });
    await expectNoSheetScroll(page);
    await page.screenshot({ path: `${SHOTS}/s4b-${name}-412x${height}.png` });
  }
  await page.setViewportSize({ width: 412, height: 915 });
}

async function expectPointsInside(page: Page) {
  for (const height of [915, 892]) {
    await page.setViewportSize({ width: 412, height });
    for (const id of ["STR", "DEX", "DEF", "END"]) {
      const point = page.getByTestId(`point-${id}`);
      await expect(point).toBeVisible();
      const box = await point.boundingBox();
      expect(box, `${id} ${height}`).not.toBeNull();
      if (!box) {
        continue;
      }
      expect(box.width, `${id} ${height}`).toBeGreaterThanOrEqual(48);
      expect(box.height, `${id} ${height}`).toBeGreaterThanOrEqual(48);
      expect(box.x, `${id} ${height}`).toBeGreaterThanOrEqual(0);
      expect(box.y, `${id} ${height}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${id} ${height}`).toBeLessThanOrEqual(412);
      expect(box.y + box.height, `${id} ${height}`).toBeLessThanOrEqual(height);
    }
  }
  await page.setViewportSize({ width: 412, height: 915 });
}

async function expectNoSheetScroll(page: Page) {
  const extra = await page.locator(".sheet").evaluate((node) => node.scrollHeight - node.clientHeight);
  expect(extra).toBeLessThanOrEqual(1);
}

async function pointCount(page: Page): Promise<number> {
  return page.evaluate(() => new Promise<number>((resolve, reject) => {
    const request = indexedDB.open("califit", 4);
    request.onerror = () => reject(request.error ?? new Error("open"));
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction("events", "readonly").objectStore("events").getAll();
      read.onerror = () => reject(read.error ?? new Error("read"));
      read.onsuccess = () => {
        const rows = read.result as { body: string }[];
        db.close();
        resolve(rows.filter((row) => row.body.includes("PointAllocated")).length);
      };
    };
  }));
}

test("the sheet shows five rows and no life bar", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toHaveText("0 / 29 XP");
  await expect(page.getByTestId("stat-life")).toHaveText("60");
  await expect(page.getByTestId("stat-life")).toHaveAttribute("aria-label", "Leben 60");
  await expect(page.locator(".sheet .stil-bar-lp")).toHaveCount(0);
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("aria-label", "STÄ 5, Stärke 5, Grundwert 5, Training 0, Verteilt 0");
  await expect(page.getByTestId("attr-DEX")).toContainText("5");
  await expect(page.getByTestId("attr-DEF")).toContainText("5");
  await expect(page.getByTestId("attr-END")).toContainText("5");
  await expect(page.getByTestId("point-STR")).toHaveCount(0);
  await expect(page.getByTestId("record-PUSHUP").locator("img.exercise-icon")).toHaveAttribute("src", /ex-PUSHUP\.webp/);
  await expect(page.getByTestId("record-PLANK")).toContainText("0:00");
  await expect(page.getByTestId("record-PLANK").locator("img.record-trophy")).toHaveAttribute("src", /pokal\.webp/);
  await expect(page.getByTestId("week-chart-slot")).toBeVisible();
  await expect(page.getByTestId("stat-shields")).toHaveAttribute("aria-label", "Schutzschilde 0");
  for (const id of ["xp-next", "attr-STR", "record-PUSHUP", "week-chart-slot", "stat-life"]) {
    await expect(page.getByTestId(id)).toBeInViewport();
  }
  await shot(page, "charakter");

  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("aria-label", "STÄ 6, Stärke 6, Grundwert 5, Training 1, Verteilt 0");
  await expect(page.getByTestId("record-PUSHUP")).toHaveAttribute("data-day", "10");
  const days = await page.locator("[data-testid^=week-bar-]").evaluateAll((nodes) =>
    nodes.map((node) => ({
      tenths: Number(node.getAttribute("data-tenths")),
      trained: node.classList.contains("on"),
    })),
  );
  expect(days).toHaveLength(7);
  expect(days.some((day) => day.tenths > 0 && day.trained)).toBe(true);
  expect(days.every((day) => day.trained === day.tenths > 0)).toBe(true);
  await shot(page, "woche");

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-profile").click();
  await page.getByTestId("person-Held3").click();
  await passHero(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("15");
  await page.getByTestId("done").click();
  await finishReward(page);
  await page.getByRole("button", { name: "Schließen" }).click();
  await expectPointsInside(page);
  await shot(page, "punkt");

  const before = await pointCount(page);
  await page.getByTestId("attr-STR").click();
  await expect(page.getByRole("dialog", { name: "Werte" })).toBeVisible();
  await expect(page.getByText("WERTE")).toBeVisible();
  await expect(page.getByTestId("life-origin")).toHaveAttribute("aria-label", /Leben \d+\. Stufe \d+ plus Ausdauer \d+, mal 10\./);
  await expect(page.getByTestId("stat-armor")).toHaveCount(0);
  await expect(page.getByTestId("stat-attack")).toHaveCount(0);
  await expect(page.getByTestId("stat-damage")).toHaveCount(0);
  await expect(page.getByTestId("modal-point-STR")).toBeVisible();
  await shot(page, "werte");
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("attr-STR")).toBeFocused();

  await page.getByTestId("attr-STR").click();
  await expect(page.getByRole("dialog", { name: "Werte" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("attr-STR")).toBeFocused();

  await page.getByTestId("point-STR").click();
  await expect(page.getByTestId("point-STR")).toHaveCount(0);
  await expect(page.getByTestId("modal-point-STR")).toHaveCount(0);
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("data-points", "1");
  expect(await pointCount(page)).toBe(before + 1);
});
