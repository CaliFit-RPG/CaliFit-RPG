import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import { canonicalEventJson, plusDays, today } from "../src/engine";
import { exerciseEvent } from "../src/ui/journal";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function held1(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

async function expectSheetFits(page: import("@playwright/test").Page) {
  await expect(page.getByTestId("week-chart-slot")).toBeInViewport();
  await expect(page.getByTestId("record-JOG")).toBeInViewport();
  const top = await page.locator(".sheet").evaluate((node) => node.scrollTop);
  expect(top).toBe(0);
}

test("character sheet at rest, both phone sizes, and Los opens capture", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await expect(page.getByTestId("install-hint")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/s2-start-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/s2-start-412x892.png` });

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toHaveText("0 / 29 XP");
  await expect(page.getByTestId("stat-life")).toHaveAttribute("aria-label", "Leben 60");
  await expect(page.locator(".sheet .figure")).toHaveAttribute("data-state", "ruht");
  await expect(page.getByTestId("nav-character")).toHaveAttribute("aria-current", "page");
  const active = await page.getByTestId("nav-character").locator("img").boundingBox();
  const idle = await page.getByTestId("nav-gear").locator("img").boundingBox();
  expect(active && idle && active.width > idle.width * 1.08).toBe(true);
  const tenths = await page.locator("[data-testid^=week-bar-]").evaluateAll((nodes) =>
    nodes.map((node) => Number(node.getAttribute("data-tenths"))),
  );
  expect(tenths).toHaveLength(7);
  expect(tenths.every((value) => value === 0)).toBe(true);
  await expectSheetFits(page);
  await page.screenshot({ path: `${SHOTS}/s2-charakter-0xp-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectSheetFits(page);
  await page.screenshot({ path: `${SHOTS}/s2-charakter-0xp-412x892.png` });

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByRole("button", { name: "Los" }).click();
  await expect(page.getByTestId("tile-PUSHUP")).toBeVisible();
  await expect(page.getByTestId("nav-capture")).toHaveAttribute("aria-current", "page");
});

test("a week with XP raises a bar and the board keeps the active tab", async ({ page }) => {
  await held1(page);
  await page.getByRole("button", { name: "Los" }).click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.locator(".sheet .figure")).toHaveAttribute("data-state", "frisch");
  await page.getByTestId("attr-STR").click();
  await expect(page.getByRole("dialog", { name: "Werte" })).toBeFocused();
  await expect(page.getByTestId("xp-value")).toHaveText("20 XP");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const tenths = await page.locator("[data-testid^=week-bar-]").evaluateAll((nodes) =>
    nodes.map((node) => Number(node.getAttribute("data-tenths"))),
  );
  expect(Math.max(...tenths)).toBeGreaterThan(0);
  await expectSheetFits(page);
  await page.screenshot({ path: `${SHOTS}/s2-charakter-woche-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectSheetFits(page);
  await page.screenshot({ path: `${SHOTS}/s2-charakter-woche-412x892.png` });

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("nav-board")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("screen-board")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s2-bestenliste-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/s2-bestenliste-412x892.png` });
});

test("free points stay tappable and spending one updates the attribute", async ({ page }) => {
  await held1(page);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-profile").click();
  await page.getByTestId("person-Held3").click();
  await passHero(page);
  await page.getByRole("button", { name: "Los" }).click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("15");
  await page.getByTestId("done").click();
  await finishReward(page);
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("point-STR")).toBeVisible();
  const box = await page.getByTestId("point-STR").boundingBox();
  expect(box && box.width >= 44 && box.height >= 44).toBe(true);
  await page.screenshot({ path: `${SHOTS}/s2-charakter-punkte-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expect(page.getByTestId("point-STR")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s2-charakter-punkte-412x892.png` });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("point-STR").click();
  await expect(page.getByTestId("point-STR")).toHaveCount(0);
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("data-points", "1");
});

test("a workout older than a week rests the figure", async ({ page }) => {
  const asOf = today({ now: () => Date.now() });
  const day = plusDays(asOf, -8);
  const event = exerciseEvent({
    personId: "Held1",
    deviceId: "geraet",
    exercise: "PUSHUP",
    amount: 10,
    localDate: day,
    nowMs: Date.parse(`${day}T08:00:00.000Z`),
  });
  await page.goto("/");
  await page.evaluate((row) => {
    return new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["events", "meta"], "readwrite");
        tx.objectStore("meta").put("Held1", "personId");
        tx.objectStore("events").clear();
        tx.objectStore("events").put(row);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, { id: event.id, body: canonicalEventJson(event) });
  await page.reload();
  await passHero(page);
  await expect(page.locator(".sheet .figure")).toHaveAttribute("data-state", "ruht");
  await page.getByTestId("attr-STR").click();
  await expect(page.getByTestId("xp-value")).not.toHaveText("0 XP");
});
