import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import type { Browser, Page } from "@playwright/test";
import { expect, pixel8Context, test } from "./pixel8-fixture";
import { expectSync } from "./abgleich";
import {
  deviceId,
  joinUrl,
  logExercise,
  readFamilyToken,
  readLocalEventIds,
  resetFamilyDb,
  setupUrl,
  expectHeld1Home,
} from "./family-helpers";
import { passHero } from "./pass-hero";

/**
 * Hochformat. Die Karte nennt zusätzlich 412×892.
 * Die Läufe hier sind 412×915 und 360×640.
 * Nach „Anmeldungen beenden“ muss das erste Neuladen den Knopf zeigen.
 */
const PHONES = [
  { width: 412, height: 915 },
  { width: 360, height: 640 },
] as const;

const RELAY = resolve(import.meta.dirname, "../../relay-worker");
const WRANGLER = resolve(import.meta.dirname, "../node_modules/.bin/wrangler");

test.beforeEach(() => {
  resetFamilyDb();
  sql("DELETE FROM sessions; DELETE FROM identities; DELETE FROM join_requests;");
});

test.describe("p19.1 Anmeldeknopf nach dem ersten Neuladen", () => {
  for (const size of PHONES) {
    test(`erstes Neuladen nach Anmeldungen beenden zeigt Mit Google anmelden (${size.width}x${size.height})`, async ({ page, browser }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      const child = await openChild(browser, "Held4", size);
      await child.page.reload();
      await passHero(child.page);
      await adoptSession(child.page, "Held4", "p191-held4-session");
      await child.context.setOffline(true);
      await logExercise(child.page, "tile-SITUP", "2");
      const unsent = (await readLocalEventIds(child.page)).at(-1) ?? "";
      expect(unsent.length).toBeGreaterThan(0);

      let passEvents = false;
      await child.page.route("**/v1/events**", async (route) => {
        if (!passEvents) {
          await route.abort();
          return;
        }
        await route.continue();
      });
      await held1.getByTestId("top-menu").click();
      await held1.getByTestId("menu-reset").click();
      await held1.getByTestId("revoke-Held4").click();
      await expect(held1.getByTestId("revoke-ask")).toContainText("Held4");
      await held1.getByTestId("revoke-confirm").click();
      await expect(held1.getByTestId("revoke-ask")).toHaveCount(0);

      await child.context.setOffline(false);
      expect((await readFamilyToken(child.page)).length).toBeGreaterThan(0);
      passEvents = true;
      await child.page.reload();
      await expect(child.page.getByTestId("signin-again-label")).toHaveText("Mit Google anmelden", { timeout: 20_000 });
      await expect(child.page.getByTestId("signin-again").getByTestId("google-signin")).toBeVisible({ timeout: 1_000 });
      await expect(child.page.getByTestId("discard-yes")).toHaveCount(0);
      await expect(child.page.locator("body")).not.toContainText("Lokale Einträge verwerfen?");
      await expect(child.page.getByTestId("signin-again")).not.toContainText("Gerät");
      expect(await readLocalEventIds(child.page)).toContain(unsent);

      expect(await readFamilyToken(child.page)).toBe("");
      passEvents = false;
      await child.page.reload();
      await expect(child.page.getByTestId("signin-again-label")).toHaveText("Mit Google anmelden", { timeout: 20_000 });
      await expect(child.page.getByTestId("signin-again").getByTestId("google-signin")).toBeVisible({ timeout: 1_000 });
      expect(await readLocalEventIds(child.page)).toContain(unsent);
      await child.context.close();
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
  person: "Held4",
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

async function adoptSession(page: Page, person: string, token: string): Promise<void> {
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
}

async function pokeSync(page: Page): Promise<void> {
  const now = page.getByTestId("sync-now");
  if (!(await now.isVisible())) {
    await page.getByTestId("top-menu").click();
    await page.getByTestId("menu-sync").click();
  }
  await now.click();
}

function installSession(device: string, person: string, token: string): void {
  const now = new Date().toISOString();
  sql(
    `INSERT INTO sessions (token_hash, device_id, person_id, family_id, created_at, revoked, expires_at) VALUES (${quote(sha(token))}, ${quote(device)}, ${quote(person)}, 'family', ${quote(now)}, 0, '2099-01-01T00:00:00.000Z');`,
  );
  sql(
    `INSERT INTO identities (google_sub, family_id, person_id, created_at) VALUES (${quote(`p191-sub-${person}`)}, 'family', ${quote(person)}, ${quote(now)}) ON CONFLICT(google_sub) DO UPDATE SET person_id = excluded.person_id;`,
  );
}

function sql(command: string): void {
  execFileSync(WRANGLER, ["d1", "execute", "califit", "--local", "--persist-to", ".wrangler/e2e", "--json", "--command", command], {
    cwd: RELAY,
    stdio: "pipe",
  });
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
      __gis: { callback?: (response: { credential: string }) => void } | null;
    };
    host.__gis = null;
    let skippedAuto = false;
    const id = {
      initialize(config: { auto_select?: boolean; callback: (response: { credential: string }) => void }) {
        host.__gis = config;
      },
      renderButton(el: HTMLElement) {
        const gis = host.__gis as { auto_select?: boolean } | null;
        if (!skippedAuto && gis?.auto_select === true) {
          skippedAuto = true;
          el.replaceChildren();
          return;
        }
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
