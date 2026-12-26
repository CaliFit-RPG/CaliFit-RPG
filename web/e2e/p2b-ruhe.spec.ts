import { mkdirSync } from "node:fs";
import type { APIRequestContext, Page } from "@playwright/test";
import { idleGoldAmount } from "../src/game/idle";
import { payout } from "../src/game/hero";
import { expectSync } from "./abgleich";
import { authHeader, deviceId, familyToken, resetFamilyDb } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const HEIGHTS = [915, 892] as const;
const START = new Date("2026-11-29T08:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("a fresh hero wins stage 1 and a morning bag pays the capped hours", async ({ page }) => {
  test.setTimeout(180_000);
  await page.clock.install({ time: START });
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await page.clock.setSystemTime(START);
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await page.getByTestId("nav-quests").click();
    await expect(page.getByTestId("mission-pouch")).toHaveAttribute("data-state", "asleep");
    await expect(page.getByTestId("mission-pouch-lock")).toBeVisible();
    await expect(page.getByTestId("mission-flag-sleep")).toBeVisible();
    await expect(page.getByTestId("mission-flag-hero")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/p2b-grau-412x${height}.png`, animations: "disabled" });

    await hooks(page, 40, null);
    await page.getByTestId("mission-go").click();
    await pumpUntil(page, () => page.getByTestId("mission-banner").isVisible());
    await expect(page.getByTestId("mission-banner")).toHaveText("GESCHAFFT!");
    await page.screenshot({ path: `${SHOTS}/p2b-frisch-sieg-412x${height}.png`, animations: "disabled" });
    const winGold = payout(1, true, 9, false).gold;
    await expect(page.getByTestId("mission-plus")).toContainText(`+${winGold}`);
    await page.getByTestId("mission-done").click();
    await expect(page.getByTestId("mission-go")).toBeVisible();

    const wonAt = await latestCreatedAt(page, "MissionCompleted");
    const plus10 = wonAt + 10 * HOUR;
    await page.clock.setSystemTime(plus10);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    const small = idleGoldAmount(1, 10);
    const pouch = page.getByTestId("mission-pouch");
    await expect(pouch).toHaveAttribute("data-state", "ready");
    await expect(pouch).toHaveAttribute("data-size", "1");
    await expect(pouch).toContainText(`+${small}`);
    await page.screenshot({ path: `${SHOTS}/p2b-klein-412x${height}.png`, animations: "disabled" });
    await pouch.click();
    await expect(page.getByTestId("mission-pouch")).toHaveCount(0);
    await page.clock.fastForward(1_200);
    await expect(page.getByTestId("mission-gold")).toContainText(String(winGold + small));
    await page.screenshot({ path: `${SHOTS}/p2b-gesammelt-412x${height}.png`, animations: "disabled" });

    await page.clock.setSystemTime(plus10 + 8 * DAY);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    const full = idleGoldAmount(1, 168);
    await expect(page.getByTestId("mission-pouch")).toHaveAttribute("data-size", "3");
    await expect(page.getByTestId("mission-pouch")).toContainText(`+${full}`);
    await page.screenshot({ path: `${SHOTS}/p2b-voll-412x${height}.png`, animations: "disabled" });
  }
});

test("an offline bag is sent once when the network returns", async ({ page, request }) => {
  test.setTimeout(180_000);
  await page.clock.install({ time: START });
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    resetFamilyDb();
    await page.clock.setSystemTime(START);
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await page.getByTestId("nav-quests").click();
    await hooks(page, 40, null);
    await page.getByTestId("mission-go").click();
    await pumpUntil(page, () => page.getByTestId("mission-banner").isVisible());
    await page.getByTestId("mission-done").click();
    await expect(page.getByTestId("mission-go")).toBeVisible();
    await joinHeld1(page, request);
    await expectSync(page, "synchron", 20_000);
    await expect.poll(async () => serverTypes(request), { timeout: 20_000 }).toContain("MissionCompleted");

    let posts = 0;
    let counting = false;
    const onRequest = (req: { method: () => string; url: () => string; postData: () => string | null }) => {
      if (!counting) {
        return;
      }
      if (req.method() === "POST" && req.url().includes("/v1/events") && (req.postData() ?? "").includes("IdleCollected")) {
        posts += 1;
      }
    };
    page.on("request", onRequest);
    await page.context().setOffline(true);
    const wonAt = await latestCreatedAt(page, "MissionCompleted");
    await page.clock.setSystemTime(wonAt + 10 * HOUR);
    await page.reload();
    await passHero(page);
    await page.getByTestId("nav-quests").click();
    await expect(page.getByTestId("mission-pouch")).toContainText(`+${idleGoldAmount(1, 10)}`);
    await page.getByTestId("mission-pouch").click();
    await expectSync(page, "offline, 1 ungesendet");
    counting = true;
    await page.context().setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expectSync(page, "synchron", 20_000);
    expect(posts).toBe(1);
    const types = await serverTypes(request);
    expect(types.filter((type) => type === "IdleCollected")).toEqual(["IdleCollected"]);
    page.off("request", onRequest);
  }
});

async function latestCreatedAt(page: Page, type: string): Promise<number> {
  const iso = await page.evaluate((wanted) => {
    return new Promise<string>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const get = db.transaction("events").objectStore("events").getAll();
        get.onerror = () => reject(get.error ?? new Error("read"));
        get.onsuccess = () => {
          db.close();
          let best = "";
          for (const row of get.result as { body: string }[]) {
            const event = JSON.parse(row.body) as { type?: string; createdAt?: string };
            if (event.type === wanted && event.createdAt && event.createdAt > best) {
              best = event.createdAt;
            }
          }
          ok(best);
        };
      };
    });
  }, type);
  return Date.parse(iso);
}

async function pumpUntil(page: Page, done: () => Promise<boolean>): Promise<void> {
  await expect.poll(async () => {
    if (await done()) {
      return true;
    }
    await page.clock.fastForward(200);
    return done();
  }, { timeout: 30_000 }).toBe(true);
}

async function hooks(page: Page, scale: number, stage: number | null): Promise<void> {
  await page.evaluate(
    ({ nextScale, nextStage }) => {
      const host = window as unknown as Record<string, number | undefined>;
      host.__califitFightScale = nextScale;
      host.__califitFightSeed = 1;
      if (nextStage === null) {
        delete host.__califitStage;
      } else {
        host.__califitStage = nextStage;
      }
    },
    { nextScale: scale, nextStage: stage },
  );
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

async function joinHeld1(page: Page, request: APIRequestContext): Promise<void> {
  const joined = await request.post("/v1/join", {
    data: { deviceId: await deviceId(page), personId: "Held1" },
    headers: authHeader(familyToken),
  });
  expect(joined.status()).toBe(200);
  await page.evaluate(putFamilyToken, familyToken);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}

async function serverTypes(request: APIRequestContext): Promise<string[]> {
  const response = await request.get("/v1/events?since=0&limit=1000", { headers: authHeader(familyToken) });
  if (response.status() !== 200) {
    return [];
  }
  const body = (await response.json()) as { events: { type: string }[] };
  return body.events.map((event) => event.type);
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
      tx.onerror = () => reject(tx.error ?? new Error("token"));
    };
  });
}
