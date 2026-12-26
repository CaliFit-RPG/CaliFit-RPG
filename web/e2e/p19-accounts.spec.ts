import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import type { Browser, Page } from "@playwright/test";
import { expect, pixel8Context, test } from "./pixel8-fixture";
import { expectSync } from "./abgleich";
import {
  adminToken,
  authHeader,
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
const REQUEST_ID = "01ARZ3NDEKTSV4RRFFQ69G5FE1";

test.beforeEach(() => {
  resetFamilyDb();
  sql("DELETE FROM sessions; DELETE FROM identities; DELETE FROM join_requests;");
});

test.describe("p19 Accounts statt Geräte", () => {
  for (const size of PHONES) {
    test(`ein Account in sechs Kontexten, ohne Gerät-Zurücksetzen, Reset Alle (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(240_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      const peers: Page[] = [];
      const own: string[] = [];
      for (let index = 0; index < 6; index += 1) {
        const child = await openChild(browser, "Held3", size);
        peers.push(child.page);
        await adoptSession(child.page, "Held3", `p19-held3-session-${index}`);
        await logExercise(child.page, "tile-PUSHUP", String(index + 1));
        await expectSync(child.page, "synchron", 20_000);
        own.push((await readLocalEventIds(child.page)).at(-1) ?? "");
      }
      expect(own.every((id) => id.length > 0)).toBe(true);
      const server = await serverEventIds(request, familyToken);
      for (const id of own) {
        expect(server).toContain(id);
      }
      for (const peer of peers) {
        await pokeSync(peer);
        await expect.poll(async () => {
          const local = await readLocalEventIds(peer);
          return own.every((id) => local.includes(id));
        }, { timeout: 20_000 }).toBe(true);
        await peer.getByTestId("top-menu").click();
        await expect(peer.getByTestId("menu-leave")).toHaveCount(0);
        await peer.getByTestId("top-menu").click();
      }
      await held1.getByTestId("top-menu").click();
      await expect(held1.getByTestId("menu-leave")).toHaveCount(0);
      await held1.getByTestId("menu-reset").click();
      await held1.getByTestId("reset-all").click();
      await held1.getByTestId("reset-word").fill("ZURÜCKSETZEN");
      await held1.getByTestId("reset-confirm").click();
      await expect(held1.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
      for (const peer of peers) {
        await peer.reload();
        await expect(peer.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
        expect(await readLocalEventIds(peer)).toEqual([]);
        await dismissNotice(peer);
      }
      await dismissNotice(held1);
      expect(await readLocalEventIds(held1)).toEqual([]);
      for (const child of peers) {
        await child.context().close();
      }
    });

    test(`Anmeldungen beenden und Verknüpfung lösen lassen den Stand stehen (${size.width}x${size.height})`, async ({ page, browser, request }) => {
      test.setTimeout(180_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      const held4 = await openChild(browser, "Held4", size);
      await adoptSession(held4.page, "Held4", "p19-held4-session");
      await held4.page.context().setOffline(true);
      await logExercise(held4.page, "tile-SITUP", "2");
      const unsent = (await readLocalEventIds(held4.page)).at(-1) ?? "";
      expect(unsent.length).toBeGreaterThan(0);
      await held1.getByTestId("top-menu").click();
      await held1.getByTestId("menu-reset").click();
      await held1.getByTestId("revoke-Held4").click();
      await expect(held1.getByTestId("revoke-ask")).toContainText("Held4");
      await held1.getByTestId("revoke-confirm").click();
      await held4.page.context().setOffline(false);
      await held4.page.evaluate(() => window.dispatchEvent(new Event("online")));
      await pokeSync(held4.page);
      await expect(held4.page.getByTestId("signin-again-label")).toHaveText("Mit Google anmelden", { timeout: 20_000 });
      expect(await readLocalEventIds(held4.page)).toContain(unsent);
      await resign(held4.page, await deviceId(held4.page), "Held4", "p19-held4-again");
      await expect(held4.page.getByTestId("signin-again")).toHaveCount(0, { timeout: 20_000 });
      if ((await held4.page.getByTestId("hero-screen").count()) > 0) {
        await leaveHero(held4.page);
      }
      await expectSync(held4.page, "synchron", 20_000);
      expect(await serverEventIds(request, familyToken)).toContain(unsent);

      const held3 = await openChild(browser, "Held3", size);
      await adoptSession(held3.page, "Held3", "p19-held3-unlink");
      await held3.page.context().setOffline(true);
      await logExercise(held3.page, "tile-SQUAT", "3");
      const kept = (await readLocalEventIds(held3.page)).at(-1) ?? "";
      const unlinked = await request.post("/v1/admin/identity/unlink", {
        headers: authHeader(adminToken),
        data: { personId: "Held3" },
      });
      expect(unlinked.status()).toBe(200);
      await held3.page.context().setOffline(false);
      await held3.page.evaluate(() => window.dispatchEvent(new Event("online")));
      await pokeSync(held3.page);
      await expect(held3.page.getByTestId("signin-again-label")).toHaveText("Mit Google anmelden", { timeout: 20_000 });
      expect(await readLocalEventIds(held3.page)).toContain(kept);
      await held3.page.route("**/v1/identity/signin", (route) => route.fulfill({ status: 404, json: { code: "not_found" } }));
      await held3.page.route("**/v1/identity/request*", async (route) => {
        if (route.request().method() !== "POST") {
          await route.continue();
          return;
        }
        const body = route.request().postDataJSON() as { deviceId?: string; deviceKey?: string; personId?: string };
        const now = new Date().toISOString();
        const later = new Date(Date.now() + 86_400_000).toISOString();
        sql(
          `INSERT INTO join_requests (id, google_sub, family_id, person_id, device_id, device_key_hash, display_hint, status, created_at, expires_at) VALUES (${quote(REQUEST_ID)}, 'p19-unlink-held3', 'family', ${quote(body.personId ?? "Held3")}, ${quote(body.deviceId ?? "")}, ${quote(sha(body.deviceKey ?? ""))}, 'Held3', 'pending', ${quote(now)}, ${quote(later)});`,
        );
        await route.fulfill({
          status: 202,
          contentType: "application/json",
          body: JSON.stringify({ requestId: REQUEST_ID, status: "pending" }),
        });
      });
      await clickSignIn(held3.page);
      await expect(held3.page.getByTestId("request-screen")).toBeVisible();
      expect(await readLocalEventIds(held3.page)).toContain(kept);
      await held3.page.getByTestId("request-person-Held3").click();
      await held3.page.getByTestId("request-send").click();
      await expect(held3.page.getByTestId("wait-screen")).toBeVisible();
      await held1.getByTestId("nav-back").click();
      await held1.getByTestId("top-menu").click();
      await held1.getByTestId("menu-requests").click();
      await held1.getByTestId(`request-approve-${REQUEST_ID}`).click();
      await expect(held3.page.getByTestId("wait-screen")).toHaveCount(0, { timeout: 20_000 });
      if ((await held3.page.getByTestId("hero-screen").count()) > 0) {
        await leaveHero(held3.page);
      }
      await expectSync(held3.page, "synchron", 20_000);
      expect(await serverEventIds(request, familyToken)).toContain(kept);
      expect(await readLocalEventIds(held3.page)).toContain(kept);
      await held4.context.close();
      await held3.context.close();
    });

    test(`Menü, Reset und Anmeldung enthalten kein Gerät (${size.width}x${size.height})`, async ({ page, browser }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      await held1.getByTestId("top-menu").click();
      expect((await held1.locator("[data-testid^='menu-']").allInnerTexts()).join("\n")).not.toContain("Gerät");
      await held1.getByTestId("menu-reset").click();
      await expect(held1.getByTestId("screen-reset")).toContainText("Accounts und Anmeldungen bleiben.");
      await expect(held1.getByTestId("screen-reset")).not.toContainText("Gerät");
      const child = await openChild(browser, "Held2", size);
      await adoptSession(child.page, "Held2", "p19-held2-hint");
      sql("UPDATE sessions SET revoked = 1 WHERE person_id = 'Held2';");
      await pokeSync(child.page);
      await expect(child.page.getByTestId("signin-again-label")).toBeVisible({ timeout: 20_000 });
      await expect(child.page.getByTestId("signin-again")).not.toContainText("Gerät");
      await child.context.close();
    });

    test(`Held1 mit Familien-Code richtet ein, gleicht ab und setzt zurück (${size.width}x${size.height})`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(size);
      const held1 = await openHeld1(page);
      await logExercise(held1, "tile-PUSHUP", "4");
      await expectSync(held1, "synchron", 20_000);
      const before = await readLocalEventIds(held1);
      expect(before.length).toBeGreaterThan(0);
      await held1.getByTestId("top-menu").click();
      await expect(held1.getByTestId("menu-leave")).toHaveCount(0);
      await held1.getByTestId("menu-reset").click();
      await held1.getByTestId("reset-all").click();
      await held1.getByTestId("reset-word").fill("ZURÜCKSETZEN");
      await held1.getByTestId("reset-confirm").click();
      await expect(held1.getByTestId("reset-notice")).toContainText("Held1 hat die Daten zurückgesetzt", { timeout: 20_000 });
      await dismissNotice(held1);
      expect(await readLocalEventIds(held1)).toEqual([]);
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
  person: "Held3" | "Held4" | "Held2",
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

async function resign(page: Page, id: string, person: string, token: string): Promise<void> {
  const epoch = metaValue("epoch") || "0";
  await page.route("**/v1/identity/signin", async (route) => {
    installSession(id, person, token);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "CaliFit-Epoch": epoch },
      body: JSON.stringify({ deviceId: id, personId: person, sessionToken: token }),
    });
  });
  await clickSignIn(page);
}

async function clickSignIn(page: Page): Promise<void> {
  await page.evaluate(() => {
    const button = document.querySelector("[data-testid='signin-again'] [data-testid='google-signin']");
    if (button instanceof HTMLButtonElement) {
      button.click();
    }
  });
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

async function dismissNotice(page: Page): Promise<void> {
  const ok = page.getByTestId("reset-notice-ok");
  if (await ok.isVisible()) {
    await ok.click();
  }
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
    `INSERT INTO identities (google_sub, family_id, person_id, created_at) VALUES (${quote(`p19-sub-${person}`)}, 'family', ${quote(person)}, ${quote(now)}) ON CONFLICT(google_sub) DO UPDATE SET person_id = excluded.person_id;`,
  );
}

function metaValue(key: string): string {
  const raw = execFileSync(
    WRANGLER,
    ["d1", "execute", "califit", "--local", "--persist-to", ".wrangler/e2e", "--json", "--command", `SELECT value FROM meta WHERE key = ${quote(key)};`],
    { cwd: RELAY, encoding: "utf8" },
  );
  const parsed = JSON.parse(raw) as Array<{ results?: Array<{ value?: string }> }>;
  return String(parsed[0]?.results?.[0]?.value ?? "");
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
      __gis: { callback?: (response: { credential: string }) => void } | null;
    };
    host.__gis = null;
    const id = {
      initialize(config: { callback: (response: { credential: string }) => void }) {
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
