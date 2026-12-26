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

test("auto uses a bought skill, and a reload does not charge twice", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  const mine = await deviceId(page);
  const start = Date.parse("2026-11-22T08:00:00Z");
  await seedRows(
    page,
    [1, 2, 3, 4].map((stage) =>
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
  await expect(page.getByTestId("skill-purse")).toContainText("600");
  await page.getByTestId("skill-card-spurt").click();
  await page.getByTestId("skill-act-spurt").click();
  await expect(page.getByTestId("skill-purse")).toContainText("200");
  await page.getByTestId("skill-act-spurt").click();
  await expect(page.getByTestId("skill-slot-2")).toContainText("Spurt");
  await page.getByTestId("skill-back").click();
  await arm(page);
  await page.getByTestId("mission-go").click();
  const skill = page.getByTestId("skill-3");
  await expect(skill).toContainText("Spurt");
  await expect(skill).not.toHaveAttribute("data-locked", "1");
  await expect(skill).toBeDisabled();
  await expect(page.getByTestId("label-charge")).toHaveText("Ansturm");
  await expect(page.getByTestId("label-breath")).toHaveText("Heilung");
  await expect(page.getByTestId("skill-4")).toHaveAttribute("data-locked", "1");
  await page.screenshot({ path: `${SHOTS}/p3-kampf-412x915.png`, animations: "disabled" });

  await page.setViewportSize({ width: 412, height: 892 });
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-skills").click();
  const purse = page.getByTestId("skill-purse");
  const carried = Number((await purse.innerText()).replace(/\D/g, ""));
  expect(carried).toBeGreaterThanOrEqual(200);
  expect(carried).toBeLessThan(400);
  await expect(page.getByTestId("skill-slot-2")).toContainText("Spurt");
  await expect(page.getByTestId("skill-act-spurt")).toHaveCount(0);
  await page.getByTestId("skill-back").click();
  await page.getByTestId("nav-skills").click();
  await expect(purse).toHaveText(String(carried));
  await page.getByTestId("skill-back").click();
  await arm(page);
  await page.getByTestId("mission-go").click();
  await expect(page.getByTestId("skill-3")).toContainText("Spurt");
  await expect(page.getByTestId("skill-3")).toBeDisabled();
  await page.screenshot({ path: `${SHOTS}/p3-kampf-412x892.png`, animations: "disabled" });
});

async function arm(page: Page): Promise<void> {
  await page.evaluate(() => {
    const host = window as unknown as Record<string, number>;
    host.__califitFightSeed = 1;
    host.__califitFightScale = 40;
  });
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
