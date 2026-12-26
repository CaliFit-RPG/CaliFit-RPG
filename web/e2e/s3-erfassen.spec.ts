import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function held1(page: Page) {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

async function expectLifeFull(page: Page) {
  const life = page.getByTestId("stat-life");
  await expect(life).toHaveText("60");
  await expect(life).toHaveAttribute("aria-label", "Leben 60");
  await expect(life.locator("rect")).toHaveCount(0);
  await expect(page.locator(".sheet .stil-bar-lp")).toHaveCount(0);
}

async function expectFormFits(page: Page) {
  await expect(page.getByTestId("done")).toBeInViewport();
  await expect(page.getByTestId("nav-capture")).toBeInViewport();
  await expectBannerFullyVisible(page);
  const overflow = await page.locator(".capture-rest").evaluate((node: HTMLElement) => node.scrollHeight - node.clientHeight);
  expect(overflow).toBeLessThanOrEqual(1);
  const pageOverflow = await page.evaluate(() => {
    const root = document.documentElement;
    const shell = document.querySelector(".shell");
    const shellOver = shell instanceof HTMLElement ? shell.scrollHeight - shell.clientHeight : 0;
    return Math.max(root.scrollHeight - root.clientHeight, shellOver);
  });
  expect(pageOverflow).toBeLessThanOrEqual(1);
}

async function expectBannerFullyVisible(page: Page) {
  const banner = page.locator(".capture-layer .stil-banner");
  const box = await banner.boundingBox();
  const viewport = page.viewportSize();
  expect(box).toBeTruthy();
  expect(viewport).toBeTruthy();
  if (!box || !viewport) {
    return;
  }
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
  const hit = await banner.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    let node = element.parentElement;
    while (node) {
      const style = getComputedStyle(node);
      if (style.overflow !== "visible" || style.overflowX !== "visible" || style.overflowY !== "visible") {
        const frame = node.getBoundingClientRect();
        if (rect.top < frame.top - 0.5 || rect.bottom > frame.bottom + 0.5) {
          return "clipped";
        }
      }
      node = node.parentElement;
    }
    return "shown";
  });
  expect(hit).toBe("shown");
}

async function expectCloseFullyVisible(page: Page) {
  const close = page.locator(".capture-layer .stil-close");
  const box = await close.boundingBox();
  const viewport = page.viewportSize();
  expect(box).toBeTruthy();
  expect(viewport).toBeTruthy();
  if (!box || !viewport) {
    return;
  }
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
  const hit = await close.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    let node = element.parentElement;
    while (node) {
      const style = getComputedStyle(node);
      if (style.overflow !== "visible" || style.overflowX !== "visible" || style.overflowY !== "visible") {
        const frame = node.getBoundingClientRect();
        if (rect.top < frame.top - 0.5 || rect.left < frame.left - 0.5 || rect.bottom > frame.bottom + 0.5 || rect.right > frame.right + 0.5) {
          return "clipped";
        }
      }
      node = node.parentElement;
    }
    const center = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return center instanceof Node && element.contains(center) ? "hit" : "miss";
  });
  expect(hit).toBe("hit");
}

async function clickCloseCenter(page: Page) {
  const box = await page.locator(".capture-layer .stil-close").boundingBox();
  expect(box).toBeTruthy();
  if (!box) {
    return;
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test("the life bar is full at both phone sizes", async ({ page }) => {
  await held1(page);
  await expectLifeFull(page);
  await page.screenshot({ path: `${SHOTS}/s3-charakter-lp-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectLifeFull(page);
  await page.screenshot({ path: `${SHOTS}/s3-charakter-lp-412x892.png` });
});

test("capture opens over the sheet from the tab and from Los", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await expect(page.getByRole("dialog", { name: "Training" })).toBeVisible();
  await expect(page.getByTestId("nav-capture")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("stat-life")).toBeVisible();
  await expect(page.locator(".stil-modal-heading")).toHaveText("Was hast du gemacht?");
  await expect(page.locator(".stil-banner")).toHaveText("TRAINING");
  await expect(page.getByRole("dialog", { name: "Training" })).toBeFocused();
  await expectCloseFullyVisible(page);
  await page.screenshot({ path: `${SHOTS}/s3-erfassen-leer-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectCloseFullyVisible(page);
  await page.screenshot({ path: `${SHOTS}/s3-erfassen-leer-412x892.png` });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("nav-capture")).toBeFocused();

  await page.getByRole("button", { name: "Los" }).click();
  await expect(page.getByRole("dialog", { name: "Training" })).toBeVisible();
  await expect(page.getByTestId("nav-capture")).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Los" })).toBeFocused();
  await expect(page.getByTestId("xp-next")).toBeVisible();
});

test("a chosen exercise previews, books one event, and can be undone", async ({ page }) => {
  await held1(page);
  await page.getByRole("button", { name: "Los" }).click();
  await page.getByTestId("tile-PUSHUP").click();
  await expect(page.getByTestId("tile-PUSHUP")).toHaveClass(/on/);
  await expect(page.getByRole("dialog", { name: "Liegestütz" })).toBeVisible();
  await expect(page.getByTestId("sport-PUSHUP")).toBeVisible();
  await expect(page.getByTestId("tile-PUSHUP").locator("img")).toHaveAttribute("width", "48");
  await page.getByTestId("amount-plus").click();
  await expect(page.getByTestId("amount")).toHaveValue("1");
  await page.getByTestId("amount-minus").click();
  await expect(page.getByTestId("amount")).toHaveValue("0");
  await page.getByTestId("add-10").click();
  await expect(page.getByTestId("amount")).toHaveValue("10");
  await page.getByTestId("amount").fill("12");
  await expect(page.getByTestId("preview")).toHaveCount(0);
  await expect(page.getByTestId("preview-xp")).toHaveCount(0);
  await page.getByRole("button", { name: "Gestern" }).click();
  await expect(page.getByRole("button", { name: "Gestern" })).toHaveClass(/on/);
  await page.getByRole("button", { name: "Heute" }).click();
  await expect(page.getByRole("button", { name: "Heute" })).toHaveClass(/on/);
  await page.getByTestId("amount").fill("10");
  await expect(page.getByTestId("preview-STR")).toHaveCount(0);
  await expectFormFits(page);
  await expectCloseFullyVisible(page);
  await page.screenshot({ path: `${SHOTS}/s3-erfassen-liegestuetz-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectFormFits(page);
  await expectCloseFullyVisible(page);
  await page.screenshot({ path: `${SHOTS}/s3-erfassen-liegestuetz-412x892.png` });

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByRole("button", { name: "Zurück" }).click();
  await expect(page.getByTestId("sport-PUSHUP")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);
  await expect(page.getByRole("button", { name: "Rückgängig" })).toHaveCount(0);
  await expect(page.getByTestId("sport-PUSHUP")).toHaveCount(0);
  await expect(page.locator(".stil-modal-heading")).toHaveText("Was hast du gemacht?");
  await expectCloseFullyVisible(page);
  await expectBannerFullyVisible(page);
  await page.screenshot({ path: `${SHOTS}/s3-erfassen-fertig-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectCloseFullyVisible(page);
  await expectBannerFullyVisible(page);
  await page.screenshot({ path: `${SHOTS}/s3-erfassen-fertig-412x892.png` });

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-export").click();
  const exported = await page.getByTestId("export-json").innerText();
  expect(exported.split("ExerciseLogged").length - 1).toBe(1);
  await page.getByTestId("nav-capture").click();
  await expect(page.getByRole("button", { name: "Rückgängig" })).toHaveCount(0);
  await expect(page.getByTestId("reward")).toHaveCount(0);
});

test("after Fertig the close button stays fully visible and a center click closes", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("add-10").click();
  await page.getByTestId("done").click();
  await finishReward(page);
  for (const height of [915, 892]) {
    await page.setViewportSize({ width: 412, height });
    if ((await page.getByRole("dialog").count()) === 0) {
      await page.getByTestId("nav-capture").click();
    }
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByTestId("reward")).toHaveCount(0);
    await expectBannerFullyVisible(page);
    await expectCloseFullyVisible(page);
    const rest = await page.locator(".capture-rest").evaluate((node: HTMLElement) => node.scrollHeight - node.clientHeight);
    expect(rest).toBeLessThanOrEqual(1);
    await clickCloseCenter(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByTestId("xp-next")).toBeVisible();
  }
});

test("gestern and plank use the wood controls at both phone sizes", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("add-10").click();
  await expect(page.getByTestId("add-10")).not.toHaveClass(/on/);
  await page.getByRole("button", { name: "Gestern" }).click();
  await expect(page.getByRole("button", { name: "Gestern" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Heute" })).toHaveAttribute("aria-pressed", "false");
  await expectFormFits(page);
  await expectCloseFullyVisible(page);
  await page.screenshot({ path: `${SHOTS}/s3-erfassen-gestern-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectFormFits(page);
  await expectCloseFullyVisible(page);
  await page.screenshot({ path: `${SHOTS}/s3-erfassen-gestern-412x892.png` });

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("tile-PLANK").click();
  await page.getByTestId("add-30").click();
  await expect(page.getByTestId("amount")).toHaveValue("0:30");
  await expect(page.getByText("Sekunden oder 1:30")).toHaveCount(0);
  await expect(page.getByTestId("amount")).toHaveAttribute("aria-label", "Sekunden oder 1:30");
  await expect(page.getByTestId("preview-xp")).toHaveCount(0);
  await expect(page.getByTestId("preview-STR")).toHaveCount(0);
  await expect(page.getByTestId("preview-DEF")).toHaveCount(0);
  await expectFormFits(page);
  await expectCloseFullyVisible(page);
  await page.screenshot({ path: `${SHOTS}/s3-erfassen-plank-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectFormFits(page);
  await expectCloseFullyVisible(page);
  await page.screenshot({ path: `${SHOTS}/s3-erfassen-plank-412x892.png` });
});

test("the close button is fully visible and a click in its center closes capture", async ({ page }) => {
  await held1(page);
  for (const height of [915, 892]) {
    await page.setViewportSize({ width: 412, height });
    await page.getByTestId("nav-capture").click();
    await expectCloseFullyVisible(page);
    const idle = await page.locator(".capture-rest").evaluate((node: HTMLElement) => node.scrollHeight - node.clientHeight);
    await expectBannerFullyVisible(page);
    expect(idle).toBeLessThanOrEqual(1);
    await clickCloseCenter(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByTestId("xp-next")).toBeVisible();
  }
});

test("a large amount asks for confirmation before it books", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("200");
  await page.getByTestId("done").click();
  await expect(page.getByRole("button", { name: "Ja, stimmt" })).toBeVisible();
  await expect(page.getByTestId("done")).toHaveCount(0);
  await expect(page.getByTestId("reward")).toHaveCount(0);
  await page.getByRole("button", { name: "Ja, stimmt" }).click();
  await finishReward(page);
  await expect(page.locator(".stil-modal-heading")).toHaveText("Was hast du gemacht?");
});
