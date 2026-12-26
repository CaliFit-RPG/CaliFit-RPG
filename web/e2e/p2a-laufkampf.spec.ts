import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, today } from "../src/engine";
import { goldLoss, payout } from "../src/game/hero";
import { exerciseEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const HEIGHTS = [915, 892] as const;
const DEVICE = "01ADMNADMNADMNADMNADMNADMN";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("a child starts a run, wins a chest, or retries a loss", async ({ page }) => {
  test.setTimeout(180_000);
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await page.emulateMedia({ reducedMotion: height === 892 ? "reduce" : "no-preference" });
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await seedDays(page);
    await page.getByTestId("nav-quests").click();
    await expect(page.getByTestId("mission-go")).toBeVisible();
    const stage = Number(await page.getByTestId("mission-level").innerText());
    const before = await eventCount(page);
    await expect(page.getByTestId("mission-gold")).toContainText("0");
    await expect(page.getByTestId("mission-keys")).toContainText("3");
    await page.screenshot({ path: `${SHOTS}/p2a-missionen-412x${height}.png`, animations: "disabled" });

    await hooks(page, 1, null);
    await page.evaluate(() => {
      (window as unknown as Record<string, number>).__califitManual = 1;
    });
    await page.getByTestId("mission-go").click();
    const stageView = page.getByTestId("mission-stage");
    await expect(stageView).toHaveAttribute("data-phase", "run");
    if (height === 892) {
      await expect(page.locator(".mission-runner.hop")).toHaveCount(0);
    } else {
      await expect(page.locator(".mission-runner.hop")).toHaveCount(1);
    }
    await page.screenshot({ path: `${SHOTS}/p2a-lauf-412x${height}.png`, animations: "disabled" });
    const skill = await page.getByTestId("skill-1").boundingBox();
    expect(skill?.width ?? 0).toBeGreaterThanOrEqual(64);
    expect(skill?.height ?? 0).toBeGreaterThanOrEqual(64);
    await expect(page.getByTestId("auto-toggle")).toHaveCount(0);
    await page.getByTestId("skill-1").click();
    await expect(page.getByTestId("skill-1")).toBeDisabled();
    await page.getByTestId("skill-2").click();
    await expect(page.getByTestId("skill-2")).toBeDisabled();
    await page.goBack();
    await expect(page.getByTestId("mission-go")).toBeVisible();
    await expect(page.getByTestId("mission-gold")).toContainText("0");
    await expect(page.getByTestId("mission-level")).toHaveText(String(stage));
    expect(await eventCount(page)).toBe(before + 1);

    await page.evaluate(() => {
      const hits: number[] = [];
      const host = window as unknown as { __long?: number[] };
      host.__long = hits;
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          hits.push(entry.duration);
        }
      });
      observer.observe({ entryTypes: ["longtask"] });
    });
    await page.evaluate(() => {
      delete (window as unknown as Record<string, number>).__califitManual;
    });
    await hooks(page, 40, null);
    await page.getByTestId("mission-go").click();
    await expect(page.getByTestId("mission-hit").last()).toBeVisible();
    // Scale 40 spielt den Kampf während eines Screenshots zu Ende. Der Boss zählt,
    // solange er steht; sonst ist der schon gezeigte Sieg der gültige Endzustand.
    const boss = page.locator("[data-boss='1']");
    const banner = page.getByTestId("mission-banner");
    await expect(boss.or(banner.filter({ hasText: "GESCHAFFT!" }))).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/p2a-kampf-412x${height}.png` });
    await page.screenshot({ path: `${SHOTS}/p2a-anfuehrer-412x${height}.png` });
    await expect(banner).toHaveText("GESCHAFFT!");
    if (height === 892) {
      await expect(page.getByTestId("mission-hit")).toHaveCount(0);
      await page.screenshot({ path: `${SHOTS}/p2b-sieg-reduced-nachher.png`, animations: "disabled" });
    }
    const pay = payout(stage, true, 9, true);
    await expect(page.getByTestId("mission-plus")).toContainText(`+${pay.gold - pay.chest}`);
    await expect(page.getByTestId("mission-chest")).toHaveAttribute("data-open", "0");
    await page.screenshot({ path: `${SHOTS}/p2a-sieg-412x${height}.png`, animations: "disabled" });
    const longs = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
    expect(longs.filter((value) => value > 50)).toEqual([]);
    await page.getByTestId("mission-chest").click();
    await expect(page.getByTestId("mission-chest")).toHaveAttribute("data-open", "1");
    await expect(page.getByTestId("mission-plus")).toContainText(`+${pay.gold}`);
    await page.screenshot({ path: `${SHOTS}/p2a-truhe-412x${height}.png`, animations: "disabled" });
    await page.getByTestId("mission-done").click();
    await expect(page.getByTestId("mission-level")).toHaveText(String(stage + 1));
    await expect(page.getByTestId("mission-gold")).toContainText(String(pay.gold));
    await expect(page.getByTestId("mission-keys")).toContainText("2");

    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await seedPushup(page);
    await page.getByTestId("nav-quests").click();
    await expect(page.getByTestId("mission-keys")).toContainText("1");
    await hooks(page, 40, 8);
    await page.getByTestId("mission-go").click();
    await expect(page.getByTestId("mission-banner")).toHaveText("FAST!");
    if (height === 892) {
      await expect(page.getByTestId("mission-hit")).toHaveCount(0);
      await page.screenshot({ path: `${SHOTS}/p2b-niederlage-reduced-nachher.png`, animations: "disabled" });
    }
    await expect(page.getByTestId("mission-chest")).toHaveCount(0);
    await expect(page.getByTestId("mission-plus")).toContainText(`+${goldLoss(8, 1)}`);
    await page.screenshot({ path: `${SHOTS}/p2a-niederlage-412x${height}.png`, animations: "disabled" });
    await page.getByTestId("mission-back").click();
    await expect(page.getByTestId("mission-go")).toBeVisible();
    await expect(page.getByTestId("mission-keys")).toContainText("1");
    await expect(page.getByTestId("mission-gold")).toContainText(String(goldLoss(8, 1)));
    await expect(page.getByTestId("mission-level")).toHaveText("1");
  }
});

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

async function seedDays(page: Page): Promise<void> {
  const plan = [
    ["PUSHUP", 40],
    ["SQUAT", 40],
    ["SITUP", 40],
    ["PLANK", 60],
    ["JOG", 600],
  ] as const;
  const rows = ["2026-11-20", "2026-11-21", "2026-11-22"].flatMap((day) =>
    plan.map(([exercise, amount]) => {
      const event = exerciseEvent({
        personId: "Held1",
        deviceId: DEVICE,
        exercise,
        amount,
        localDate: day,
        nowMs: Date.parse(`${day}T08:00:00Z`) + amount,
      });
      return { id: event.id, body: canonicalEventJson(event) };
    }),
  );
  await writeEvents(page, rows);
}

async function seedPushup(page: Page): Promise<void> {
  const day = today({ now: () => Date.now() });
  const event = exerciseEvent({
    personId: "Held1",
    deviceId: DEVICE,
    exercise: "PUSHUP",
    amount: 10,
    localDate: day,
    nowMs: Date.parse(`${day}T08:00:00Z`),
  });
  await writeEvents(page, [{ id: event.id, body: canonicalEventJson(event) }]);
}

async function writeEvents(page: Page, rows: { id: string; body: string }[]): Promise<void> {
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

async function eventCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((ok, reject) => {
        const request = indexedDB.open("califit", 4);
        request.onerror = () => reject(request.error ?? new Error("open"));
        request.onsuccess = () => {
          const db = request.result;
          const count = db.transaction("events").objectStore("events").count();
          count.onsuccess = () => {
            db.close();
            ok(count.result);
          };
          count.onerror = () => reject(count.error ?? new Error("count"));
        };
      }),
  );
}
