import { mkdirSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./pixel8-fixture";
import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";

const SHOTS = "/opt/cursor/artifacts";
const PEOPLE = ["Held1", "Held2", "Held3", "Held4"] as const;
const HEIGHTS = [915, 892] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function shot(page: Page, name: string, height: number): Promise<void> {
  await page.setViewportSize({ width: 412, height });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function faceInCircle(portrait: Locator): Promise<void> {
  const report = await portrait.evaluate((node) => {
    const host = node as HTMLElement;
    const circle = host.getBoundingClientRect();
    const layers = ["kopf", "augen"].map((name) => {
      const layer = host.querySelector(`[data-layer="${name}"]`);
      if (!layer) {
        return null;
      }
      const box = layer.getBoundingClientRect();
      return { name, left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
    });
    const tol = 2;
    const ok = layers.every(
      (box) =>
        box !== null &&
        box.width > 0 &&
        box.height > 0 &&
        box.left >= circle.left - tol &&
        box.top >= circle.top - tol &&
        box.right <= circle.right + tol &&
        box.bottom <= circle.bottom + tol,
    );
    return { ok, circle: { left: circle.left, top: circle.top, right: circle.right, bottom: circle.bottom }, layers };
  });
  expect(report.ok, JSON.stringify(report)).toBe(true);
}

test("Kopf der Bestenliste und des Startbilds liegt im Kreis", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await page.setViewportSize({ width: 412, height: 915 });
  for (const person of PEOPLE) {
    const portrait = page.getByTestId(`person-${person}`).locator(".portrait");
    await expect(portrait).toHaveAttribute("data-frame", "who");
    await faceInCircle(portrait);
  }
  await shot(page, "f1-start-412x915", 915);

  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);
  await page.getByRole("button", { name: "Schließen" }).click();
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("screen-board")).toBeVisible();

  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    for (const period of ["week", "all"] as const) {
      await page.getByTestId(`period-${period}`).click();
      await expect(page.getByTestId(`period-${period}`)).toHaveAttribute("aria-pressed", "true");
      for (const person of PEOPLE) {
        const portrait = page.getByTestId(`board-${person}`).locator(".portrait");
        await expect(portrait).toHaveAttribute("data-frame", "who");
        await faceInCircle(portrait);
      }
    }
    await expect(page.getByTestId("resting-Held2")).toHaveAttribute("aria-label", "ruht");
    await expect(page.getByTestId("resting-Held2").locator(".portrait")).toHaveCSS("opacity", "0.4");
    await expect(page.getByTestId("board-level-Held2")).toBeVisible();
    await expect(page.getByTestId("board-level-Held1")).toBeVisible();
    await shot(page, `f1-bestenliste-412x${height}`, height);
  }

  await page.goto("/bilderbuch.html?view=board");
  await expect(page.getByRole("heading", { name: "Bestenliste" })).toBeVisible();
  await page.setViewportSize({ width: 412, height: 915 });
  for (const person of PEOPLE) {
    const portrait = page.getByTestId(`board-${person}`).locator(".portrait");
    await expect(portrait).toHaveAttribute("data-frame", "who");
    await faceInCircle(portrait);
  }
  expect(errors).toEqual([]);
});
