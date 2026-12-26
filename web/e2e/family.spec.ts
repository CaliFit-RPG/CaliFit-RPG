import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expectSync } from "./abgleich";
import { expectHeld1Home } from "./family-helpers";
import { expect, test, pixel8Context } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const contract = JSON.parse(readFileSync(new URL("../../relay-worker/contract/cases.json", import.meta.url), "utf8")) as {
  fixtures: { adminToken: string; familyToken: string };
};
const familyToken = contract.fixtures.familyToken;
const adminToken = contract.fixtures.adminToken;

function setupUrl(): string {
  return `/setup#v=1&t=${encodeURIComponent(familyToken)}&a=${encodeURIComponent(adminToken)}`;
}

function joinUrl(): string {
  return `/join#v=1&t=${encodeURIComponent(familyToken)}`;
}

const RELAY = resolve(import.meta.dirname, "../../relay-worker");
const WRANGLER = resolve(import.meta.dirname, "../node_modules/.bin/wrangler");

function resetFamilyDb(): void {
  execFileSync(WRANGLER, ["d1", "migrations", "apply", "califit", "--local", "--persist-to", ".wrangler/e2e"], {
    cwd: RELAY,
    stdio: "pipe",
  });
  execFileSync(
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
      "DELETE FROM events; DELETE FROM devices; DELETE FROM profiles; DELETE FROM family; DELETE FROM meta;",
    ],
    { cwd: RELAY, stdio: "pipe" },
  );
}

test.beforeEach(() => {
  resetFamilyDb();
});

async function expectFragmentGone(page: import("@playwright/test").Page, tokens: readonly string[]): Promise<void> {
  expect(await page.evaluate(() => location.hash)).toBe("");
  const leaks = await page.evaluate((needles) => {
    const hits: string[] = [];
    if ("__familyBoot" in window) {
      hits.push("__familyBoot");
    }
    for (const key of Object.getOwnPropertyNames(window)) {
      let text = "";
      try {
        const value = (window as unknown as Record<string, unknown>)[key];
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
          text = String(value);
        } else if (value !== null && typeof value === "object") {
          text = JSON.stringify(value);
        }
      } catch {
        text = "";
      }
      if (needles.some((needle) => text.includes(needle))) {
        hits.push(key);
      }
    }
    return hits;
  }, [...tokens]);
  expect(leaks).toEqual([]);
  const cdp = await page.context().newCDPSession(page);
  const history = await cdp.send("Page.getNavigationHistory");
  await cdp.detach();
  for (const entry of history.entries) {
    expect(entry.url.includes("#")).toBe(false);
    for (const token of tokens) {
      expect(entry.url.includes(token)).toBe(false);
    }
  }
}

async function deviceId(page: import("@playwright/test").Page): Promise<string> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("califit");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("idb"));
    });
    const value = await new Promise<string>((resolve, reject) => {
      const tx = db.transaction("meta", "readonly");
      const request = tx.objectStore("meta").get("deviceId");
      request.onsuccess = () => resolve(String(request.result));
      request.onerror = () => reject(request.error ?? new Error("read"));
    });
    db.close();
    return value;
  });
}

test("setup and a second browser join the family", async ({ page, browser }) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  let familyPosts = 0;
  page.on("request", (request) => {
    if (request.url().includes("/v1/admin/family")) {
      familyPosts += 1;
    }
  });
  await page.addInitScript(() => {
    const mark = window as Window & { __persist?: number };
    mark.__persist = 0;
    const storage = navigator.storage;
    const persist = storage.persist.bind(storage);
    storage.persist = () => {
      mark.__persist = (mark.__persist ?? 0) + 1;
      return persist();
    };
  });
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  await expect(page.getByTestId("join-qr")).toHaveCount(0);
  expect(page.url().includes("#")).toBe(false);
  expect(page.url().includes(familyToken)).toBe(false);
  expect(page.url().includes(adminToken)).toBe(false);
  const html = await page.content();
  expect(html.includes(familyToken)).toBe(false);
  expect(html.includes(adminToken)).toBe(false);
  expect(urls.some((url) => url.includes("#") || url.includes(familyToken) || url.includes(adminToken))).toBe(false);
  await expectFragmentGone(page, [familyToken, adminToken]);
  expect(await page.evaluate(() => (window as Window & { __persist?: number }).__persist ?? 0)).toBeGreaterThan(0);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter((item) => item.impact === "serious" || item.impact === "critical")).toEqual([]);
  await page.getByTestId("week-chart-slot").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/w4-setup.png` });

  const firstDevice = await deviceId(page);
  const posts = familyPosts;
  await page.goto(setupUrl());
  await expectHeld1Home(page);
  expect(familyPosts).toBe(posts);
  expect(await deviceId(page)).toBe(firstDevice);

  await page.evaluate(() => document.documentElement.classList.add("font-boost"));
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll("h1, h2, p, button, label, a")].filter((node) => {
      const element = node as HTMLElement;
      return element.getClientRects().length > 0 && element.scrollWidth > element.clientWidth + 1;
    }).map((node) => (node.textContent ?? "").trim()),
  );
  expect(clipped).toEqual([]);
  await page.evaluate(() => document.documentElement.classList.remove("font-boost"));

  const context = await browser.newContext(pixel8Context);
  const held2 = await context.newPage();
  const cdp = await context.newCDPSession(held2);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 });
  const held2Urls: string[] = [];
  held2.on("request", (request) => held2Urls.push(request.url()));
  await held2.goto(joinUrl());
  await expect(held2.getByRole("heading", { name: "Wer bist du?" })).toBeVisible();
  await expect(held2.getByTestId("install-hint")).toHaveCount(0);
  expect(held2.url().includes("#")).toBe(false);
  expect(held2.url().includes(familyToken)).toBe(false);
  expect((await held2.content()).includes(familyToken)).toBe(false);
  expect(held2Urls.some((url) => url.includes("#") || url.includes(familyToken))).toBe(false);
  await expectFragmentGone(held2, [familyToken]);
  await held2.screenshot({ path: `${SHOTS}/w4-beitritt.png` });
  await held2.getByTestId("person-Held2").click();
  await passHero(held2);
  await expect(held2.locator(".hero")).toHaveAttribute("data-person", "Held2");

  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);
  await expectSync(page, "synchron", 15_000);
  await held2.reload();
  await passHero(held2);
  await expectSync(held2, "synchron", 15_000);
  await held2.getByTestId("nav-board").click();
  await expect(held2.getByTestId("board-xp-Held1")).toHaveText("20 XP");
  await expect(held2.getByTestId("board-Held2")).toBeVisible();
  await expect(held2.getByTestId("board-Held3")).toBeVisible();
  await expect(held2.getByTestId("board-Held4")).toBeVisible();
  await held2.screenshot({ path: `${SHOTS}/w4-bestenliste.png` });

  await page.bringToFront();
  await page.getByTestId("nav-character").click();
  await page.getByTestId("nav-capture").click();
  await page.evaluate(() => {
    const box = { fps: "" };
    (window as unknown as { __levelFps?: { fps: string } }).__levelFps = box;
    const obs = new MutationObserver((records) => {
      for (const record of records) {
        const node = record.target;
        if (node instanceof HTMLElement && node.dataset.fps) {
          box.fps = node.dataset.fps;
        }
      }
    });
    obs.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["data-fps"] });
  });
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("5");
  await page.getByTestId("done").click();
  await finishReward(page);
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("chip-level")).toHaveText("2");
  await page.waitForFunction(
    () => (window as unknown as { __levelFps?: { fps: string } }).__levelFps?.fps,
    null,
    { timeout: 8_000 },
  );
  const fpsText = await page.evaluate(() => (window as unknown as { __levelFps: { fps: string } }).__levelFps.fps);
  const fps = Number(fpsText);
  expect(fps).toBeGreaterThanOrEqual(55);
  writeFileSync(`${SHOTS}/w4-fps.txt`, `${fps}\n`);

  await page.getByTestId("top-menu").click();
  await page.getByTestId("menu-profile").click();
  const renew = page.getByTestId("renew-code");
  await expect(renew).toBeEnabled();
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/v1/admin/rotate", async (route) => {
    await gate;
    await route.continue();
  });
  await renew.click();
  await expect(renew).toBeDisabled();
  release();
  await expect(renew).toBeEnabled({ timeout: 15_000 });
  await held2.reload();
  await passHero(held2);
  await expectSync(held2, "Neuen Familien-Code scannen", 15_000);
  await context.close();
});

test("the same device and person joins twice", async ({ request }) => {
  const device = "00000000000000000000000011";
  const first = await request.post("/v1/join", {
    headers: { authorization: `Bearer ${familyToken}` },
    data: { deviceId: device, personId: "Held1" },
  });
  const second = await request.post("/v1/join", {
    headers: { authorization: `Bearer ${familyToken}` },
    data: { deviceId: device, personId: "Held1" },
  });
  expect(first.status()).toBe(200);
  expect(second.status()).toBe(200);
});

test("the same device cannot join as another person", async ({ request }) => {
  const device = "00000000000000000000000012";
  const first = await request.post("/v1/join", {
    headers: { authorization: `Bearer ${familyToken}` },
    data: { deviceId: device, personId: "Held3" },
  });
  const second = await request.post("/v1/join", {
    headers: { authorization: `Bearer ${familyToken}` },
    data: { deviceId: device, personId: "Held2" },
  });
  expect(first.status()).toBe(200);
  expect(second.status()).toBe(409);
});

test("a fifth device is rejected", async ({ request }) => {
  for (let index = 1; index <= 4; index += 1) {
    const joined = await request.post("/v1/join", {
      headers: { authorization: `Bearer ${familyToken}` },
      data: { deviceId: `0000000000000000000000002${index}`, personId: "Held4" },
    });
    expect(joined.status()).toBe(200);
  }
  const fifth = await request.post("/v1/join", {
    headers: { authorization: `Bearer ${familyToken}` },
    data: { deviceId: "00000000000000000000000025", personId: "Held4" },
  });
  expect(fifth.status()).toBe(409);
});
