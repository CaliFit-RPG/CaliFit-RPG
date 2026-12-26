import { passHero } from "./pass-hero";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, pixel8Context } from "./pixel8-fixture";

const WEB_ROOT = resolve(import.meta.dirname, "..");
const ENGINE_FILE = resolve(WEB_ROOT, "src/engine/index.ts");
const SERVED = resolve(WEB_ROOT, "dist-probe");

function buildWeb(): void {
  execSync("npm run build:probe", {
    cwd: WEB_ROOT,
    stdio: "pipe",
    env: { ...process.env, CI: "1" },
  });
}

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  buildWeb();
});

test.afterAll(() => {
  const prior = readFileSync(ENGINE_FILE, "utf8");
  if (prior.includes("califit-engine-bump-")) {
    writeFileSync(
      ENGINE_FILE,
      prior.replace(/ENGINE_ID = "califit-engine-bump-[^"]+"/, 'ENGINE_ID = "califit-engine-w0"'),
    );
    buildWeb();
  }
});

test("first installation does not show update banner", async ({ browser }) => {
  const context = await browser.newContext(pixel8Context);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "CaliFit" })).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, undefined, {
    timeout: 15_000,
  });
  await expect(page.getByRole("status")).toHaveCount(0);
  await context.close();
});

test("the first start after a deploy shows the new version", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, undefined, {
    timeout: 15_000,
  });
  await expect(page.locator("main")).toHaveAttribute("data-engine", "califit-engine-w0");

  const revBefore = readFileSync(resolve(SERVED, "cache-revision.txt"), "utf8").trim();
  const prior = readFileSync(ENGINE_FILE, "utf8");
  const bump = `califit-engine-bump-${Date.now()}`;
  writeFileSync(ENGINE_FILE, prior.replace(/ENGINE_ID = "[^"]+"/, `ENGINE_ID = "${bump}"`));
  try {
    buildWeb();
    const revAfter = readFileSync(resolve(SERVED, "cache-revision.txt"), "utf8").trim();
    expect(revAfter).not.toBe(revBefore);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("main")).toHaveAttribute("data-engine", bump, { timeout: 20_000 });
  } finally {
    writeFileSync(ENGINE_FILE, prior);
    buildWeb();
  }
});

test("an open capture delays the automatic reload to a single one", async ({ page, context }) => {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, undefined, {
    timeout: 15_000,
  });
  await page.getByTestId("nav-capture").click();
  await expect(page.getByRole("dialog")).toBeVisible();

  const prior = readFileSync(ENGINE_FILE, "utf8");
  const bump = `califit-engine-bump-${Date.now()}`;
  writeFileSync(ENGINE_FILE, prior.replace(/ENGINE_ID = "[^"]+"/, `ENGINE_ID = "${bump}"`));
  try {
    buildWeb();
    const revision = readFileSync(resolve(SERVED, "cache-revision.txt"), "utf8").trim();
    const swBody = readFileSync(resolve(SERVED, "sw.js"), "utf8");
    const precacheBody = readFileSync(resolve(SERVED, "precache.json"), "utf8");
    expect(swBody).toContain(revision);
    await context.route("**/sw.js", async (route) => {
      await route.fulfill({
        status: 200,
        body: swBody,
        contentType: "application/javascript",
        headers: { "cache-control": "no-store" },
      });
    });
    await context.route("**/precache.json", async (route) => {
      await route.fulfill({ body: precacheBody, contentType: "application/json" });
    });

    const deadline = Date.now() + 15_000;
    let bundleReady = false;
    while (Date.now() < deadline) {
      const html = await fetch("http://127.0.0.1:8794/", { cache: "no-store" }).then((response) => response.text());
      const sources = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map((match) => match[1]);
      for (const source of sources) {
        const js = await fetch(`http://127.0.0.1:8794${source}`, { cache: "no-store" }).then((response) => response.text());
        if (js.includes(bump)) {
          bundleReady = true;
          break;
        }
      }
      if (bundleReady) {
        break;
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 200));
    }
    expect(bundleReady).toBe(true);

    await page.evaluate(() => {
      (window as unknown as { __stay?: number }).__stay = 1;
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.clearBrowserCache");
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg?.update();
    });
    await expect(page.getByText("Neue Version – neu laden")).toBeVisible({ timeout: 25_000 });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.locator("main")).toHaveAttribute("data-engine", "califit-engine-w0");

    await page.getByRole("button", { name: "Schließen" }).click();
    await expect(page.locator("main")).toHaveAttribute("data-engine", bump, { timeout: 20_000 });
    expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBeUndefined();

    await page.evaluate(() => {
      (window as unknown as { __stay?: number }).__stay = 1;
    });
    const seen = await page.evaluate(() => sessionStorage.getItem("califit-auto-reload"));
    expect(seen).toBeTruthy();
    await page.evaluate((next) => {
      window.dispatchEvent(new CustomEvent("califit:update-available", { detail: { revision: next } }));
    }, seen);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
    await expect(page.locator("main")).toHaveAttribute("data-engine", bump);
    await expect(page.getByText("Neue Version – neu laden")).toBeVisible();
  } finally {
    writeFileSync(ENGINE_FILE, prior);
    buildWeb();
  }
});

test("the app still starts from the cache while offline", async ({ page, context }) => {
  await page.goto("/");
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, undefined, {
    timeout: 15_000,
  });
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "CaliFit" })).toBeVisible({ timeout: 15_000 });
});