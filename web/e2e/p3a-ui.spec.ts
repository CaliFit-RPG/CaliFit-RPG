import { finishReward } from "./finish-reward";
import { passHero } from "./pass-hero";
import { mkdirSync } from "node:fs";
import { expect, test } from "./pixel8-fixture";
import { showAbgleich } from "./abgleich";
import { authHeader, deviceId, familyToken, resetFamilyDb } from "./family-helpers";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

async function held1(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

test("the band follows the page, including menu pages and back", async ({ page }) => {
  await held1(page);
  await expect(page.getByTestId("nav-character")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-capture")).not.toHaveAttribute("aria-current", "page");

  await page.getByTestId("nav-gear").click();
  await expect(page.getByTestId("nav-gear")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-character")).not.toHaveAttribute("aria-current", "page");

  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("nav-quests")).toHaveAttribute("aria-current", "page");

  await page.getByTestId("nav-capture").click();
  await expect(page.getByTestId("nav-capture")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-quests")).not.toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("tile-JOG")).toHaveAttribute("aria-label", "Joggen");
  await expect(page.getByTestId("tile-PUSHUP")).toHaveAttribute("aria-label", "Liegestütz");
  await expect(page.getByTestId("tile-PUSHUP").locator(".tile-caption")).toHaveText("Liegestütz");
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("nav-character")).toHaveAttribute("aria-current", "page");

  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("nav-board")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-back")).toHaveCount(0);
  for (const id of ["nav-capture", "nav-character", "nav-gear", "nav-quests"]) {
    await expect(page.getByTestId(id)).not.toHaveAttribute("aria-current", "page");
  }
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("nav-quests")).toHaveAttribute("aria-current", "page");
});

test("the home screen has no sync text and the dot follows the failure", async ({ page, request }) => {
  resetFamilyDb();
  await held1(page);
  await expect(page.getByTestId("sync-status")).toHaveCount(0);
  await expect(page.locator(".header")).not.toContainText("synchron");
  await expect(page.locator(".header")).not.toContainText("ungesendet");
  await expect(page.getByTestId("sync-warn")).toHaveCount(0);

  const joined = await request.post("/v1/join", {
    data: { deviceId: await deviceId(page), personId: "Held1" },
    headers: authHeader(familyToken),
  });
  expect(joined.status()).toBe(200);
  await page.evaluate(putFamilyToken, familyToken);
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, undefined, { timeout: 20_000 });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(async () => {
    const response = await request.get("/v1/events?since=0&limit=1000", { headers: authHeader(familyToken) });
    const body = (await response.json()) as { events: unknown[] };
    return body.events.length;
  }, { timeout: 20_000 }).toBe(1);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-SQUAT").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);
  await expect(page.getByTestId("sync-warn")).toHaveCount(0);
  await showAbgleich(page);
  await expect(page.getByTestId("sync-status")).toHaveText("offline, 1 ungesendet");
  await expect(page.getByTestId("sync-unsent")).toHaveText("1 ungesendeter Eintrag");
  await expect(page.getByTestId("sync-now")).toBeVisible();

  await page.route("**/v1/events**", async (route) => {
    await route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
  });
  await page.context().setOffline(false);
  await page.getByTestId("sync-now").click();
  await expect(page.getByTestId("sync-status")).toHaveText("Fehler", { timeout: 15_000 });
  await page.getByTestId("nav-character").click();
  await expect(page.getByTestId("sync-status")).toHaveCount(0);
  await expect(page.getByTestId("sync-warn")).toBeVisible();
});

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
      tx.onerror = () => reject(tx.error ?? new Error("token"));
    };
  });
}

test("gold screenshots of the sheet and the capture tiles", async ({ page }) => {
  await held1(page);
  await page.getByTestId("nav-capture").click();
  await page.getByTestId("tile-PUSHUP").click();
  await page.getByTestId("amount").fill("10");
  await page.getByTestId("done").click();
  await finishReward(page);
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("xp-next")).toHaveText("20 / 29 XP");
  await expect(page.getByTestId("stat-life")).toHaveAttribute("aria-label", "Leben 60");
  await page.getByTestId("attr-STR").click();
  await expect(page.getByRole("dialog", { name: "Werte" })).toBeFocused();
  await expect(page.getByTestId("stat-days")).toHaveAttribute("aria-label", "Trainingstage 1");
  await expect(page.getByTestId("xp-value")).toHaveText("20 XP");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("week-chart-slot")).toBeVisible();
  await expect(page.getByTestId("join-qr")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/p3a-charakter-412x915.png` });
  await page.getByTestId("attr-STR").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/p3a-bogen-412x915.png` });
  await page.getByTestId("nav-capture").click();
  await page.screenshot({ path: `${SHOTS}/p3a-erfassen-412x915.png` });

  await page.setViewportSize({ width: 448, height: 998 });
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("xp-next")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/p3a-charakter-448x998.png` });
  await page.getByTestId("attr-STR").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/p3a-bogen-448x998.png` });
  await page.getByTestId("nav-capture").click();
  await page.screenshot({ path: `${SHOTS}/p3a-erfassen-448x998.png` });
});
