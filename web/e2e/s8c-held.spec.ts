import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expectSync } from "./abgleich";
import { joinUrl, resetFamilyDb, setupUrl } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, pixel8Context, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function shot(page: Page, name: string) {
  for (const size of [
    { width: 412, height: 915 },
    { width: 412, height: 892 },
    { width: 360, height: 800 },
  ] as const) {
    await page.setViewportSize(size);
    await page.screenshot({ path: `${SHOTS}/${name}-${size.width}x${size.height}.png`, animations: "disabled" });
  }
  await page.setViewportSize({ width: 412, height: 915 });
}

async function expectTilesPainted(page: Page) {
  const paint = await page.locator(".hero-mini").evaluateAll((nodes) =>
    nodes.map((node) => {
      const style = getComputedStyle(node);
      const face = node.querySelector("[data-layer='kopf'] path");
      const fill = face instanceof Element ? getComputedStyle(face).fill : "";
      return {
        haut: style.getPropertyValue("--haut").trim(),
        kontur: style.getPropertyValue("--kontur").trim(),
        fill,
      };
    }),
  );
  expect(paint.length).toBe(5);
  for (const tile of paint) {
    expect(tile.haut).toBe("#f6d2b4");
    expect(tile.kontur).toBe("#3a2416");
    expect(tile.fill).toBe("rgb(246, 210, 180)");
    expect(tile.fill).not.toBe("rgb(0, 0, 0)");
  }
}

function paintedHair(page: Page): Promise<string> {
  return page.locator(".hero .doll-host").evaluate((node) => getComputedStyle(node).getPropertyValue("--haar").trim());
}

async function lookCount(page: Page): Promise<number> {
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
    return rows.filter((row) => String(row.body).includes("LookChosen")).length;
  });
}

async function dropLookChosen(page: Page) {
  await page.evaluate(() => {
    return new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        const store = tx.objectStore("events");
        const all = store.getAll();
        all.onsuccess = () => {
          const rows = all.result as { id: string; body: string }[];
          for (const row of rows) {
            if (String(row.body).includes("LookChosen")) {
              store.delete(row.id);
            }
          }
        };
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("drop"));
      };
    });
  });
}

async function openWho(page: Page) {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
}

test("Dein Held erscheint einmal je Person", async ({ page }) => {
  test.setTimeout(90_000);
  await openWho(page);
  await shot(page, "s8c-wer");
  await page.getByTestId("person-Held1").click();
  await expect(page.getByTestId("hero-screen")).toBeVisible();
  await expect(page.getByTestId("hero-banner")).toHaveCount(0);
  await expect(page.locator(".hero-banner")).toHaveText("DEIN HELD");
  for (const tab of ["haar", "augen", "hemd", "hose", "schuhe"]) {
    await page.getByTestId(`hero-tab-${tab}`).click();
    await expect(page.getByTestId(`hero-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
    if (tab === "haar") {
      await expectTilesPainted(page);
    }
    await shot(page, `s8c-held1-${tab}`);
  }
  await page.getByTestId("hero-tab-haar").click();
  await page.getByTestId("hero-sex-w").click();
  await expect(page.getByTestId("hero-hair-0")).toHaveAttribute("aria-pressed", "true");
  await expectTilesPainted(page);
  for (const tab of ["haar", "augen", "hemd", "hose", "schuhe"]) {
    await page.getByTestId(`hero-tab-${tab}`).click();
    await shot(page, `s8c-w-${tab}`);
  }
  await page.getByTestId("hero-tab-haar").click();
  await page.getByTestId("hero-sex-m").click();
  await page.getByTestId("hero-done").evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.getByTestId("hero-moment")).toBeVisible();
  await shot(page, "s8c-fertig");
  await expect(page.getByTestId("hero-screen")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await shot(page, "s8c-start");
  await page.reload();
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await expect(page.getByTestId("hero-screen")).toHaveCount(0);
});

test("eine Bestandsperson ohne Aussehen bekommt den Dialog beim Start", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await page.evaluate(() => {
    return new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["events", "meta"], "readwrite");
        tx.objectStore("meta").put("Held1", "personId");
        tx.objectStore("events").clear();
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  });
  await page.reload();
  await expect(page.getByTestId("hero-screen")).toBeVisible();
  await expect(page.getByTestId("hero-done")).toBeVisible();
  expect(await lookCount(page)).toBe(0);
  await page.reload();
  await expect(page.getByTestId("hero-screen")).toBeVisible();
  expect(await lookCount(page)).toBe(0);
});

test("Held2 und Held3 bekommen den Dialog genau einmal", async ({ page, browser }) => {
  await openWho(page);
  await page.getByTestId("person-Held2").click();
  await expect(page.getByTestId("hero-screen")).toBeVisible();
  await page.getByTestId("hero-tab-haar").click();
  await shot(page, "s8c-held2");
  await page.getByTestId("hero-done").click();
  await expect(page.getByTestId("hero-screen")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held2");
  await shot(page, "s8c-held2-figur");
  await page.reload();
  await expect(page.getByTestId("hero-screen")).toHaveCount(0);

  const context = await browser.newContext();
  const held3 = await context.newPage();
  await openWho(held3);
  await held3.getByTestId("person-Held3").click();
  await expect(held3.getByTestId("hero-screen")).toBeVisible();
  await shot(held3, "s8c-held3");
  await held3.getByTestId("hero-done").click();
  await expect(held3.locator(".hero")).toHaveAttribute("data-person", "Held3", { timeout: 10_000 });
  await shot(held3, "s8c-held3-figur");
  await context.close();
});

test("gelöschtes LookChosen holt den Dialog nach, Fertig schreibt erst das Aussehen", async ({ page }) => {
  await openWho(page);
  await page.getByTestId("person-Held1").click();
  await expect(page.getByTestId("hero-screen")).toBeVisible();
  await page.getByTestId("hero-hair-2").click();
  await page.getByTestId("hero-hc-3").click();
  await passHero(page);
  await expect(page.locator(".hero .figure")).toHaveAttribute("data-hair", "2");
  await expect.poll(() => paintedHair(page)).toBe("#e2c07a");
  await dropLookChosen(page);
  await page.reload();
  await expect(page.getByTestId("hero-screen")).toBeVisible();
  expect(await lookCount(page)).toBe(0);
  await page.getByTestId("hero-done").evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.getByTestId("hero-screen")).toHaveCount(0, { timeout: 10_000 });
  await page.reload();
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await expect(page.getByTestId("hero-screen")).toHaveCount(0);
  expect(await lookCount(page)).toBe(1);
});

test("zweites Gerät zeichnet den gewählten Look", async ({ page, browser }) => {
  test.setTimeout(60_000);
  resetFamilyDb();
  await page.goto(setupUrl());
  await expect(page.getByTestId("hero-screen")).toBeVisible();
  await page.getByTestId("hero-hair-2").click();
  await page.getByTestId("hero-hc-3").click();
  await passHero(page);
  await expect(page.locator(".hero .figure")).toHaveAttribute("data-hair", "2");
  await expect.poll(() => paintedHair(page)).toBe("#e2c07a");
  await expectSync(page, "synchron", 20_000);

  const context = await browser.newContext(pixel8Context);
  const peer = await context.newPage();
  await peer.goto(joinUrl());
  await peer.getByTestId("person-Held1").click();
  await expect(peer.getByTestId("hero-screen")).toHaveCount(0);
  await expect(peer.locator(".hero")).toHaveAttribute("data-person", "Held1", { timeout: 20_000 });
  await expectSync(peer, "synchron", 20_000);
  await peer.getByTestId("nav-character").click();
  await expect(peer.locator(".hero .figure")).toHaveAttribute("data-hair", "2");
  await expect.poll(() => paintedHair(peer)).toBe("#e2c07a");
  const fill = await peer.locator(".hero [data-layer='haarVorne'] path").first().evaluate((node) => getComputedStyle(node).fill);
  expect(fill).not.toBe("rgb(0, 0, 0)");
  expect(fill).not.toBe("rgba(0, 0, 0, 0)");
  await context.close();
});

test("Reset der eigenen Person öffnet den Dialog, Reset einer anderen nicht", async ({ page }) => {
  test.setTimeout(90_000);
  resetFamilyDb();
  await page.goto(setupUrl());
  await passHero(page);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1", { timeout: 20_000 });
  await expectSync(page, "synchron", 20_000);
  await page.reload();
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await expect(page.getByTestId("hero-screen")).toHaveCount(0);

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-reset").click();
  await page.getByTestId("reset-Held2").click();
  await page.getByTestId("reset-word").fill("ZURÜCKSETZEN");
  await page.getByTestId("reset-confirm").click();
  await expect(page.getByTestId("reset-notice")).toContainText("Held2", { timeout: 20_000 });
  await expect(page.getByTestId("hero-screen")).toHaveCount(0);
  await expect(page.locator(".hero")).toHaveAttribute("data-person", "Held1");

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-reset").click();
  await page.getByTestId("reset-Held1").click();
  await page.getByTestId("reset-word").fill("ZURÜCKSETZEN");
  await page.getByTestId("reset-confirm").click();
  await expect(page.getByTestId("hero-screen")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("hero-done")).toBeVisible();
  expect(await lookCount(page)).toBe(0);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.screenshot({ path: `${SHOTS}/s9-held-reset-412x915.png`, animations: "disabled" });
  await page.setViewportSize({ width: 412, height: 892 });
  await page.screenshot({ path: `${SHOTS}/s9-held-reset-412x892.png`, animations: "disabled" });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.getByTestId("hero-done").evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.getByTestId("hero-screen")).toHaveCount(0, { timeout: 10_000 });
  expect(await lookCount(page)).toBe(1);
  await page.reload();
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await expect(page.getByTestId("hero-screen")).toHaveCount(0);
});
