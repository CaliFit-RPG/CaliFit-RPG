import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, newUlid } from "../src/engine";
import { missionEvent } from "../src/ui/journal";
import { expectSync } from "./abgleich";
import { authHeader, deviceId, familyToken, resetFamilyDb } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const WEAPON = newUlid(1_700_000_000_000);
const SHIELD = newUlid(1_700_000_000_001);
const GLOVES = newUlid(1_700_000_000_002);

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("gear equips onto the figure and the fight, then syncs offline", async ({ page, request }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  const mine = await deviceId(page);
  await seedWelcome(page, mine);
  await page.reload();
  await passHero(page);

  const bare = await readLife(page);
  await leaveFight(page);
  await page.getByTestId("nav-gear").click();
  await expect(page.getByRole("heading", { name: "Ausrüstung" })).toBeVisible();
  await page.getByTestId(`gear-item-${WEAPON}`).click();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await page.getByTestId(`gear-item-${SHIELD}`).click();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByTestId("gear-figure").locator("[data-gear='waffe']")).toBeVisible();
  await expect(page.getByTestId("gear-slot-nebenhand").locator("[data-gear='schild']")).toBeVisible();
  await expect(page.getByTestId(`gear-item-${GLOVES}`).locator(".gear-moon")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/p2ausruestung-412x915.png`, animations: "disabled" });

  const geared = await readLife(page);
  expect(geared).toBeGreaterThan(bare);
  await expect(page.locator(".mission-runner [data-gear='waffe']")).toBeVisible();
  await leaveFight(page);

  await page.setViewportSize({ width: 412, height: 892 });
  await page.getByTestId("nav-gear").click();
  await expect(page.getByTestId("gear-figure").locator("[data-gear='waffe']")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/p2ausruestung-412x892.png`, animations: "disabled" });

  resetFamilyDb();
  await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, undefined, { timeout: 20_000 });
  const joined = await request.post("/v1/join", {
    data: { deviceId: mine, personId: "Held1" },
    headers: authHeader(familyToken),
  });
  expect(joined.status()).toBe(200);
  await page.evaluate(putFamilyToken, familyToken);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectSync(page, "synchron", 20_000);
  await page.context().setOffline(true);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await page.getByTestId(`gear-item-${GLOVES}`).click();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByTestId("gear-slot-handschuhe").locator("[data-gear='handschuhe']")).toBeVisible();
  await expectSync(page, "offline, 1 ungesendet");
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expectSync(page, "synchron", 20_000);
  const stored = await request.get("/v1/events?since=0&limit=1000", { headers: authHeader(familyToken) });
  const body = (await stored.json()) as { events: { type?: string; payload?: { itemId?: string } }[] };
  expect(body.events.some((event) => event.type === "ItemEquipped" && event.payload?.itemId === GLOVES)).toBe(true);
});

test("the band stays on screen and the bag can be reached", async ({ page }) => {
  test.setTimeout(120_000);
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await expect(page.getByTestId("gear-bag")).toBeVisible();
  await page.getByTestId("gear-welcome-open").click();
  await page.getByTestId("gear-chest-ok").click();
  await expect(page.locator(".gear-tile").first()).toBeVisible();
  const drawn = await page.getByTestId("gear-figure").innerHTML();
  for (const size of [
    { width: 412, height: 915 },
    { width: 412, height: 892 },
    { width: 360, height: 640 },
    { width: 915, height: 412 },
    { width: 740, height: 360 },
  ] as const) {
    await page.setViewportSize(size);
    const beforeScroll = await page.evaluate(measureGear);
    console.log(`gear ${size.width}x${size.height} ${JSON.stringify(beforeScroll)}`);
    expect(beforeScroll.overflow, JSON.stringify(beforeScroll)).toBeLessThanOrEqual(1);
    expect(beforeScroll.band, JSON.stringify(beforeScroll)).not.toBeNull();
    expect(beforeScroll.band!.top).toBeGreaterThanOrEqual(-0.5);
    expect(beforeScroll.band!.bottom).toBeLessThanOrEqual(size.height + 0.5);
    expect(beforeScroll.band!.height).toBeGreaterThanOrEqual(48);
    expect(beforeScroll.slots.length).toBe(10);
    for (const slot of beforeScroll.slots) {
      const floor = size.height >= 892 ? 72 : 56;
      expect(slot.w).toBeGreaterThanOrEqual(floor - 0.5);
      expect(slot.h).toBeGreaterThanOrEqual(floor - 0.5);
      if (size.height >= 892) {
        expect(Math.abs(slot.w - 72)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(slot.h - 72)).toBeLessThanOrEqual(0.5);
      }
    }
    for (const tile of beforeScroll.tiles) {
      expect(tile.w).toBeGreaterThanOrEqual(48);
      expect(tile.h).toBeGreaterThanOrEqual(48);
    }
    expect(beforeScroll.figure, JSON.stringify(beforeScroll)).not.toBeNull();
    if (size.height >= 892) {
      expect(Math.abs(beforeScroll.figure!.w - 133)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(beforeScroll.figure!.h - 200)).toBeLessThanOrEqual(0.5);
      expect(beforeScroll.bag!.bottom).toBeLessThanOrEqual(beforeScroll.band!.top + 0.5);
    }
    await page.getByTestId("gear-bag").scrollIntoViewIfNeeded();
    const reached = await page.evaluate(measureGear);
    expect(reached.bag, JSON.stringify(reached)).not.toBeNull();
    expect(reached.bag!.top).toBeGreaterThanOrEqual(reached.screenTop - 1);
    expect(reached.bag!.bottom).toBeLessThanOrEqual(reached.screenBottom + 1);
    expect(reached.bag!.left).toBeGreaterThanOrEqual(-0.5);
    expect(reached.bag!.right).toBeLessThanOrEqual(size.width + 0.5);
    expect(await page.getByTestId("gear-figure").innerHTML()).toBe(drawn);
    if (size.height < 892) {
      await page.screenshot({ path: `${SHOTS}/p4-fenster-${size.width}x${size.height}.png`, animations: "disabled" });
    }
  }
});

function measureGear(): {
  overflow: number;
  band: { top: number; bottom: number; height: number } | null;
  bag: { top: number; bottom: number; left: number; right: number } | null;
  figure: { w: number; h: number } | null;
  slots: { w: number; h: number }[];
  tiles: { w: number; h: number }[];
  screenTop: number;
  screenBottom: number;
} {
  const bandRect = document.querySelector(".band-wrap")?.getBoundingClientRect();
  const bagRect = document.querySelector("[data-testid=gear-bag]")?.getBoundingClientRect();
  const figureRect = document.querySelector("[data-testid=gear-figure]")?.getBoundingClientRect();
  const screen = document.querySelector(".gear-screen");
  const screenRect = screen?.getBoundingClientRect();
  return {
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    band: bandRect ? { top: bandRect.top, bottom: bandRect.bottom, height: bandRect.height } : null,
    bag: bagRect ? { top: bagRect.top, bottom: bagRect.bottom, left: bagRect.left, right: bagRect.right } : null,
    figure: figureRect ? { w: figureRect.width, h: figureRect.height } : null,
    slots: [...document.querySelectorAll(".gear-slot")].map((node) => {
      const rect = node.getBoundingClientRect();
      return { w: rect.width, h: rect.height };
    }),
    tiles: [...document.querySelectorAll(".gear-tile")].map((node) => {
      const rect = node.getBoundingClientRect();
      return { w: rect.width, h: rect.height };
    }),
    screenTop: screenRect?.top ?? 0,
    screenBottom: (screenRect?.top ?? 0) + (screen?.clientHeight ?? 0),
  };
}

async function readLife(page: Page): Promise<number> {
  await page.getByTestId("nav-quests").click();
  await page.evaluate(() => {
    const host = window as unknown as Record<string, number>;
    host.__califitFightSeed = 1;
    host.__califitFightScale = 1;
  });
  await page.getByTestId("mission-go").click();
  await expect(page.locator(".mission-hp")).toHaveAttribute("data-maxhp", /\d/);
  return Number(await page.locator(".mission-hp").getAttribute("data-maxhp"));
}

async function leaveFight(page: Page): Promise<void> {
  await page.waitForFunction(() => (history.state as { califitMission?: number } | null)?.califitMission === 1);
  await page.goBack();
  await expect(page.getByTestId("mission-go")).toBeVisible();
}

async function seedWelcome(page: Page, mine: string): Promise<void> {
  const event = missionEvent({
    personId: "Held1",
    deviceId: mine,
    nowMs: Date.parse("2026-11-21T08:00:00Z"),
    stage: 1,
    won: true,
    durationS: 1,
    goldDelta: 0,
    keyUsed: false,
    missionId: "welcome",
    loot: [
      { itemId: WEAPON, slot: "waffe", ilvl: 1, quality: 0, bonus: { dmg: 20 } },
      { itemId: SHIELD, slot: "schild", ilvl: 1, quality: 0, bonus: { life: 20 } },
      { itemId: GLOVES, slot: "handschuhe", ilvl: 1, quality: 0, bonus: { dmg: 10 } },
    ],
  });
  const row = { id: event.id, body: canonicalEventJson(event) };
  await page.evaluate((stored) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        tx.objectStore("events").put(stored);
        tx.oncomplete = () => {
          db.close();
          ok();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, row);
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
