import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, plusDays, today, type GameEvent, type PersonId } from "../src/engine";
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

async function expectTargets(page: Page, ids: readonly string[]) {
  for (const id of ids) {
    const box = await page.getByTestId(id).boundingBox();
    expect(box, id).not.toBeNull();
    expect(box?.width ?? 0, id).toBeGreaterThanOrEqual(48);
    expect(box?.height ?? 0, id).toBeGreaterThanOrEqual(48);
  }
}

test("plus steps add up and the preview uses the sum", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await expect(page.getByTestId("quick-10")).toHaveCount(0);
  await page.getByTestId("add-20").click();
  await page.getByTestId("add-20").click();
  await page.getByTestId("add-20").click();
  await expect(page.getByTestId("amount")).toHaveValue("60");
  await expect(page.getByTestId("add-20")).not.toHaveClass(/on/);
  await expect(page.getByTestId("preview-xp")).toHaveCount(0);
  await expectTargets(page, ["amount-minus", "amount-plus", "add-5", "add-10", "add-20", "amount-reset"]);
  await both(page, "s8a-wiederholungen");

  await page.getByTestId("tile-PLANK").click();
  await expect(page.getByTestId("amount")).toHaveValue("");
  await page.getByTestId("add-60").click();
  await expect(page.getByTestId("add-60")).toHaveText("+1m");
  await expect(page.getByTestId("add-10")).toHaveText("+10s");
  await expect(page.getByTestId("add-30")).toHaveText("+30s");
  await expect(page.getByTestId("amount")).toHaveValue("1:00");
  await expect(page.getByTestId("preview-xp")).toHaveCount(0);
  await both(page, "s8a-plank");

  await page.getByTestId("tile-JOG").click();
  await expect(page.getByTestId("add-5")).toHaveText("+5m");
  await expect(page.getByTestId("add-10")).toHaveText("+10m");
  await expect(page.getByTestId("add-15")).toHaveText("+15m");
  await page.getByTestId("add-15").click();
  await expect(page.getByTestId("amount")).toHaveValue("15m");
  await expect(page.getByTestId("preview-xp")).toHaveCount(0);
  await page.getByTestId("amount-reset").click();
  await expect(page.getByTestId("amount")).toHaveValue("0m");
  await expect(page.getByTestId("preview-xp")).toHaveCount(0);
  await page.getByTestId("add-15").click();
  await both(page, "s8a-joggen");

  await page.getByTestId("amount").fill("600");
  await expect(page.getByTestId("amount-plus")).toBeDisabled();
  await expect(page.getByTestId("add-15")).toBeDisabled();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("record-PLANK")).toHaveText("0:00");
  await expect(page.getByTestId("record-JOG")).toHaveText("10m");
  await expect(page.getByTestId("record-JOG")).toHaveAttribute("aria-label", "Joggen 10m");
  const stored = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    const rows = await new Promise<Array<{ body?: string }>>((resolve, reject) => {
      const tx = db.transaction("events", "readonly");
      const request = tx.objectStore("events").getAll();
      request.onsuccess = () => resolve(request.result as Array<{ body?: string }>);
      request.onerror = () => reject(request.error ?? new Error("read"));
    });
    db.close();
    return rows.map((row) => row.body ?? "");
  });
  expect(stored.some((body) => body.includes('"exercise":"JOG"') && body.includes('"amount":10'))).toBe(true);
  expect(stored.some((body) => body.includes("10m"))).toBe(false);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.screenshot({ path: `${SHOTS}/s9-joggen-kachel-412x915.png` });
});

test("the shield opens a family series without words on the button", async ({ page }) => {
  await seedSeries(page);
  const button = page.getByTestId("stat-shields");
  await expect(button).toHaveAttribute("aria-label", "Schutzschilde 1");
  await expect(button).toHaveText("");
  const target = await button.boundingBox();
  expect(target?.width ?? 0).toBeGreaterThanOrEqual(48);
  expect(target?.height ?? 0).toBeGreaterThanOrEqual(48);
  await button.click();
  await expect(page.getByRole("dialog", { name: "SCHILD" })).toBeVisible();
  await expect(page.getByTestId("shield-mark-0")).not.toHaveClass(/is-empty/);
  await expect(page.getByTestId("shield-mark-1")).toHaveClass(/is-empty/);
  await expect(page.locator("[data-testid^=shield-box-].on")).toHaveCount(2);
  await expect(page.getByTestId("shield-current-row-Held1")).toHaveAttribute("data-place", "1");
  await expect(page.getByTestId("shield-current-row-Held1")).toHaveAttribute("data-amount", "6");
  await expect(page.getByTestId("shield-current-row-Held1")).toHaveClass(/is-self/);
  await expect(page.getByTestId("shield-current-row-Held2")).toHaveAttribute("data-place", "1");
  await expect(page.getByTestId("shield-current-row-Held3")).toHaveAttribute("data-place", "3");
  await expect(page.getByTestId("shield-current-row-Held3")).toHaveAttribute("data-amount", "2");
  await expect(page.getByTestId("shield-current-row-Held4")).toHaveAttribute("data-place", "4");
  await expect(page.getByTestId("shield-current-row-Held4").locator("img")).toHaveCount(0);
  await expect(page.getByTestId("shield-longest-row-Held3")).toHaveAttribute("data-amount", "4");
  await expect(page.getByTestId("shield-longest-row-Held3")).toHaveAttribute("data-place", "3");
  await expect(page.getByTestId("shield-longest-row-Held1")).toHaveClass(/is-self/);
  await expect(page.getByTestId("shield-current-row-Held1").locator("img")).toHaveAttribute("src", "/art/stil/pokal.webp");
  const row = await page.getByTestId("shield-current-row-Held1").boundingBox();
  expect(row?.height ?? 0).toBeGreaterThanOrEqual(48);
  await expectClearOfClose(page);
  await page.screenshot({ path: `${SHOTS}/s8a-schild-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await expectClearOfClose(page);
  await page.screenshot({ path: `${SHOTS}/s8a-schild-412x892.png` });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

async function expectClearOfClose(page: Page) {
  await expect(page.getByTestId("shield-longest-row-Held4")).toBeInViewport();
  const row = await page.getByTestId("shield-longest-row-Held4").boundingBox();
  const close = await page.getByRole("button", { name: "Schließen" }).boundingBox();
  expect(row).not.toBeNull();
  expect(close).not.toBeNull();
  expect((row?.y ?? 0) + (row?.height ?? 0)).toBeLessThanOrEqual(close?.y ?? 0);
}

async function seedSeries(page: Page) {
  const asOf = today({ now: () => Date.now() });
  const monday = plusDays(asOf, -(dayOfWeekValue(asOf) - 1));
  const events: GameEvent[] = [];
  let tick = 0;
  const train = (personId: PersonId, weeksAgo: readonly number[]) => {
    for (const ago of weeksAgo) {
      const start = plusDays(monday, -7 * ago);
      for (const day of [start, plusDays(start, 2)]) {
        events.push(
          exerciseEvent({
            personId,
            deviceId: "geraet",
            exercise: "PUSHUP",
            amount: 15,
            localDate: day,
            nowMs: Date.parse(`${day}T08:00:00.000Z`) + tick,
          }),
        );
        tick += 1;
      }
    }
  };
  train("Held1", [1, 2, 3, 4, 5, 6]);
  train("Held2", [1, 2, 3, 4, 5, 6]);
  train("Held3", [1, 2, 4, 5, 6, 7]);
  await page.setViewportSize({ width: 412, height: 915 });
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
