import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import { canonicalEventJson, plusDays, today } from "../src/engine";
import { dayOfWeekValue } from "../src/engine/time";
import { exerciseEvent } from "../src/ui/journal";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("character sheet is a glance at both phone sizes", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toHaveText("0 / 29 XP");
  await page.getByTestId("attr-STR").click();
  await expect(page.getByRole("dialog", { name: "Werte" })).toBeFocused();
  await expect(page.getByTestId("xp-value")).toHaveText("0 XP");
  await expect(page.getByTestId("life-origin")).toHaveAttribute("aria-label", "Leben 60. Stufe 1 plus Ausdauer 5, mal 10.");
  await expect(page.getByTestId("stat-armor")).toHaveCount(0);
  await expect(page.getByTestId("stat-attack")).toHaveCount(0);
  await expect(page.getByTestId("stat-damage")).toHaveCount(0);
  await expect(page.getByTestId("stat-days")).toHaveAttribute("aria-label", "Trainingstage 0");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("record-PUSHUP")).toHaveAttribute("data-day", "0");
  await expect(page.getByTestId("record-PUSHUP")).toHaveAttribute("aria-label", "Liegestütz 0");
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("aria-label", "STÄ 5, Stärke 5, Grundwert 5, Training 0, Verteilt 0");
  await expect(page.getByTestId("stat-shields")).toHaveAttribute("aria-label", "Schutzschilde 0");
  await expect(page.getByTestId("series-hint")).toHaveCount(0);
  await expect(page.locator(".header")).not.toContainText("Verteidigung");
  await expectGlance(page);
  await page.screenshot({ path: `${SHOTS}/u1-start-412x915.png` });

  await page.setViewportSize({ width: 412, height: 892 });
  await expectGlance(page);
  await page.screenshot({ path: `${SHOTS}/u1-start-412x892.png` });

  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await expect(page.getByTestId("reward")).toBeVisible();
  await expect(page.getByText("Stark!")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/u1-erfassen-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/u1-erfassen-412x892.png` });
  await page.setViewportSize({ width: 412, height: 915 });
  await finishReward(page);
  await page.getByRole("button", { name: "Schließen" }).click();
  await page.getByTestId("attr-STR").click();
  await expect(page.getByRole("dialog", { name: "Werte" })).toBeFocused();
  await expect(page.getByTestId("stat-days")).toHaveAttribute("aria-label", "Trainingstage 1");
  await expect(page.getByTestId("xp-value")).toHaveText("20 XP");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("stat-life")).toHaveAttribute("aria-label", "Leben 60");
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("aria-label", "STÄ 6, Stärke 6, Grundwert 5, Training 1, Verteilt 0");
  await expect(page.getByTestId("record-PUSHUP")).toHaveAttribute("data-day", "10");
  await expect(page.getByTestId("record-PUSHUP")).toHaveAttribute("data-week", "10");
  await expect(page.getByTestId("record-PUSHUP")).toHaveAttribute("aria-label", "Liegestütz 10");
  await expect(page.getByTestId("reward")).toHaveCount(0);
  await expectGlance(page);
  await page.screenshot({ path: `${SHOTS}/u1-eintrag-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectGlance(page);
  await page.screenshot({ path: `${SHOTS}/u1-eintrag-412x892.png` });

  await page.setViewportSize({ width: 412, height: 915 });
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
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("data-base", "6");
  await expect(page.getByTestId("attr-STR")).toHaveAttribute("data-form", "1");
  await expect(page.getByTestId("point-STR")).toBeVisible();
  await expect(page.getByTestId("record-PUSHUP")).toHaveAttribute("data-day", "15");
  await expect(page.getByTestId("record-PUSHUP")).toHaveAttribute("data-week", "15");
  await expectGlance(page);
  await page.screenshot({ path: `${SHOTS}/u1-punkte-412x915.png` });

  await page.setViewportSize({ width: 412, height: 892 });
  await expectGlance(page);
  await page.screenshot({ path: `${SHOTS}/u1-punkte-412x892.png` });
});

test("four fulfilled weeks fill one shield and show the series", async ({ page }) => {
  await seedWeeks(page, 4);
  await expect(page.getByTestId("stat-shields")).toHaveAttribute("aria-label", "Schutzschilde 1");
  await expect(page.getByTestId("stat-shields")).toHaveAttribute("data-shields", "1");
  await expect(page.getByTestId("stat-shields")).toHaveText("");
  await page.getByTestId("stat-shields").click();
  await expect(page.getByRole("dialog", { name: "SCHILD" })).toBeVisible();
  await expect(page.getByTestId("shield-mark-0")).not.toHaveClass(/is-empty/);
  await expect(page.getByTestId("shield-mark-1")).toHaveClass(/is-empty/);
  await expect(page.locator("[data-testid^=shield-box-].on")).toHaveCount(4);
});

test("eight fulfilled weeks fill both shields", async ({ page }) => {
  await seedWeeks(page, 8);
  await expect(page.getByTestId("stat-shields")).toHaveAttribute("aria-label", "Schutzschilde 2");
  await expect(page.getByTestId("stat-shields")).toHaveAttribute("data-shields", "2");
  await page.getByTestId("stat-shields").click();
  await expect(page.getByTestId("shield-mark-0")).not.toHaveClass(/is-empty/);
  await expect(page.getByTestId("shield-mark-1")).not.toHaveClass(/is-empty/);
  await expect(page.locator("[data-testid^=shield-box-].on")).toHaveCount(4);
});

async function seedWeeks(page: import("@playwright/test").Page, weeks: number) {
  const asOf = today({ now: () => Date.now() });
  const monday = plusDays(asOf, -(dayOfWeekValue(asOf) - 1));
  const events = [];
  for (let week = weeks; week >= 1; week -= 1) {
    const start = plusDays(monday, -7 * week);
    for (const day of [start, plusDays(start, 2)]) {
      events.push(
        exerciseEvent({
          personId: "Held1",
          deviceId: "geraet",
          exercise: "PUSHUP",
          amount: 15,
          localDate: day,
          nowMs: Date.parse(`${day}T08:00:00.000Z`),
        }),
      );
    }
  }
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await page.evaluate((rows) => {
    return new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["events", "meta"], "readwrite");
        tx.objectStore("meta").put("Held1", "personId");
        tx.objectStore("events").clear();
        for (const row of rows) {
          tx.objectStore("events").put(row);
        }
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, events.map((event) => ({ id: event.id, body: canonicalEventJson(event) })));
  await page.reload();
  await passHero(page);
  await expect(page.getByTestId("stat-shields")).toBeVisible();
}

async function expectGlance(page: import("@playwright/test").Page) {
  await expect(page.getByTestId("xp-next")).toBeInViewport();
  await expect(page.getByTestId("attr-END")).toBeInViewport();
  await expect(page.getByTestId("record-JOG")).toBeInViewport();
  await expect(page.getByTestId("week-chart-slot")).toBeInViewport();
  const fit = await page.locator(".sheet").evaluate((node) => ({ top: node.scrollTop, extra: node.scrollHeight - node.clientHeight }));
  expect(fit.top).toBe(0);
  expect(fit.extra).toBeLessThanOrEqual(1);
}
