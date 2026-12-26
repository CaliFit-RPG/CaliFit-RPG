import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, plusDays, today } from "../src/engine";
import { dayOfWeekValue } from "../src/engine/time";
import { exerciseEvent } from "../src/ui/journal";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function both(page: Page, name: string) {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.screenshot({ path: `${SHOTS}/${name}-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/${name}-412x892.png` });
  await page.setViewportSize({ width: 412, height: 915 });
}

async function held1(page: Page) {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

async function expectNoSheetScroll(page: Page) {
  const extra = await page.locator(".sheet").evaluate((node) => node.scrollHeight - node.clientHeight);
  expect(extra).toBeLessThanOrEqual(1);
}

async function seed(page: Page, events: ReturnType<typeof exerciseEvent>[]) {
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
  await expect(page.getByTestId("stat-life")).toBeVisible();
}

test("character and values explain life without combat stats", async ({ page }) => {
  await held1(page);
  await expect(page.getByTestId("stat-life")).toHaveText("60");
  await expect(page.getByTestId("stat-life")).toHaveAttribute("aria-label", "Leben 60");
  await expect(page.locator(".header .stil-pill")).toHaveCount(1);
  await expect(page.locator(".header .stil-pill img")).toHaveAttribute("src", "/art/stil/xp.webp");
  await expect(page.locator(".header img[src*='schild']")).toHaveCount(0);
  await expect(page.getByTestId("stat-shields")).toHaveClass(/is-empty/);
  await expect(page.locator("[data-testid^=shield-box-].on")).toHaveCount(0);
  await expectNoSheetScroll(page);
  await both(page, "s7-charakter");

  await page.getByTestId("attr-END").click();
  await expect(page.getByRole("dialog", { name: "Werte" })).toBeVisible();
  const life = (await page.getByTestId("stat-life").innerText()).trim();
  await expect(page.getByTestId("life-origin")).toHaveAttribute("aria-label", `Leben ${life}. Stufe 1 plus Ausdauer 5, mal 10.`);
  await expect(page.getByTestId("stat-armor")).toHaveCount(0);
  await expect(page.getByTestId("stat-attack")).toHaveCount(0);
  await expect(page.getByTestId("stat-damage")).toHaveCount(0);
  await expect(page.getByTestId("stat-days")).toHaveAttribute("aria-label", "Trainingstage 0");
  await expect(page.getByTestId("stat-days")).toContainText("0 Tage");
  await expect(page.getByTestId("day-box")).toHaveCount(1);
  await expect(page.locator(".day-box.on")).toHaveCount(0);
  await both(page, "s7-werte");
});

test("a record tile ranks the family and keeps a tie", async ({ page }) => {
  const day = "2026-11-28";
  const now = Date.parse(`${day}T08:00:00.000Z`);
  const events = [
    exerciseEvent({ personId: "Held3", deviceId: "geraet", exercise: "PUSHUP", amount: 20, localDate: day, nowMs: now }),
    exerciseEvent({ personId: "Held1", deviceId: "geraet", exercise: "PUSHUP", amount: 10, localDate: day, nowMs: now + 1 }),
    exerciseEvent({ personId: "Held2", deviceId: "geraet", exercise: "PUSHUP", amount: 10, localDate: day, nowMs: now + 2 }),
  ];
  await page.setViewportSize({ width: 412, height: 915 });
  await seed(page, events);
  await page.getByTestId("record-PUSHUP").click();
  await expect(page.getByRole("dialog", { name: "REKORD Liegestütz" })).toBeVisible();
  await expect(page.locator(".record-who")).toHaveText(["Held3", "Held1", "Held2", "Held4"]);
  await expect(page.getByTestId("record-row-Held3")).toHaveAttribute("data-place", "1");
  await expect(page.getByTestId("record-row-Held1")).toHaveAttribute("data-place", "2");
  await expect(page.getByTestId("record-row-Held2")).toHaveAttribute("data-place", "2");
  await expect(page.getByTestId("record-row-Held4")).toHaveAttribute("data-place", "4");
  await expect(page.getByTestId("record-row-Held4")).toHaveAttribute("data-amount", "0");
  await expect(page.getByTestId("record-row-Held1")).toHaveClass(/is-self/);
  await expect(page.getByTestId("record-row-Held3").locator("img")).toHaveAttribute("src", "/art/stil/pokal.webp");
  await expect(page.getByTestId("record-row-Held1").locator("img")).toHaveAttribute("src", "/art/stil/pokal-silber.webp");
  await expect(page.getByTestId("record-row-Held4").locator("img")).toHaveCount(0);
  const row = await page.getByTestId("record-row-Held1").boundingBox();
  expect(row?.height).toBeGreaterThanOrEqual(48);
  await both(page, "s7-rekord");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the week shows the shield and four progress boxes", async ({ page }) => {
  const asOf = today({ now: () => Date.now() });
  const monday = plusDays(asOf, -(dayOfWeekValue(asOf) - 1));
  const events = [];
  for (let week = 4; week >= 1; week -= 1) {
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
  await page.setViewportSize({ width: 412, height: 915 });
  await seed(page, events);
  await expect(page.getByTestId("stat-shields")).toHaveAttribute("aria-label", "Schutzschilde 1");
  await expect(page.getByTestId("stat-shields")).not.toHaveClass(/is-empty/);
  await page.getByTestId("stat-shields").click();
  await expect(page.getByRole("dialog", { name: "SCHILD" })).toBeVisible();
  await expect(page.locator("[data-testid^=shield-box-].on")).toHaveCount(4);
  await expect(page.getByTestId("week-chart-slot")).toBeVisible();
  await expectNoSheetScroll(page);
  await both(page, "s7-woche");
});
