import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import type { Browser, Page } from "@playwright/test";
import { expect, pixel8Context, test } from "./pixel8-fixture";
import { expectSync } from "./abgleich";
import {
  deviceId,
  familyToken,
  joinUrl,
  logExercise,
  readLocalEventIds,
  resetFamilyDb,
  serverEventIds,
  setupUrl,
  expectHeld1Home,
} from "./family-helpers";
import { passHero } from "./pass-hero";

/**
 * Hochformat. Die Karte nennt zusätzlich 412×892.
 * Die Läufe hier sind 412×915 und 360×640.
 */
const PHONES = [
  { width: 412, height: 915 },
  { width: 360, height: 640 },
] as const;

const RELAY = resolve(import.meta.dirname, "../../relay-worker");
const WRANGLER = resolve(import.meta.dirname, "../node_modules/.bin/wrangler");
const HELD3_SESSION = "p18-session-held3-fixture-token";
const HELD4_SESSION = "p18-session-held4-fixture-token";
const RESIGN_SESSION = "p18-resign-fixture-token";

test.beforeEach(() => {
  resetFamilyDb();
  sql("DELETE FROM sessions; DELETE FROM identities;");
});

test.describe("p18 Reset auf mehreren Geräten", () => {
  for (const size of PHONES) {
    test(`Alle leert Held1, Held3 und Held4 (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      await logExercise(held1, "tile-PUSHUP", "3");
      await expectSync(held1, "synchron", 20_000);
      const held3 = await openChild(browser, "Held3", size);
      const held4 = await openChild(browser, "Held4", size);
      await logExercise(held3.page, "tile-SQUAT", "4");
      await expectSync(held3.page, "synchron", 20_000);
      await logExercise(held4.page, "tile-SITUP", "5");
      await expectSync(held4.page, "synchron", 20_000);
      const held3Before = await readLocalEventIds(held3.page);
      const held4Before = await readLocalEventIds(held4.page);
      await adoptSession(held3.page, "Held3", HELD3_SESSION);
      await adoptSession(held4.page, "Held4", HELD4_SESSION);

      await resetAll(held1);
      await expect(held1.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });

      for (const child of [held3.page, held4.page]) {
        await child.reload();
        await expect(child.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
        expect(await readLocalEventIds(child)).toEqual([]);
        await expect(child.locator("body")).not.toContainText("Neuen Familien-Code scannen");
      }
      for (const child of [held3.page, held4.page]) {
        await leaveHero(child);
        await expectSync(child, "synchron", 20_000);
      }
      await logExercise(held3.page, "tile-SQUAT", "6");
      await expectSync(held3.page, "synchron", 20_000);
      await logExercise(held4.page, "tile-SITUP", "7");
      await expectSync(held4.page, "synchron", 20_000);
      const server = await serverEventIds(request, familyToken);
      for (const id of await readLocalEventIds(held3.page)) {
        expect(server).toContain(id);
      }
      for (const id of await readLocalEventIds(held4.page)) {
        expect(server).toContain(id);
      }
      for (const id of [...held3Before, ...held4Before]) {
        expect(server).not.toContain(id);
      }
      await held3.context.close();
      await held4.context.close();
    });

    test(`Reset je Person leert nur Held3 (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      await logExercise(held1, "tile-PUSHUP", "2");
      await expectSync(held1, "synchron", 20_000);
      const held1Before = await readLocalEventIds(held1);
      const held3 = await openChild(browser, "Held3", size);
      const held4 = await openChild(browser, "Held4", size);
      await logExercise(held3.page, "tile-SQUAT", "4");
      await expectSync(held3.page, "synchron", 20_000);
      const held3Own = (await readLocalEventIds(held3.page)).filter((id) => !held1Before.includes(id));
      expect(held3Own.length).toBeGreaterThan(0);
      await logExercise(held4.page, "tile-SITUP", "5");
      await expectSync(held4.page, "synchron", 20_000);
      const held4Own = (await readLocalEventIds(held4.page)).filter((id) => !held1Before.includes(id) && !held3Own.includes(id));
      expect(held4Own.length).toBeGreaterThan(0);
      await adoptSession(held3.page, "Held3", HELD3_SESSION);
      await adoptSession(held4.page, "Held4", HELD4_SESSION);

      await held1.getByTestId("top-menu").click();
      await held1.getByTestId("menu-reset").click();
      await held1.getByTestId("reset-Held3").click();
      await held1.getByTestId("reset-word").fill("ZURÜCKSETZEN");
      await held1.getByTestId("reset-confirm").click();
      await expect(held1.getByTestId("reset-notice")).toContainText("Held3", { timeout: 20_000 });
      const held1After = await readLocalEventIds(held1);
      for (const id of held1Before) {
        expect(held1After).toContain(id);
      }
      for (const id of held3Own) {
        expect(held1After).not.toContain(id);
      }

      await held3.page.reload();
      await expect(held3.page.getByTestId("reset-notice")).toContainText("Held3", { timeout: 20_000 });
      const held3After = await readLocalEventIds(held3.page);
      for (const id of held3Own) {
        expect(held3After).not.toContain(id);
      }
      for (const id of held1Before) {
        expect(held3After).toContain(id);
      }
      await expect(held3.page.locator("body")).not.toContainText("Neuen Familien-Code scannen");

      await held4.page.reload();
      await expect(held4.page.getByTestId("reset-notice")).toContainText("Held3", { timeout: 20_000 });
      const held4After = await readLocalEventIds(held4.page);
      for (const id of held4Own) {
        expect(held4After).toContain(id);
      }
      for (const id of held3Own) {
        expect(held4After).not.toContain(id);
      }
      if (await held4.page.getByTestId("reset-notice-ok").isVisible()) {
        await held4.page.getByTestId("reset-notice-ok").click();
      }
      if ((await held4.page.getByTestId("hero-screen").count()) > 0) {
        await leaveHero(held4.page);
      }
      await expectSync(held4.page, "synchron", 20_000);
      const server = await serverEventIds(request, familyToken);
      for (const id of [...held1Before, ...held4Own]) {
        expect(server).toContain(id);
      }
      for (const id of held3Own) {
        expect(server).not.toContain(id);
      }
      await held3.context.close();
      await held4.context.close();
    });

    test(`Offline verwirft den ungesendeten Eintrag (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      await expectSync(held1, "synchron", 20_000);
      const held4 = await openChild(browser, "Held4", size);
      await logExercise(held4.page, "tile-SITUP", "3");
      await expectSync(held4.page, "synchron", 20_000);
      await adoptSession(held4.page, "Held4", HELD4_SESSION);
      const synced = await readLocalEventIds(held4.page);
      await held4.context.setOffline(true);
      await logExercise(held4.page, "tile-PLANK", "1:00");
      await expectSync(held4.page, "offline, 1 ungesendet");
      const unsent = (await readLocalEventIds(held4.page)).filter((id) => !synced.includes(id));
      expect(unsent.length).toBeGreaterThan(0);

      await resetAll(held1);
      await held4.context.setOffline(false);
      await held4.page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect(held4.page.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
      expect(await readLocalEventIds(held4.page)).toEqual([]);
      await expect(held4.page.locator("body")).not.toContainText("Neuen Familien-Code scannen");
      const server = await serverEventIds(request, familyToken);
      for (const id of unsent) {
        expect(server).not.toContain(id);
      }
      if (await held4.page.getByTestId("top-menu").isVisible()) {
        await expectSync(held4.page, "synchron", 20_000);
      } else {
        await leaveHero(held4.page);
        await expectSync(held4.page, "synchron", 20_000);
      }
      await held4.context.close();
    });

    test(`Abgelaufene Sitzung behält Einträge und schickt den ungesendeten nach (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      await openHeld1(page);
      const held3 = await openChild(browser, "Held3", size);
      await logExercise(held3.page, "tile-SQUAT", "2");
      await expectSync(held3.page, "synchron", 20_000);
      const id = await adoptSession(held3.page, "Held3", HELD3_SESSION);
      const kept = await readLocalEventIds(held3.page);
      expect(kept.length).toBeGreaterThan(0);
      const before = deviceCount("Held3");
      await held3.context.setOffline(true);
      await logExercise(held3.page, "tile-SQUAT", "3");
      const unsent = (await readLocalEventIds(held3.page)).filter((entry) => !kept.includes(entry));
      expect(unsent.length).toBeGreaterThan(0);
      sql(`UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE device_id = ${quote(id)};`);
      await held3.context.setOffline(false);
      await held3.page.evaluate(() => window.dispatchEvent(new Event("online")));
      await pokeSync(held3.page);
      await expect(held3.page.getByTestId("signin-again")).toBeVisible({ timeout: 20_000 });
      await expect(held3.page.getByTestId("signin-status")).toHaveText("Bitte neu anmelden");
      await expect(held3.page.getByTestId("signin-again-label")).toHaveText("Mit Google anmelden");
      await expect(held3.page.getByTestId("discard-yes")).toHaveCount(0);
      await expect(held3.page.locator("body")).not.toContainText("Lokale Einträge verwerfen?");
      await expect(held3.page.locator("body")).not.toContainText("Familien-Code scannen");
      const during = await readLocalEventIds(held3.page);
      for (const entry of [...kept, ...unsent]) {
        expect(during).toContain(entry);
      }
      await resign(held3.page, id, "Held3");
      await expect(held3.page.getByTestId("signin-again")).toHaveCount(0, { timeout: 20_000 });
      if ((await held3.page.getByTestId("hero-screen").count()) > 0) {
        await leaveHero(held3.page);
      }
      await expectSync(held3.page, "synchron", 20_000);
      const after = await readLocalEventIds(held3.page);
      for (const entry of [...kept, ...unsent]) {
        expect(after).toContain(entry);
      }
      const server = await serverEventIds(request, familyToken);
      for (const entry of [...kept, ...unsent]) {
        expect(server).toContain(entry);
      }
      expect(await deviceId(held3.page)).toBe(id);
      expect(deviceCount("Held3")).toBe(before);
      await held3.context.close();
    });

    test(`426 behält Einträge, danach kommen sie an (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      await openHeld1(page);
      const held3 = await openChild(browser, "Held3", size);
      await logExercise(held3.page, "tile-SQUAT", "2");
      await expectSync(held3.page, "synchron", 20_000);
      const kept = await readLocalEventIds(held3.page);
      const epoch = metaValue("epoch") || "0";
      await held3.page.route("**/v1/events", async (route) => {
        if (route.request().method() !== "POST") {
          await route.continue();
          return;
        }
        await route.fulfill({
          status: 426,
          contentType: "application/json",
          headers: { "CaliFit-Epoch": epoch },
          body: JSON.stringify({ code: "update_required" }),
        });
      });
      await logExercise(held3.page, "tile-SQUAT", "4");
      await expectSync(held3.page, "App aktualisieren", 20_000);
      const held = await readLocalEventIds(held3.page);
      for (const entry of kept) {
        expect(held).toContain(entry);
      }
      const pending = held.filter((entry) => !kept.includes(entry));
      expect(pending.length).toBeGreaterThan(0);
      await expect(held3.page.getByTestId("reset-notice")).toHaveCount(0);
      await held3.page.unroute("**/v1/events");
      await pokeSync(held3.page);
      await expectSync(held3.page, "synchron", 20_000);
      const server = await serverEventIds(request, familyToken);
      for (const entry of pending) {
        expect(server).toContain(entry);
      }
      await held3.context.close();
    });

    test(`Frisches Gerät nach einem Reset schickt den Offline-Eintrag ohne Hinweis (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      await resetAll(held1);
      await expect(held1.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
      const held3 = await openChild(browser, "Held3", size);
      await expectSync(held3.page, "synchron", 20_000);
      await expect(held3.page.getByTestId("reset-notice")).toHaveCount(0);
      await clearEpoch(held3.page);
      await held3.context.setOffline(true);
      await logExercise(held3.page, "tile-SQUAT", "5");
      await expectSync(held3.page, "offline, 1 ungesendet");
      const pending = await readLocalEventIds(held3.page);
      expect(pending.length).toBeGreaterThan(0);
      await held3.context.setOffline(false);
      await held3.page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expectSync(held3.page, "synchron", 20_000);
      await expect(held3.page.getByTestId("reset-notice")).toHaveCount(0);
      const server = await serverEventIds(request, familyToken);
      for (const entry of pending) {
        expect(server).toContain(entry);
      }
      await held3.context.close();
    });

    test(`Reset Alle gewinnt gegen eine abgelaufene Sitzung (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      const held3 = await openChild(browser, "Held3", size);
      await logExercise(held3.page, "tile-SQUAT", "2");
      await expectSync(held3.page, "synchron", 20_000);
      const id = await adoptSession(held3.page, "Held3", HELD3_SESSION);
      const old = await readLocalEventIds(held3.page);
      expect(old.length).toBeGreaterThan(0);
      await held3.context.setOffline(true);
      sql(`UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE device_id = ${quote(id)};`);
      await resetAll(held1);
      await expect(held1.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
      await held3.context.setOffline(false);
      await held3.page.evaluate(() => window.dispatchEvent(new Event("online")));
      await pokeSync(held3.page);
      await expect(held3.page.getByTestId("signin-again")).toBeVisible({ timeout: 20_000 });
      await expect(held3.page.getByTestId("reset-notice")).toHaveCount(0);
      await expect(held3.page.getByTestId("discard-yes")).toHaveCount(0);
      const during = await readLocalEventIds(held3.page);
      for (const entry of old) {
        expect(during).toContain(entry);
      }
      await resign(held3.page, id, "Held3");
      await expect(held3.page.getByTestId("signin-again")).toHaveCount(0, { timeout: 20_000 });
      await expect(held3.page.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
      if (await held3.page.getByTestId("reset-notice-ok").isVisible()) {
        await held3.page.getByTestId("reset-notice-ok").click();
      }
      if ((await held3.page.getByTestId("hero-screen").count()) > 0) {
        await leaveHero(held3.page);
      }
      await expectSync(held3.page, "synchron", 20_000);
      const after = await readLocalEventIds(held3.page);
      for (const entry of old) {
        expect(after).not.toContain(entry);
      }
      const server = await serverEventIds(request, familyToken);
      for (const entry of old) {
        expect(server).not.toContain(entry);
      }
      expect(await deviceId(held3.page)).toBe(id);
      await held3.context.close();
    });

    test(`Reset nur für Held1 lässt Held4s abgelaufene Sitzung unverändert (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      await logExercise(held1, "tile-PUSHUP", "2");
      await expectSync(held1, "synchron", 20_000);
      const held1Ids = await readLocalEventIds(held1);
      const held4 = await openChild(browser, "Held4", size);
      await logExercise(held4.page, "tile-SITUP", "4");
      await expectSync(held4.page, "synchron", 20_000);
      const settled = await readLocalEventIds(held4.page);
      const own = settled.filter((entry) => !held1Ids.includes(entry));
      expect(own.length).toBeGreaterThan(0);
      const id = await adoptSession(held4.page, "Held4", HELD4_SESSION);
      await held4.context.setOffline(true);
      await logExercise(held4.page, "tile-PLANK", "1:00");
      const unsent = (await readLocalEventIds(held4.page)).filter((entry) => !settled.includes(entry));
      expect(unsent.length).toBeGreaterThan(0);
      sql(`UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE device_id = ${quote(id)};`);
      await resetPerson(held1, "Held1");
      await held4.context.setOffline(false);
      await held4.page.evaluate(() => window.dispatchEvent(new Event("online")));
      await pokeSync(held4.page);
      await expect(held4.page.getByTestId("signin-again")).toBeVisible({ timeout: 20_000 });
      await expect(held4.page.getByTestId("reset-notice")).toHaveCount(0);
      const during = await readLocalEventIds(held4.page);
      for (const entry of [...settled, ...unsent]) {
        expect(during).toContain(entry);
      }
      await resign(held4.page, id, "Held4");
      await expect(held4.page.getByTestId("signin-again")).toHaveCount(0, { timeout: 20_000 });
      await expect(held4.page.getByTestId("reset-notice")).toContainText("Held1", { timeout: 20_000 });
      if (await held4.page.getByTestId("reset-notice-ok").isVisible()) {
        await held4.page.getByTestId("reset-notice-ok").click();
      }
      if ((await held4.page.getByTestId("hero-screen").count()) > 0) {
        await leaveHero(held4.page);
      }
      await expectSync(held4.page, "synchron", 20_000);
      const after = await readLocalEventIds(held4.page);
      for (const entry of [...own, ...unsent]) {
        expect(after).toContain(entry);
      }
      for (const entry of held1Ids) {
        expect(after).not.toContain(entry);
      }
      const server = await serverEventIds(request, familyToken);
      for (const entry of [...own, ...unsent]) {
        expect(server).toContain(entry);
      }
      for (const entry of held1Ids) {
        expect(server).not.toContain(entry);
      }
      await held4.context.close();
    });

    test(`Reset nur für Held4 verwirft nach der Anmeldung nur seinen Stand (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      await logExercise(held1, "tile-PUSHUP", "2");
      await expectSync(held1, "synchron", 20_000);
      const held1Ids = await readLocalEventIds(held1);
      const held4 = await openChild(browser, "Held4", size);
      await logExercise(held4.page, "tile-SITUP", "4");
      await expectSync(held4.page, "synchron", 20_000);
      const own = (await readLocalEventIds(held4.page)).filter((entry) => !held1Ids.includes(entry));
      expect(own.length).toBeGreaterThan(0);
      const id = await adoptSession(held4.page, "Held4", HELD4_SESSION);
      await held4.context.setOffline(true);
      await logExercise(held4.page, "tile-PLANK", "1:00");
      const unsent = (await readLocalEventIds(held4.page)).filter((entry) => !held1Ids.includes(entry) && !own.includes(entry));
      expect(unsent.length).toBeGreaterThan(0);
      sql(`UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE device_id = ${quote(id)};`);
      await resetPerson(held1, "Held4");
      await held4.context.setOffline(false);
      await held4.page.evaluate(() => window.dispatchEvent(new Event("online")));
      await pokeSync(held4.page);
      await expect(held4.page.getByTestId("signin-again")).toBeVisible({ timeout: 20_000 });
      await expect(held4.page.getByTestId("reset-notice")).toHaveCount(0);
      const during = await readLocalEventIds(held4.page);
      for (const entry of [...held1Ids, ...own, ...unsent]) {
        expect(during).toContain(entry);
      }
      await resign(held4.page, id, "Held4");
      await expect(held4.page.getByTestId("signin-again")).toHaveCount(0, { timeout: 20_000 });
      await expect(held4.page.getByTestId("reset-notice")).toContainText("Held4", { timeout: 20_000 });
      if (await held4.page.getByTestId("reset-notice-ok").isVisible()) {
        await held4.page.getByTestId("reset-notice-ok").click();
      }
      if ((await held4.page.getByTestId("hero-screen").count()) > 0) {
        await leaveHero(held4.page);
      }
      await expectSync(held4.page, "synchron", 20_000);
      const after = await readLocalEventIds(held4.page);
      for (const entry of held1Ids) {
        expect(after).toContain(entry);
      }
      for (const entry of [...own, ...unsent]) {
        expect(after).not.toContain(entry);
      }
      const server = await serverEventIds(request, familyToken);
      for (const entry of held1Ids) {
        expect(server).toContain(entry);
      }
      for (const entry of [...own, ...unsent]) {
        expect(server).not.toContain(entry);
      }
      await held4.context.close();
    });
  }
});

async function openHeld1(page: Page): Promise<Page> {
  await stubGis(page);
  await blockGoogle(page);
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  return page;
}

async function openChild(
  browser: Browser,
  person: "Held3" | "Held4",
  size: { width: number; height: number },
): Promise<{ page: Page; context: Awaited<ReturnType<Browser["newContext"]>> }> {
  const context = await browser.newContext({ ...pixel8Context, viewport: size });
  const page = await context.newPage();
  await page.setViewportSize(size);
  await stubGis(page);
  await blockGoogle(page);
  await page.goto(joinUrl());
  await page.getByTestId(`person-${person}`).click();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", person);
  return { page, context };
}

async function adoptSession(page: Page, person: string, token: string): Promise<string> {
  const id = await deviceId(page);
  installSession(id, person, token);
  await page.evaluate(
    async ({ token: value, person: who }) => {
      const db = await new Promise<IDBDatabase>((resolveDb, reject) => {
        const request = indexedDB.open("califit", 4);
        request.onsuccess = () => resolveDb(request.result);
        request.onerror = () => reject(request.error ?? new Error("idb"));
      });
      await new Promise<void>((resolveDb, reject) => {
        const tx = db.transaction(["tokens", "meta"], "readwrite");
        tx.objectStore("tokens").put(value, "family_token");
        tx.objectStore("meta").put("1", `google_linked:${who}`);
        tx.oncomplete = () => resolveDb();
        tx.onerror = () => reject(tx.error ?? new Error("write"));
      });
      db.close();
    },
    { token, person },
  );
  await pokeSync(page);
  await expectSync(page, "synchron", 20_000);
  return id;
}

async function leaveHero(page: Page): Promise<void> {
  const hero = page.getByTestId("hero-screen");
  if ((await hero.count()) === 0) {
    return;
  }
  await page.evaluate(() => {
    const button = document.querySelector("[data-testid='hero-done']");
    if (button instanceof HTMLButtonElement) {
      button.scrollIntoView({ block: "center" });
      button.click();
    }
  });
  await expect(hero).toHaveCount(0, { timeout: 20_000 });
}

async function resign(page: Page, id: string, person: "Held3" | "Held4"): Promise<void> {
  const epoch = metaValue("epoch") || "0";
  await page.route("**/v1/identity/signin", async (route) => {
    const body = route.request().postDataJSON() as { deviceId?: string };
    expect(body.deviceId).toBe(id);
    installSession(id, person, RESIGN_SESSION);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "CaliFit-Epoch": epoch },
      body: JSON.stringify({ deviceId: id, personId: person, sessionToken: RESIGN_SESSION }),
    });
  });
  await page.evaluate(() => {
    const button = document.querySelector("[data-testid='signin-again'] [data-testid='google-signin']");
    if (button instanceof HTMLButtonElement) {
      button.click();
    }
  });
}

async function clearEpoch(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolveDb, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolveDb(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    await new Promise<void>((resolveDb, reject) => {
      const tx = db.transaction("meta", "readwrite");
      tx.objectStore("meta").delete("epoch");
      tx.oncomplete = () => resolveDb();
      tx.onerror = () => reject(tx.error ?? new Error("epoch"));
    });
    db.close();
  });
}

async function pokeSync(page: Page): Promise<void> {
  const now = page.getByTestId("sync-now");
  if (!(await now.isVisible())) {
    await page.getByTestId("top-menu").click();
    await page.getByTestId("menu-sync").click();
  }
  await now.click();
}

async function resetPerson(page: Page, person: "Held1" | "Held4"): Promise<void> {
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-reset").click();
  await page.getByTestId(`reset-${person}`).click();
  await page.getByTestId("reset-word").fill("ZURÜCKSETZEN");
  await page.getByTestId("reset-confirm").click();
}

async function resetAll(page: Page): Promise<void> {
  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-reset").click();
  await page.getByTestId("reset-all").click();
  await page.getByTestId("reset-word").fill("ZURÜCKSETZEN");
  await page.getByTestId("reset-confirm").click();
}

function installSession(device: string, person: string, token: string): void {
  const now = new Date().toISOString();
  sql(
    `INSERT INTO sessions (token_hash, device_id, person_id, family_id, created_at, revoked, expires_at) VALUES (${quote(sha(token))}, ${quote(device)}, ${quote(person)}, 'family', ${quote(now)}, 0, '2099-01-01T00:00:00.000Z');`,
  );
  sql(
    `INSERT INTO identities (google_sub, family_id, person_id, created_at) VALUES (${quote(`p18-sub-${person}`)}, 'family', ${quote(person)}, ${quote(now)}) ON CONFLICT(google_sub) DO UPDATE SET person_id = excluded.person_id;`,
  );
}

function metaValue(key: string): string {
  const raw = execFileSync(
    WRANGLER,
    [
      "d1",
      "execute",
      "califit",
      "--local",
      "--persist-to",
      ".wrangler/e2e",
      "--json",
      "--command",
      `SELECT value FROM meta WHERE key = ${quote(key)};`,
    ],
    { cwd: RELAY, encoding: "utf8" },
  );
  const parsed = JSON.parse(raw) as Array<{ results?: Array<{ value?: string }> }>;
  return String(parsed[0]?.results?.[0]?.value ?? "");
}

function deviceCount(person: string): number {
  const raw = execFileSync(
    WRANGLER,
    [
      "d1",
      "execute",
      "califit",
      "--local",
      "--persist-to",
      ".wrangler/e2e",
      "--json",
      "--command",
      `SELECT COUNT(*) AS n FROM devices WHERE person_id = ${quote(person)} AND revoked = 0;`,
    ],
    { cwd: RELAY, encoding: "utf8" },
  );
  const parsed = JSON.parse(raw) as Array<{ results?: Array<{ n?: number }> }>;
  return Number(parsed[0]?.results?.[0]?.n ?? 0);
}

function sql(command: string): void {
  execFileSync(
    WRANGLER,
    ["d1", "execute", "califit", "--local", "--persist-to", ".wrangler/e2e", "--json", "--command", command],
    { cwd: RELAY, stdio: "pipe" },
  );
}

function quote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function sha(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function blockGoogle(page: Page): Promise<void> {
  await page.route(/accounts\.google\.com/, (route) => route.abort());
}

async function stubGis(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const host = window as unknown as {
      __gis: { auto_select?: boolean; callback?: (response: { credential: string }) => void } | null;
    };
    host.__gis = null;
    const id = {
      initialize(config: { auto_select?: boolean; callback: (response: { credential: string }) => void }) {
        host.__gis = config;
      },
      renderButton(el: HTMLElement) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Mit Google anmelden";
        button.setAttribute("data-testid", "google-signin");
        button.addEventListener("click", () => {
          host.__gis?.callback?.({ credential: "gis-test-credential" });
        });
        el.replaceChildren(button);
      },
      prompt() {
        return undefined;
      },
    };
    (window as unknown as { google: { accounts: { id: typeof id } } }).google = { accounts: { id } };
  });
}
