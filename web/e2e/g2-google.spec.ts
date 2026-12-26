import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import { canonicalEventJson } from "../src/engine";
import { GIS_SRC } from "../src/google-login";
import { exerciseEvent } from "../src/ui/journal";
import type { Page } from "@playwright/test";
import { expect, test, pixel8Context } from "./pixel8-fixture";
import { expectSync } from "./abgleich";
import { deviceId, familyToken, logExercise, readFamilyToken, readLocalEventIds, resetFamilyDb, serverEventIds, setupUrl } from "./family-helpers";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test.beforeEach(() => {
  resetFamilyDb();
});

async function blockGoogle(page: Page): Promise<string[]> {
  const hits: string[] = [];
  await page.route(/accounts\.google\.com/, (route) => {
    hits.push(route.request().url());
    return route.abort();
  });
  return hits;
}

async function stubGis(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const host = window as unknown as {
      __gisPrompt: number;
      __gis: { auto_select?: boolean } | null;
      __gisButton: { locale?: string } | null;
    };
    host.__gisPrompt = 0;
    host.__gis = null;
    host.__gisButton = null;
    const id = {
      initialize(config: { auto_select?: boolean; callback: (response: { credential: string }) => void }) {
        host.__gis = config;
      },
      renderButton(el: HTMLElement, options: { locale?: string }) {
        host.__gisButton = options;
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Über Google anmelden";
        button.setAttribute("data-testid", "google-signin");
        button.addEventListener("click", () => {
          const current = host.__gis;
          if (current && "callback" in current) {
            (current as { callback: (response: { credential: string }) => void }).callback({ credential: "gis-test-credential" });
          }
        });
        el.appendChild(button);
      },
      prompt() {
        host.__gisPrompt += 1;
      },
    };
    (window as unknown as { google: { accounts: { id: typeof id } } }).google = { accounts: { id } };
  });
}

async function health(page: Page, familyJoin: boolean): Promise<void> {
  await page.route("**/v1/health", async (route) => {
    const fallback = { schemaVersion: 1, minAppVersion: "0.6.0", familyJoin, googleClientId: "test.apps.googleusercontent.com" };
    try {
      const response = await route.fetch();
      const json = (await response.json()) as { familyJoin?: boolean; googleClientId?: string };
      json.familyJoin = familyJoin;
      json.googleClientId = "test.apps.googleusercontent.com";
      await route.fulfill({ json });
    } catch {
      await route.fulfill({ json: fallback }).catch(() => undefined);
    }
  });
}

async function expectHostCentered(page: Page): Promise<void> {
  const host = await page.getByTestId("google-button").boundingBox();
  const main = await page.locator("main").boundingBox();
  expect(host).not.toBeNull();
  expect(main).not.toBeNull();
  const hostMid = (host?.x ?? 0) + (host?.width ?? 0) / 2;
  const mainMid = (main?.x ?? 0) + (main?.width ?? 0) / 2;
  expect(Math.abs(hostMid - mainMid)).toBeLessThanOrEqual(2);
}

async function rememberLocal(page: Page, id: string, body: string, createdAt: string): Promise<void> {
  await page.evaluate(async (row) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["events", "outbound"], "readwrite");
      tx.objectStore("events").put({ id: row.id, body: row.body });
      tx.objectStore("outbound").put({ id: row.id, enqueuedAt: row.createdAt });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("write"));
    });
    db.close();
  }, { id, body, createdAt });
}

/** Schon gewählte Person, ohne den Namen auf dem Google-Start anzutippen. */
async function openLocalPerson(page: Page, person: string): Promise<void> {
  await expect(page.locator("main")).toHaveAttribute("data-ready", "1");
  await page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("meta", "readwrite");
      tx.objectStore("meta").put(name, "personId");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("write"));
    });
    db.close();
  }, person);
  await page.reload();
}

async function shot(page: Page, name: string, height: number): Promise<void> {
  await page.setViewportSize({ width: 412, height });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test("google login off shows no button and does not call Google", async ({ page }) => {
  const hits = await blockGoogle(page);
  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-google", "off");
  await expect(page.getByTestId("person-Held1")).toBeVisible();
  await expect(page.getByTestId("google-button")).toHaveCount(0);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1", { timeout: 20_000 });
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-google-link")).toHaveCount(0);
  await expect(page.getByTestId("menu-google-linked")).toHaveCount(0);
  await expect(page.getByTestId("menu-google-signin")).toHaveCount(0);
  await expect(page.getByTestId("link-join-first")).toHaveCount(0);
  await expect(page.getByTestId("google-signin")).toHaveCount(0);
  await expect(page.locator(`script[src="${GIS_SRC}"]`)).toHaveCount(0);
  expect(hits).toEqual([]);
});

test("start screen shows the Google button under the banner", async ({ page }) => {
  const hits = await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  await page.goto("/");
  await expect(page.getByTestId("google-signin")).toBeVisible();
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
  const prompt = await page.evaluate(() => (window as unknown as { __gisPrompt: number }).__gisPrompt);
  const gis = await page.evaluate(() => (window as unknown as { __gis: { auto_select?: boolean } | null }).__gis);
  const button = await page.evaluate(() => (window as unknown as { __gisButton: { locale?: string } | null }).__gisButton);
  expect(prompt).toBe(0);
  expect(gis?.auto_select).toBe(false);
  expect(button?.locale).toBe("de");
  await expect(page.getByTestId("google-signin")).toHaveText("Über Google anmelden");
  expect(hits).toEqual([]);
  await page.setViewportSize({ width: 412, height: 915 });
  await expectHostCentered(page);
  await shot(page, "g2-start-412x915", 915);
  await page.setViewportSize({ width: 412, height: 892 });
  await expectHostCentered(page);
  const host = await page.getByTestId("google-button").boundingBox();
  expect(host !== null && host.height >= 48 && host.width <= 320).toBe(true);
  for (const person of ["Held1", "Held2", "Held3", "Held4"]) {
    await expect(page.getByTestId(`person-${person}`)).toHaveCount(0);
  }
  await shot(page, "g2-start-412x892", 892);
});

test("a known account signs in and the family entries arrive", async ({ page, browser, request }) => {
  await page.goto(setupUrl());
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1", { timeout: 20_000 });
  await logExercise(page, "tile-PUSHUP", "10");
  await expectSync(page, "synchron");
  expect((await serverEventIds(request, familyToken)).length).toBeGreaterThan(0);

  const context = await browser.newContext(pixel8Context);
  const next = await context.newPage();
  await blockGoogle(next);
  await stubGis(next);
  await health(next, true);
  let shape = false;
  await next.route("**/v1/identity/signin", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { deviceId?: string; idToken?: string };
    const keys = Object.keys(body).sort();
    shape = keys.join(",") === "deviceId,idToken" && body.idToken === "gis-test-credential" && typeof body.deviceId === "string";
    await route.fulfill({
      json: { deviceId: body.deviceId, personId: "Held1", sessionToken: familyToken },
    });
  });
  await next.goto("/");
  await next.getByTestId("google-signin").click();
  await expect(next.locator(".hero")).toHaveAttribute("data-person", "Held1", { timeout: 20_000 });
  await expectSync(next, "synchron");
  await next.getByTestId("nav-board").click();
  await expect(next.getByTestId("board-xp-Held1")).not.toHaveText("0 XP");
  expect(shape).toBe(true);
  await next.close();
  await context.close();
});

test("an unknown account opens the request screen and creates nothing", async ({ page, request }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  await page.route("**/v1/identity/signin", (route) => route.fulfill({ status: 404, json: { code: "not_found" } }));
  await page.goto("/");
  await page.getByTestId("google-signin").click();
  await expect(page.getByTestId("request-screen")).toBeVisible();
  await expect(page.getByTestId("google-hint")).toHaveCount(0);
  await expect(page.locator(".hero")).toHaveCount(0);
  await expect(page.getByTestId("request-person-Held1")).toHaveCount(0);
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
  await expect(page.getByTestId("request-person-Held2")).toBeVisible();
  expect(await serverEventIds(request, familyToken)).toEqual([]);
});

test("local entries are discarded only after yes and are not uploaded", async ({ page, request }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  let signIns = 0;
  await page.route("**/v1/identity/signin", async (route) => {
    signIns += 1;
    await route.fulfill({ status: 404, json: { code: "not_found" } });
  });
  let posted = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/v1/events")) {
      posted += 1;
    }
  });
  await page.goto("/");
  await expect(page.getByTestId("google-signin")).toBeVisible();
  const event = exerciseEvent({
    personId: "Held1",
    deviceId: "01ADMNADMNADMNADMNADMNADMN",
    exercise: "PUSHUP",
    amount: 4,
    localDate: "2026-11-28",
    nowMs: Date.now(),
  });
  const body = canonicalEventJson(event);
  await page.evaluate(async (row) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["events", "outbound"], "readwrite");
      tx.objectStore("events").put({ id: row.id, body: row.body });
      tx.objectStore("outbound").put({ id: row.id, enqueuedAt: row.createdAt });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("write"));
    });
    db.close();
  }, { id: event.id, body, createdAt: event.createdAt });
  await page.getByTestId("google-signin").click();
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toBeVisible();
  await page.getByTestId("discard-no").click();
  await expect(page.getByTestId("google-signin")).toBeVisible();
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
  expect(await readLocalEventIds(page)).toEqual([event.id]);
  expect(signIns).toBe(0);
  await page.getByTestId("google-signin").click();
  await page.getByTestId("discard-yes").click();
  await expect(page.getByTestId("request-screen")).toBeVisible();
  await expect(page.getByTestId("google-hint")).toHaveCount(0);
  expect(await readLocalEventIds(page)).toEqual([event.id]);
  expect(signIns).toBe(1);
  expect(posted).toBe(0);
  expect(await serverEventIds(request, familyToken)).toEqual([]);
});

test("an aborted sign-in keeps local entries", async ({ page, request }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  await page.route("**/v1/identity/signin", (route) => route.abort());
  let posted = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/v1/events")) {
      posted += 1;
    }
  });
  await page.goto("/");
  await expect(page.getByTestId("google-signin")).toBeVisible();
  const event = exerciseEvent({
    personId: "Held1",
    deviceId: "01ADMNADMNADMNADMNADMNADMN",
    exercise: "PUSHUP",
    amount: 4,
    localDate: "2026-11-28",
    nowMs: Date.now(),
  });
  const body = canonicalEventJson(event);
  await page.evaluate(async (row) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["events", "outbound"], "readwrite");
      tx.objectStore("events").put({ id: row.id, body: row.body });
      tx.objectStore("outbound").put({ id: row.id, enqueuedAt: row.createdAt });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("write"));
    });
    db.close();
  }, { id: event.id, body, createdAt: event.createdAt });
  await page.getByTestId("google-signin").click();
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toBeVisible();
  await page.getByTestId("discard-yes").click();
  await expect(page.getByTestId("google-hint")).toHaveText("Anmeldung hat nicht geklappt.");
  await expect(page.locator(".hero")).toHaveCount(0);
  expect(await readLocalEventIds(page)).toEqual([event.id]);
  expect(posted).toBe(0);
  expect(await serverEventIds(request, familyToken)).toEqual([]);
});

test("local entries are dropped only after a successful sign-in and are not uploaded", async ({ page, request }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  await page.route("**/v1/identity/signin", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { deviceId?: string };
    await route.fulfill({ json: { deviceId: body.deviceId, personId: "Held1", sessionToken: familyToken } });
  });
  let posted = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/v1/events")) {
      posted += 1;
    }
  });
  await page.goto("/");
  await expect(page.getByTestId("google-signin")).toBeVisible();
  const event = exerciseEvent({
    personId: "Held1",
    deviceId: "01ADMNADMNADMNADMNADMNADMN",
    exercise: "PUSHUP",
    amount: 4,
    localDate: "2026-11-28",
    nowMs: Date.now(),
  });
  const body = canonicalEventJson(event);
  await page.evaluate(async (row) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["events", "outbound"], "readwrite");
      tx.objectStore("events").put({ id: row.id, body: row.body });
      tx.objectStore("outbound").put({ id: row.id, enqueuedAt: row.createdAt });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("write"));
    });
    db.close();
  }, { id: event.id, body, createdAt: event.createdAt });
  await page.getByTestId("google-signin").click();
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toBeVisible();
  await page.getByTestId("discard-yes").click();
  // Held und Figur tragen beide data-person. Der Locator nennt den Held,
  // oder die Figur im noch offenen Aussehen-Dialog, nie beide zugleich.
  await expect(
    page.locator(".hero[data-person='Held1'], [data-testid='hero-screen'] .figure[data-person='Held1']"),
  ).toBeVisible({ timeout: 20_000 });
  expect(await readFamilyToken(page)).toBe(familyToken);
  expect(await readLocalEventIds(page)).not.toContain(event.id);
  expect(posted).toBe(0);
  expect(await serverEventIds(request, familyToken)).toEqual([]);
});

test("linking hides the menu entry and marks the profile", async ({ page }) => {
  const hits = await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  let shape = false;
  await page.route("**/v1/identity/link", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { deviceId?: string; idToken?: string; deviceKey?: string };
    shape =
      body.idToken === "gis-test-credential" &&
      typeof body.deviceId === "string" &&
      typeof body.deviceKey === "string" &&
      body.deviceKey.length >= 32;
    await route.fulfill({ json: { deviceId: body.deviceId, personId: "Held1", sessionToken: "linked-ok" } });
  });
  await page.goto(setupUrl());
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1", { timeout: 20_000 });
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-google-link")).toBeVisible();
  await expect(page.getByTestId("menu-google-linked")).toHaveCount(0);
  await shot(page, "g2-menu-412x915", 915);
  await shot(page, "g2-menu-412x892", 892);
  await page.getByTestId("google-signin").click();
  await expect(page.getByTestId("menu-google-linked")).toHaveText("Mit Google verbunden");
  await expect(page.locator(".menu-linked [aria-hidden='true']")).toHaveText("✓");
  await expect(page.getByTestId("menu-google-link")).toHaveCount(0);
  await expect(page.locator(".menu-linked button")).toHaveCount(0);
  await shot(page, "g5-menu-linked-412x915", 915);
  expect(shape).toBe(true);
  expect(hits).toEqual([]);
  await page.getByTestId("menu-profile").click();
  await expect(page.getByTestId("google-linked")).toHaveText("Verknüpft");
});

test("without a family token the menu offers Google sign-in", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  const links: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/v1/identity/link")) {
      links.push(request.url());
    }
  });
  await page.goto("/");
  await openLocalPerson(page, "Held3");
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held3", { timeout: 20_000 });
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-google-signin")).toBeVisible();
  await expect(page.getByTestId("google-signin")).toHaveText("Über Google anmelden");
  await expect(page.getByTestId("link-join-first")).toHaveCount(0);
  await expect(page.getByTestId("menu-google-link")).toHaveCount(0);
  await expect(page.getByTestId("menu-google-linked")).toHaveCount(0);
  expect(links).toEqual([]);
  await shot(page, "g5-menu-signin-412x915", 915);
});

test("signing in from the menu without local entries switches to the linked person", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  const session = "session-from-menu";
  let shape = false;
  await page.route("**/v1/identity/signin", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { deviceId?: string; idToken?: string };
    const keys = Object.keys(body).sort();
    shape = keys.join(",") === "deviceId,idToken" && body.idToken === "gis-test-credential" && typeof body.deviceId === "string";
    await route.fulfill({ json: { deviceId: body.deviceId, personId: "Held2", sessionToken: session } });
  });
  await page.goto("/");
  await openLocalPerson(page, "Held3");
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held3", { timeout: 20_000 });
  await page.getByTestId("top-menu").click();
  await page.getByTestId("google-signin").click();
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toBeVisible();
  await page.getByTestId("discard-yes").click();
  await expect(page.getByTestId("hero-screen")).toHaveCount(0);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held2", { timeout: 20_000 });
  expect(await readFamilyToken(page)).toBe(session);
  await expect(page.getByTestId("menu-google-linked")).toHaveText("Mit Google verbunden");
  await expect(page.getByTestId("menu-google-signin")).toHaveCount(0);
  expect(shape).toBe(true);
  await shot(page, "g5-menu-signed-in-412x915", 915);
});

test("signing in from the menu keeps local entries when discard is declined", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  let posts = 0;
  await page.route("**/v1/identity/signin", (route) => {
    posts += 1;
    return route.fulfill({ json: { deviceId: "x", personId: "Held2", sessionToken: "should-not-store" } });
  });
  await page.goto("/");
  await openLocalPerson(page, "Held3");
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held3", { timeout: 20_000 });
  const event = exerciseEvent({
    personId: "Held3",
    deviceId: "01H3RDH3RDH3RDH3RDH3RDH3RD",
    exercise: "PUSHUP",
    amount: 4,
    localDate: "2026-11-28",
    nowMs: Date.now(),
  });
  await rememberLocal(page, event.id, canonicalEventJson(event), event.createdAt);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("google-signin").click();
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toBeVisible();
  await page.getByTestId("discard-no").click();
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toHaveCount(0);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held3");
  expect(await readFamilyToken(page)).toBe("");
  expect(await readLocalEventIds(page)).toContain(event.id);
  expect(posts).toBe(0);
  await expect(page.getByTestId("menu-google-signin")).toBeVisible();
});

test("signing in from the menu drops local entries only after yes", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  const session = "session-after-discard";
  let posted = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/v1/events")) {
      posted += 1;
    }
  });
  await page.route("**/v1/identity/signin", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { deviceId?: string };
    await route.fulfill({ json: { deviceId: body.deviceId, personId: "Held2", sessionToken: session } });
  });
  await page.goto("/");
  await openLocalPerson(page, "Held3");
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held3", { timeout: 20_000 });
  const event = exerciseEvent({
    personId: "Held3",
    deviceId: "01H3RDH3RDH3RDH3RDH3RDH3RD",
    exercise: "PUSHUP",
    amount: 4,
    localDate: "2026-11-28",
    nowMs: Date.now(),
  });
  await rememberLocal(page, event.id, canonicalEventJson(event), event.createdAt);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("google-signin").click();
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toBeVisible();
  await page.getByTestId("discard-yes").click();
  await expect(page.getByTestId("hero-screen")).toHaveCount(0);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held2", { timeout: 20_000 });
  expect(await readFamilyToken(page)).toBe(session);
  expect(await readLocalEventIds(page)).not.toContain(event.id);
  expect(posted).toBe(0);
  await expect(page.getByTestId("menu-google-linked")).toHaveText("Mit Google verbunden");
});

test("a failed menu sign-in keeps the local person and announces the hint", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  await page.route("**/v1/identity/signin", (route) => route.fulfill({ status: 404, json: { code: "not_found" } }));
  await page.goto("/");
  await openLocalPerson(page, "Held3");
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held3", { timeout: 20_000 });
  await page.getByTestId("top-menu").click();
  await page.getByTestId("google-signin").click();
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toBeVisible();
  await page.getByTestId("discard-yes").click();
  await expect(page.getByTestId("request-screen")).toBeVisible();
  await expect(page.getByTestId("google-hint")).toHaveCount(0);
  await page.getByTestId("request-cancel").click();
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held3");
  expect(await readFamilyToken(page)).toBe("");
  await page.getByTestId("top-menu").click();
  await expect(page.getByTestId("menu-google-signin")).toBeVisible();
});

test("a refused link leaves the device unchanged", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  await page.route("**/v1/identity/link", (route) => route.fulfill({ status: 403, json: { code: "forbidden" } }));
  await page.goto(setupUrl());
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1", { timeout: 20_000 });
  const kept = await deviceId(page);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("google-signin").click();
  await expect(page.getByTestId("link-hint")).toHaveText("Anmeldung nicht bestätigt. Bitte neu mit Google anmelden.");
  await expect(page.getByTestId("link-hint")).toHaveAttribute("role", "status");
  await expect(page.getByTestId("link-hint")).toHaveAttribute("aria-live", "polite");
  expect(await page.evaluate(() => document.activeElement?.getAttribute("data-testid"))).not.toBe("link-hint");
  await expect(page.getByTestId("menu-google-link")).toBeVisible();
  await page.getByTestId("menu-profile").click();
  await expect(page.getByTestId("google-linked")).toHaveCount(0);
  expect(await deviceId(page)).toBe(kept);
});

test("family join off leaves only the Google button", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, false);
  await page.goto("/");
  await expect(page.getByTestId("google-signin")).toBeVisible();
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
});

test("a blocked Google script stays inside the host and does not use the link hint", async ({ page }) => {
  const csp: string[] = [];
  page.on("console", (message) => {
    const text = message.text();
    if (/content security policy|violates the following/i.test(text)) {
      csp.push(text);
    }
  });
  await blockGoogle(page);
  await health(page, true);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await expect(page.getByTestId("google-button")).toBeVisible();
  const host = await page.getByTestId("google-button").boundingBox();
  expect(host !== null && host.height >= 48 && host.width <= 320).toBe(true);
  const tall = await page.getByTestId("google-button").locator("*").evaluateAll((nodes) =>
    nodes.filter((node) => node.getBoundingClientRect().height > 48).map((node) => node.tagName),
  );
  expect(tall).toEqual([]);
  await expect(page.getByText("Über Google anmelden")).toHaveCount(0);
  await expect(page.getByText("Wird in neuem Tab geöffnet")).toHaveCount(0);
  await expect(page.getByTestId("google-button")).toHaveCount(0, { timeout: 8000 });
  await expect(page.getByTestId("google-hint")).toHaveText("Anmeldung hat nicht geklappt.");
  await expect(page.getByTestId("google-hint")).toHaveCount(1);
  await expect(page.getByTestId("google-hint")).toHaveAttribute("role", "status");
  await expect(page.getByTestId("google-hint")).toHaveAttribute("aria-live", "polite");
  expect(await page.evaluate(() => document.activeElement?.getAttribute("data-testid"))).not.toBe("google-hint");
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
  expect(csp).toEqual([]);
  await shot(page, "g3-google-block-412x915", 915);
});

test("the GIS script loads only when health names a client id", async ({ page }) => {
  const hits = await blockGoogle(page);
  await health(page, true);
  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-google", "on");
  await expect(page.locator(`script[src="${GIS_SRC}"]`)).toHaveCount(1);
  await expect.poll(() => hits.length).toBeGreaterThan(0);
  expect(hits.every((url) => url.startsWith(GIS_SRC))).toBe(true);
});

async function clipboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { __copyCalls: string[] }).__copyCalls = calls;
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (value: string) => {
          calls.push(value);
          return Promise.resolve();
        },
      },
    });
  });
}

async function exportText(page: Page): Promise<string> {
  return page.evaluate(async () => {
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
    const bodies = rows.filter((row) => typeof row.body === "string").map((row) => row.body as string);
    return `[${bodies.join(",")}]`;
  });
}

function seeded(person: "Held1" | "Held3") {
  return exerciseEvent({
    personId: person,
    deviceId: person === "Held1" ? "01ADMNADMNADMNADMNADMNADMN" : "01H3RDH3RDH3RDH3RDH3RDH3RD",
    exercise: "PUSHUP",
    amount: 4,
    localDate: "2026-11-28",
    nowMs: Date.now(),
  });
}

test("discard-save on the start card copies the export and leaves the entries", async ({ page }) => {
  await clipboard(page);
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  await page.goto("/");
  await expect(page.getByTestId("google-signin")).toBeVisible();
  const event = seeded("Held1");
  await rememberLocal(page, event.id, canonicalEventJson(event), event.createdAt);
  await page.getByTestId("google-signin").click();
  await expect(page.getByTestId("discard-save")).toHaveText("Einträge sichern");
  await shot(page, "s9-verwerfen-start-412x915", 915);
  await shot(page, "s9-verwerfen-start-412x892", 892);
  await page.setViewportSize({ width: 412, height: 915 });
  const hits: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/v1")) {
      hits.push(req.url());
    }
  });
  await page.getByTestId("discard-save").click();
  const expected = await exportText(page);
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __copyCalls: string[] }).__copyCalls)).toEqual([expected]);
  await expect(page.getByTestId("discard-save")).toHaveText("Kopiert");
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toBeVisible();
  expect(hits).toEqual([]);
  await shot(page, "s9-verwerfen-start-kopiert-412x915", 915);
  await expect(page.getByTestId("discard-save")).toHaveText("Einträge sichern");
  await page.getByTestId("discard-save").click();
  await expect(page.getByTestId("discard-save")).toHaveText("Kopiert");
  await shot(page, "s9-verwerfen-start-kopiert-412x892", 892);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("discard-no").click();
  await expect(page.getByTestId("google-signin")).toBeVisible();
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
  expect(await readLocalEventIds(page)).toEqual([event.id]);
  expect(hits).toEqual([]);
});

test("discard-save on the menu card copies the export and leaves the person", async ({ page }) => {
  await clipboard(page);
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  await page.goto("/");
  await openLocalPerson(page, "Held3");
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held3", { timeout: 20_000 });
  const event = seeded("Held3");
  await rememberLocal(page, event.id, canonicalEventJson(event), event.createdAt);
  const before = await readLocalEventIds(page);
  await page.getByTestId("top-menu").click();
  await page.getByTestId("google-signin").click();
  await expect(page.getByTestId("discard-save")).toHaveText("Einträge sichern");
  await shot(page, "s9-verwerfen-menu-412x915", 915);
  await shot(page, "s9-verwerfen-menu-412x892", 892);
  await page.setViewportSize({ width: 412, height: 915 });
  const hits: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/v1")) {
      hits.push(req.url());
    }
  });
  await page.getByTestId("discard-save").click();
  const expected = await exportText(page);
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __copyCalls: string[] }).__copyCalls)).toEqual([expected]);
  expect(expected).toContain(canonicalEventJson(event));
  await expect(page.getByTestId("discard-save")).toHaveText("Kopiert");
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toBeVisible();
  expect(hits).toEqual([]);
  await shot(page, "s9-verwerfen-menu-kopiert-412x915", 915);
  await expect(page.getByTestId("discard-save")).toHaveText("Einträge sichern");
  await page.getByTestId("discard-save").click();
  await expect(page.getByTestId("discard-save")).toHaveText("Kopiert");
  await shot(page, "s9-verwerfen-menu-kopiert-412x892", 892);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("discard-no").click();
  await expect(page.getByRole("heading", { name: "Lokale Einträge verwerfen?" })).toHaveCount(0);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held3");
  expect(await readLocalEventIds(page)).toEqual(before);
  expect(hits).toEqual([]);
});

test("session_limit shows the wait hint and keeps local entries", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  let posted = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/v1/events")) {
      posted += 1;
    }
  });
  await page.route("**/v1/identity/signin", (route) => route.fulfill({ status: 429, json: { code: "session_limit" } }));
  await page.goto("/");
  await expect(page.getByTestId("google-signin")).toBeVisible();
  const event = seeded("Held1");
  await rememberLocal(page, event.id, canonicalEventJson(event), event.createdAt);
  await page.getByTestId("google-signin").click();
  await page.getByTestId("discard-yes").click();
  await expect(page.getByTestId("google-hint")).toHaveText("Zu viele Anmeldungen. Bitte später nochmal.");
  await expect(page.locator(".hero")).toHaveCount(0);
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
  expect(await readLocalEventIds(page)).toEqual([event.id]);
  expect(posted).toBe(0);
  await shot(page, "s9-409-geraete-412x915", 915);
  await shot(page, "s9-409-geraete-412x892", 892);
});

test("person_mismatch shows the person hint and keeps local entries", async ({ page }) => {
  await blockGoogle(page);
  await stubGis(page);
  await health(page, true);
  let posted = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/v1/events")) {
      posted += 1;
    }
  });
  await page.route("**/v1/identity/signin", (route) => route.fulfill({ status: 409, json: { code: "person_mismatch" } }));
  await page.goto("/");
  await expect(page.getByTestId("google-signin")).toBeVisible();
  const event = seeded("Held1");
  await rememberLocal(page, event.id, canonicalEventJson(event), event.createdAt);
  await page.getByTestId("google-signin").click();
  await page.getByTestId("discard-yes").click();
  await expect(page.getByTestId("google-hint")).toHaveText("Hier ist schon ein anderer Account angemeldet.");
  await expect(page.locator(".hero")).toHaveCount(0);
  await expect(page.getByTestId("person-Held1")).toHaveCount(0);
  expect(await readLocalEventIds(page)).toEqual([event.id]);
  expect(posted).toBe(0);
  await shot(page, "s9-409-person-412x915", 915);
  await shot(page, "s9-409-person-412x892", 892);
});
