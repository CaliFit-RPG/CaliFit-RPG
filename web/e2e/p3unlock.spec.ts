import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, type GameEvent } from "../src/engine";
import { missionEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("a skill is bought once and placed, at both phone heights", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  const mine = await deviceId(page);
  const start = Date.parse("2026-11-21T08:00:00Z");
  await seedRows(
    page,
    [1, 2, 3].map((stage) =>
      missionEvent({
        personId: "Held1",
        deviceId: mine,
        nowMs: start + stage * 1000,
        stage,
        won: true,
        durationS: 10,
        goldDelta: 150,
        keyUsed: false,
        loot: [],
      }),
    ),
  );
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-skills").click();
  await expect(page.getByTestId("skill-board")).toBeVisible();
  await expect(page.getByTestId("header-gold")).toContainText("450");
  await page.getByTestId("skill-card-spurt").click();
  await expectTouch(page, "skill-back");
  await expectTouch(page, "skill-act-spurt");
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: `${SHOTS}/p3-kauf-touch-412x915.png` });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 412, height: 892 });
  await page.getByTestId("skill-card-spurt").click();
  await expectTouch(page, "skill-back");
  await expectTouch(page, "skill-act-spurt");
  await expectNoHorizontalScroll(page);
  await page.screenshot({ path: `${SHOTS}/p3-kauf-touch-412x892.png` });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 412, height: 915 });
  await expect(page.getByTestId("skill-slot-0")).toHaveAttribute("data-skill", "charge");
  await expect(page.getByTestId("skill-slot-2")).toHaveAttribute("data-skill", "");
  await page.getByTestId("skills-tab-passive").click();
  await page.getByTestId("skill-card-notfunke").click();
  await expect(page.getByTestId("skill-act-notfunke")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByTestId("skills-tab-hero").click();
  await page.getByTestId("skill-card-spurt").click();
  await page.getByTestId("skill-act-spurt").click();
  await expect(page.getByTestId("header-gold")).toContainText("100");
  await page.getByTestId("skill-act-spurt").click();
  await expect(page.getByTestId("skill-slot-2")).toContainText("Spurt");
  const board = page.getByTestId("skill-board");
  await board.scrollIntoViewIfNeeded();
  const box = await board.boundingBox();
  expect(box).toBeTruthy();
  await page.screenshot({ path: `${SHOTS}/p3-kauf-412x915.png`, clip: box ?? undefined });
  await page.reload();
  await passHero(page);
  await page.setViewportSize({ width: 412, height: 892 });
  await page.getByTestId("nav-skills").click();
  await expect(page.getByTestId("header-gold")).toContainText("100");
  await expect(page.getByTestId("skill-slot-2")).toContainText("Spurt");
  await expect(page.getByTestId("skill-act-spurt")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/p3-kauf-412x892.png` });
});

async function expectTouch(page: Page, testId: string): Promise<void> {
  const box = await page.getByTestId(testId).boundingBox();
  expect(box, testId).toBeTruthy();
  expect(box!.height, testId).toBeGreaterThanOrEqual(48);
  expect(box!.width, testId).toBeGreaterThanOrEqual(48);
  expect(box!.x, testId).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, testId).toBeLessThanOrEqual(412);
  const height = page.viewportSize()?.height ?? 0;
  expect(box!.y + box!.height, testId).toBeLessThanOrEqual(height);
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

async function freshWho(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(async () => {
    await new Promise<void>((done) => {
      const request = indexedDB.deleteDatabase("califit");
      request.onsuccess = () => done();
      request.onerror = () => done();
      request.onblocked = () => done();
    });
    localStorage.clear();
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
}

async function seedRows(page: Page, events: readonly GameEvent[]): Promise<void> {
  const stored = events.map((event) => ({ id: event.id, body: canonicalEventJson(event) }));
  await page.evaluate((rows) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        for (const row of rows) {
          tx.objectStore("events").put(row);
        }
        tx.oncomplete = () => {
          db.close();
          ok();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, stored);
}
