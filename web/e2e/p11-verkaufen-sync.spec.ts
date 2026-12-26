import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalEventJson, newUlid } from "../src/engine";
import { saleGold } from "../src/game/worn";
import { missionEvent } from "../src/ui/journal";
import { expectSync } from "./abgleich";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const RELAY = resolve(import.meta.dirname, "../../relay-worker");
const WRANGLER = resolve(import.meta.dirname, "../node_modules/.bin/wrangler");
const FAMILY = (JSON.parse(readFileSync(resolve(RELAY, "contract/cases.json"), "utf8")) as { fixtures: { familyToken: string } }).fixtures.familyToken;
const NOW = Date.parse("2026-11-21T08:00:00Z");
const ITEM = newUlid(NOW + 4);

test("zwei Geräte verkaufen dasselbe Teil einmal", async ({ page, browser, request }) => {
  test.setTimeout(120_000);
  resetDb();
  const found = missionEvent({
    personId: "Held1",
    deviceId: "01ADMNADMNADMNADMNADMNADMN",
    nowMs: NOW,
    stage: 1,
    won: true,
    durationS: 20,
    goldDelta: 10,
    keyUsed: true,
    loot: [{ itemId: ITEM, slot: "ring", ilvl: 1, quality: 0, bonus: { life: 4 } }],
  });
  const row = { id: found.id, body: canonicalEventJson(found) };
  await ready(page);
  const first = await page.evaluate(readDeviceId);
  expect((await request.post("/v1/join", { data: { deviceId: first, personId: "Held1" }, headers: auth(FAMILY) })).status()).toBe(200);
  await page.evaluate(putFamilyToken, FAMILY);
  const other = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, deviceScaleFactor: 2.625 });
  const second = await other.newPage();
  await ready(second);
  const secondId = await second.evaluate(readDeviceId);
  expect((await request.post("/v1/join", { data: { deviceId: secondId, personId: "Held1" }, headers: auth(FAMILY) })).status()).toBe(200);
  await second.evaluate(putFamilyToken, FAMILY);
  await page.evaluate(seed, [row]);
  await second.evaluate(seed, [row]);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await second.reload();
  await passHero(second);
  await second.getByTestId("nav-gear").click();
  await expect(page.getByTestId(`gear-item-${ITEM}`)).toBeVisible();
  await expect(second.getByTestId(`gear-item-${ITEM}`)).toBeVisible();

  await page.context().setOffline(true);
  await other.setOffline(true);
  await page.getByTestId(`gear-item-${ITEM}`).tap();
  await page.getByTestId("gear-sell").tap();
  await second.getByTestId(`gear-item-${ITEM}`).tap();
  await second.getByTestId("gear-sell").tap();
  await page.waitForTimeout(5_200);
  await second.waitForTimeout(5_200);
  await page.context().setOffline(false);
  await other.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await second.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectSync(page, "synchron", 20_000);
  await expectSync(second, "synchron", 20_000);
  const stored = await request.get("/v1/events?since=0&limit=1000", { headers: auth(FAMILY) });
  const body = (await stored.json()) as { events: { type: string }[] };
  expect(body.events.filter((event) => event.type === "ItemSold")).toHaveLength(2);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await second.reload();
  await passHero(second);
  await second.getByTestId("nav-gear").click();
  const price = saleGold(2, 1);
  await expect(page.getByTestId("gear-gold")).toHaveText(String(10 + price));
  await expect(second.getByTestId("gear-gold")).toHaveText(String(10 + price));
  await expect(page.getByTestId(`gear-item-${ITEM}`)).toHaveCount(0);
  await expect(second.getByTestId(`gear-item-${ITEM}`)).toHaveCount(0);
  await other.close();
});

async function ready(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/");
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, undefined, { timeout: 20_000 });
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await expect(page.getByTestId("gear-screen")).toBeVisible();
}

function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

function resetDb(): void {
  execFileSync(WRANGLER, ["d1", "migrations", "apply", "califit", "--local", "--persist-to", ".wrangler/e2e"], { cwd: RELAY, stdio: "pipe" });
  execFileSync(WRANGLER, ["d1", "execute", "califit", "--local", "--persist-to", ".wrangler/e2e", "--command", "DELETE FROM events; DELETE FROM devices; DELETE FROM profiles; DELETE FROM family; DELETE FROM meta;"], {
    cwd: RELAY,
    stdio: "pipe",
  });
}

function seed(rows: { id: string; body: string }[]): Promise<void> {
  return new Promise((resolve, reject) => {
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
        resolve();
      };
    };
  });
}

function readDeviceId(): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("califit", 4);
    request.onerror = () => reject(request.error ?? new Error("open"));
    request.onsuccess = () => {
      const db = request.result;
      const row = db.transaction("meta", "readonly").objectStore("meta").get("deviceId");
      row.onsuccess = () => {
        db.close();
        resolve(String(row.result));
      };
    };
  });
}

function putFamilyToken(token: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("califit", 4);
    request.onerror = () => reject(request.error ?? new Error("open"));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("tokens", "readwrite");
      tx.objectStore("tokens").put(token, "family_token");
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
    };
  });
}
