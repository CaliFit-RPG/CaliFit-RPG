import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, newUlid, type GameEvent } from "../src/engine";
import { exerciseEvent, missionEvent, welcomeEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("a keyed area-boss win drops one unique, and the tile equips", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  const mine = await deviceId(page);
  await seedRows(page, training(mine));
  await page.reload();
  await passHero(page);

  await page.getByTestId("nav-quests").click();
  await page.evaluate(() => {
    const host = window as unknown as Record<string, number>;
    host.__califitFightSeed = 1;
    host.__califitFightScale = 40;
    host.__califitStage = 20;
  });
  await page.getByTestId("mission-go").click();
  await expect(page.getByTestId("mission-banner")).toHaveText("GESCHAFFT!");
  const found = page.getByTestId("unique-found");
  await expect(found).toContainText("Laubwacht");
  await expect(found.locator(".kachel-rahmen")).toHaveAttribute("style", /#c4922a/);
  await page.getByTestId("mission-chest").click();
  await expect(found).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/unique-fund-412x915.png`, animations: "disabled" });
  await page.getByTestId("mission-done").click();

  await page.getByTestId("nav-gear").click();
  await expect(page.getByRole("heading", { name: "Ausrüstung" })).toBeVisible();
  const tile = page.locator("[data-testid^=gear-item-]").filter({ hasText: "Laubwacht" });
  await expect(tile).toHaveCount(1);
  await expect(page.getByTestId("gear-figure").locator("[data-gear]")).toHaveCount(0);
  await tile.click();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByTestId("gear-figure").locator("[data-gear='umhang']")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/unique-angelegt-412x915.png`, animations: "disabled" });

  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await expect(page.locator("[data-testid^=gear-item-]").filter({ hasText: "Laubwacht" })).toHaveCount(1);
  await expect(page.getByTestId("gear-figure").locator("[data-gear='umhang']")).toBeVisible();

  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await expect(page.getByTestId("reward")).toBeVisible();
  await expect(page.getByTestId("reward-uniques")).toContainText("Laubwacht");
  await expect(page.getByTestId("reward").locator(".reward-doll [data-gear='umhang']")).toBeVisible();
  await expect(page.getByTestId("reward-uniques").locator(".kachel-rahmen")).toHaveAttribute("style", /#c4922a/);

  await page.setViewportSize({ width: 412, height: 892 });
  await expect(page.getByTestId("reward-uniques")).toContainText("Laubwacht");
  await page.screenshot({ path: `${SHOTS}/unique-belohnung-412x892.png`, animations: "disabled" });
});

test("an old save keeps its chest and gains no unique on its own", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  const mine = await deviceId(page);
  const welcome = welcomeEvent({ personId: "Held1", deviceId: mine, nowMs: Date.parse("2026-11-01T08:00:00Z") });
  const oldBoss = missionEvent({
    personId: "Held1",
    deviceId: mine,
    nowMs: Date.parse("2026-11-02T08:00:00Z"),
    stage: 20,
    won: true,
    durationS: 30,
    goldDelta: 10,
    keyUsed: true,
    loot: [],
  });
  await seedRows(page, [welcome, oldBoss]);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await expect(page.locator("[data-testid^=gear-item-]")).toHaveCount(3);
  await expect(page.getByText("Laubwacht")).toHaveCount(0);
  await expect(page.getByTestId("gear-figure").locator("[data-slot]")).toHaveCount(0);

  await page.setViewportSize({ width: 412, height: 892 });
  await expect(page.locator("[data-testid^=gear-item-]")).toHaveCount(3);
});

test("the shield sits on the figure and the amulet stays a tile", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  const mine = await deviceId(page);
  const shieldId = newUlid(Date.parse("2026-11-03T08:00:00Z"));
  const heartId = newUlid(Date.parse("2026-11-04T08:00:00Z"));
  await seedRows(page, [
    missionEvent({
      personId: "Held1",
      deviceId: mine,
      nowMs: Date.parse("2026-11-03T08:00:00Z"),
      stage: 40,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: true,
      loot: [{ itemId: shieldId, slot: "schild", ilvl: 1, quality: 4, uniqueId: "wellenschild", bonus: { life: 10, magicFind: 8 } }],
    }),
    missionEvent({
      personId: "Held1",
      deviceId: mine,
      nowMs: Date.parse("2026-11-04T08:00:00Z"),
      stage: 60,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: true,
      loot: [{ itemId: heartId, slot: "amulett", ilvl: 1, quality: 4, uniqueId: "sturmherz", bonus: { dmg: 8, life: 5, magicFind: 6 } }],
    }),
  ]);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await page.getByTestId(`gear-item-${shieldId}`).click();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByTestId(`gear-item-${shieldId}`)).toContainText("Wellenpanzer");
  await expect(page.getByTestId(`gear-item-${shieldId}`)).toContainText("10%");
  await expect(page.getByTestId(`gear-item-${shieldId}`)).toContainText("8%");
  await expect(page.getByTestId("gear-figure").locator("[data-gear='ruestung']")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/p2b-panzer-brett-412x915.png", animations: "disabled" });
  await expect(page.getByTestId("gear-figure").locator("[data-gear='schild']")).toHaveCount(0);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await expect(page.locator("[data-testid^=gear-item-]").filter({ hasText: "Wellenpanzer" })).toHaveCount(1);
  await expect(page.getByTestId("gear-figure").locator("[data-gear='ruestung']")).toBeVisible();
  await page.getByTestId(`gear-item-${heartId}`).click();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByTestId("gear-slot-amulett").locator(".kachel-rahmen")).toHaveAttribute("style", /#c4922a/);
  await expect(page.getByTestId("gear-figure").locator("[data-gear='amulett']")).toHaveCount(0);
  await page.setViewportSize({ width: 412, height: 892 });
  await expect(page.getByTestId("gear-figure").locator("[data-gear='ruestung']")).toBeVisible();
  await page.screenshot({ path: "/opt/cursor/artifacts/p2b-panzer-brett-412x892.png", animations: "disabled" });
  await expect(page.getByTestId("gear-slot-amulett")).toContainText("Sturmherz");
});

function training(device: string) {
  const rows = [];
  for (let day = 0; day < 24; day += 1) {
    const nowMs = Date.UTC(2026, 9, 1 + day, 8, 0, 0);
    const localDate = new Date(nowMs).toISOString().slice(0, 10);
    rows.push(exerciseEvent({ personId: "Held1", deviceId: device, exercise: "PUSHUP", amount: 1500, localDate, nowMs }));
    rows.push(exerciseEvent({ personId: "Held1", deviceId: device, exercise: "SITUP", amount: 3000, localDate, nowMs: nowMs + 1 }));
    rows.push(exerciseEvent({ personId: "Held1", deviceId: device, exercise: "PLANK", amount: 9000, localDate, nowMs: nowMs + 2 }));
  }
  return rows;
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
