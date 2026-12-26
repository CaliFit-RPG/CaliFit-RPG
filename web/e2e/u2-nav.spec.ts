import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import { canonicalEventJson, plusDays, today } from "../src/engine";
import { dayOfWeekValue } from "../src/engine/time";
import { exerciseEvent } from "../src/ui/journal";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const LABELS = ["Erfassen", "Charakter", "Ausrüstung", "Fähigkeiten", "Missionen", "Bestenliste"] as const;
const TABS = ["nav-capture", "nav-character", "nav-gear", "nav-skills", "nav-quests", "nav-board"] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function expectMenuButtonLeft(page: import("@playwright/test").Page) {
  const header = await page.locator(".header").boundingBox();
  const button = await page.locator(".menu-button").boundingBox();
  expect(header).toBeTruthy();
  expect(button).toBeTruthy();
  expect(Math.abs((button?.x ?? 0) - (header?.x ?? 0))).toBeLessThanOrEqual(16);
}

async function expectTabs(page: import("@playwright/test").Page) {
  await expect(page.locator(".band button")).toHaveCount(6);
  for (const [index, id] of TABS.entries()) {
    const tab = page.getByTestId(id);
    await expect(tab).toHaveAttribute("aria-label", LABELS[index] ?? "");
    await expect(tab).toHaveText("");
    const box = await tab.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(48);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
  }
}

test("five icon tabs open the board and the menu no longer lists it", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("nav-character")).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".header")).not.toContainText("LP");
  await expectMenuButtonLeft(page);
  await expectTabs(page);
  await page.screenshot({ path: `${SHOTS}/u2-leiste-412x915.png` });

  await page.getByTestId("top-menu").click();
  await expectMenuButtonLeft(page);
  const openMenu = await page.locator(".header .menu").boundingBox();
  const openHeader = await page.locator(".header").boundingBox();
  const openButton = await page.locator(".menu-button").boundingBox();
  expect(openMenu?.width ?? 0).toBeGreaterThan((openHeader?.width ?? 0) - 32);
  expect(openMenu?.y ?? 0).toBeGreaterThanOrEqual((openButton?.y ?? 0) + (openButton?.height ?? 0) - 4);
  await expect(page.getByTestId("menu-board")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bestenliste" })).toHaveCount(1);
  await page.screenshot({ path: `${SHOTS}/u2-menue-412x915.png` });
  await page.getByTestId("top-menu").click();

  await page.getByTestId("nav-capture").click();
  await expect(page.locator(".header")).not.toContainText("LP");
  await page.getByTestId("nav-board").click();
  await expect(page.locator(".header")).not.toContainText("LP");
  await expect(page.locator(".header")).not.toContainText("Verteidigung");
  await expect(page.getByTestId("series-Held1")).toHaveCount(0);
  await expect(page.locator(".rest-mark")).toHaveCount(0);
  await expect(page.getByTestId("screen-board")).toBeVisible();
  await expect(page.getByTestId("nav-board")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-back")).toHaveCount(0);
  await expect(page.getByText("Deine Serie startet mit der ersten geschafften Woche")).toHaveCount(0);
  await expect(page.getByText("Rang")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/u2-bestenliste-412x915.png` });

  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/u2-bestenliste-412x892.png` });
  await page.getByTestId("nav-character").click();
  await expect(page.getByTestId("nav-character")).toHaveAttribute("aria-current", "page");
  await expectTabs(page);
  await expectMenuButtonLeft(page);
  await page.screenshot({ path: `${SHOTS}/u2-leiste-412x892.png` });
  await page.getByTestId("top-menu").click();
  await expectMenuButtonLeft(page);
  const openMenuSmall = await page.locator(".header .menu").boundingBox();
  const openHeaderSmall = await page.locator(".header").boundingBox();
  expect((openMenuSmall?.width ?? 0)).toBeGreaterThan((openHeaderSmall?.width ?? 0) - 32);
  await expect(page.getByTestId("menu-board")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/u2-menue-412x892.png` });
});

test("a fulfilled week shows a series badge that is not the level pip", async ({ page }) => {
  const nowMs = Date.now();
  const asOf = today({ now: () => nowMs });
  const monday = plusDays(asOf, -(dayOfWeekValue(asOf) - 1));
  const previousMonday = plusDays(monday, -7);
  const previousWednesday = plusDays(previousMonday, 2);
  const events = [previousMonday, previousWednesday, asOf].map((day) =>
    exerciseEvent({
      personId: "Held1",
      deviceId: "geraet",
      exercise: "PUSHUP",
      amount: 15,
      localDate: day,
      nowMs: Date.parse(`${day}T08:00:00.000Z`),
    }),
  );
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
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("series-Held1")).toHaveAttribute("aria-label", "Serie 1");
  await page.screenshot({ path: `${SHOTS}/u2-serie-412x915.png` });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/u2-serie-412x892.png` });
  await expect(page.getByTestId("series-Held1").locator("svg")).toHaveCount(1);
  await expect(page.getByTestId("board-level-Held1")).toHaveText("2");
  await expect(page.getByTestId("board-level-Held1").locator("svg")).toHaveCount(0);
});
