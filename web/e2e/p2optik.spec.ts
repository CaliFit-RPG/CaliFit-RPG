import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { SCENE_LAYERS } from "../src/ui/area-scene";
import { missionEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const HEIGHTS = [915, 892] as const;
const DEVICE = "01ADMNADMNADMNADMNADMNADMN";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("theme tiles and fights show forest, coast and mountains", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/gebiet-kacheln.html");
  await expect(page.getByTestId("kachel-1-ground")).toBeVisible();
  for (const area of [1, 2, 3]) {
    await page.getByTestId(`karte-${area}`).screenshot({ path: `${SHOTS}/p2optik-karte-${area}.png` });
    for (const layer of SCENE_LAYERS) {
      await page.getByTestId(`kachel-${area}-${layer}`).screenshot({ path: `${SHOTS}/p2optik-kachel-${area}-${layer}.png` });
    }
  }

  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await seedWins(page, 40);
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await page.emulateMedia({ reducedMotion: height === 892 ? "reduce" : "no-preference" });
    if (height !== 915) {
      await page.reload();
      await passHero(page);
    }
    await page.getByTestId("nav-quests").click();
    await page.getByTestId("area-open").click();
    await expect(page.getByTestId("area-1").locator("svg")).toHaveAttribute("data-theme", "wald");
    await expect(page.getByTestId("area-2").locator("svg")).toHaveAttribute("data-theme", "kueste");
    await expect(page.getByTestId("area-3").locator("svg")).toHaveAttribute("data-theme", "gebirge");
    await expect(page.getByTestId("area-1").locator("svg")).not.toHaveAttribute("data-theme", "wiese");
    await page.screenshot({ path: `${SHOTS}/p2optik-karte-412x${height}.png`, animations: "disabled" });
    if (height === 892) {
      await page.getByTestId("area-close").click();
      await holdFight(page, 1);
      await expect(page.getByTestId("mission-stage")).toHaveAttribute("data-area", "1");
      await expect(page.locator(".mission-runner")).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/p2optik-kampf-1-412x892.png`, animations: "disabled" });
      await leaveFight(page);
      continue;
    }
    for (const area of [1, 2, 3]) {
      await page.getByTestId(`area-${area}`).click();
      await page.screenshot({ path: `${SHOTS}/p2optik-kopf-${area}-412x${height}.png`, animations: "disabled" });
      await page.getByTestId("mission-pick-back").click();
    }
    await page.getByTestId("area-close").click();
    for (const [area, stage] of [[1, 1], [2, 21], [3, 41]] as const) {
      await holdFight(page, stage);
      await expect(page.getByTestId("mission-stage")).toHaveAttribute("data-area", String(area));
      await expect(page.locator(".mission-runner")).toBeVisible();
      await expect(page.getByTestId("mission-foe")).toBeVisible();
      const foe = await page.getByTestId("mission-foe").boundingBox();
      const hero = await page.locator(".mission-runner").boundingBox();
      expect(foe && hero && foe.x > (hero.x ?? 0)).toBe(true);
      await page.screenshot({ path: `${SHOTS}/p2optik-kampf-${area}-412x${height}.png`, animations: "disabled" });
      await leaveFight(page);
    }
  }
});

async function holdFight(page: Page, stage: number): Promise<void> {
  await page.evaluate((next) => {
    const host = window as unknown as Record<string, number>;
    host.__califitStage = next;
    host.__califitFightScale = 4;
    host.__califitFightSeed = 1;
    host.__califitFightHold = 0;
  }, stage);
  await page.getByTestId("mission-go").click();
  await page.waitForFunction(() => {
    const foe = document.querySelector("[data-testid='mission-foe']");
    if (!(foe instanceof HTMLElement)) {
      return false;
    }
    const box = foe.getBoundingClientRect();
    if (box.x > 170 && box.x < 300) {
      (window as unknown as { __califitFightHold: number }).__califitFightHold = 1;
      return true;
    }
    return false;
  }, undefined, { timeout: 20_000 });
}

async function leaveFight(page: Page): Promise<void> {
  await page.waitForFunction(() => (history.state as { califitMission?: number } | null)?.califitMission === 1);
  await page.goBack();
  await expect(page.getByTestId("mission-go")).toBeVisible();
}

async function seedWins(page: Page, won: number): Promise<void> {
  const rows = [];
  for (let stage = 1; stage <= won; stage += 1) {
    const event = missionEvent({
      personId: "Held1",
      deviceId: DEVICE,
      nowMs: Date.parse("2026-11-01T08:00:00Z") + stage * 1000,
      stage,
      won: true,
      durationS: 40,
      goldDelta: 10,
      keyUsed: false,
    });
    rows.push({ id: event.id, body: canonicalEventJson(event) });
  }
  await page.evaluate((stored) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["events", "meta"], "readwrite");
        tx.objectStore("meta").put("Held1", "personId");
        for (const row of stored) {
          tx.objectStore("events").put(row);
        }
        tx.oncomplete = () => {
          db.close();
          ok();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, rows);
  await page.reload();
  await passHero(page);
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
