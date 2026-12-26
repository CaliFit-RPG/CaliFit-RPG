import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, type GameEvent } from "../src/engine";
import { missionEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("the skills tab sits in the bar and the mission row has no text button", async ({ page }) => {
  test.setTimeout(120_000);
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  for (const size of [
    { width: 412, height: 915 },
    { width: 412, height: 892 },
    { width: 360, height: 640 },
  ] as const) {
    await page.setViewportSize(size);
    await page.getByTestId("nav-quests").click();
    const tab = page.getByTestId("nav-skills");
    const box = await tab.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(48);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
    const arts = await page.locator(".band-art").evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        return { width: Number.parseFloat(style.width), height: Number.parseFloat(style.height), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      }),
    );
    expect(arts).toHaveLength(6);
    for (const art of arts) {
      expect(Math.abs(art.width - 46)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(art.height - 46)).toBeLessThanOrEqual(0.5);
    }
    for (let index = 0; index < arts.length; index += 1) {
      for (let other = index + 1; other < arts.length; other += 1) {
        const a = arts[index];
        const b = arts[other];
        const apart = a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
        expect(apart).toBe(true);
      }
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(page.getByTestId("skills-open")).toHaveCount(0);
    const row = await page.evaluate(() => {
      const bar = document.querySelector(".mission-bar");
      const gold = document.querySelector("[data-testid=mission-gold]")?.getBoundingClientRect();
      const keys = document.querySelector("[data-testid=mission-keys]")?.getBoundingClientRect();
      if (bar === null || gold === undefined || keys === undefined) {
        return null;
      }
      return { wrap: bar.scrollHeight - bar.clientHeight, gold: gold.top, keys: keys.top };
    });
    expect(row).not.toBeNull();
    expect(Math.abs((row?.gold ?? 0) - (row?.keys ?? 0))).toBeLessThanOrEqual(1);
    expect(row?.wrap ?? 1).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `${SHOTS}/p4-tab-${size.width}x${size.height}.png`, animations: "disabled" });
  }

  await page.setViewportSize({ width: 412, height: 915 });
  await expect(page.getByTestId("nav-skills-dot")).toHaveCount(0);
  await page.getByTestId("nav-skills").click();
  await expect(page.getByTestId("skill-board")).toBeVisible();
  await expect(page.getByTestId("nav-skills")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("skill-back").click();
  await expect(page.getByTestId("mission-page")).toBeVisible();
  await expect(page.getByTestId("nav-quests")).toHaveAttribute("aria-current", "page");

  const mine = await deviceId(page);
  const start = Date.parse("2026-11-21T08:00:00Z");
  await seedRows(
    page,
    [1, 2, 3].map((stage) =>
      missionEvent({
        personId: "Held1",
        deviceId: mine,
        nowMs: start + stage * 1000,
        stage,
        won: true,
        durationS: 10,
        goldDelta: 150,
        keyUsed: false,
      }),
    ),
  );
  await page.reload();
  await passHero(page);
  await expect(page.getByTestId("nav-skills-dot")).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  for (const dpr of [1, 2, 3]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: dpr, mobile: true });
    await expect(page.getByTestId("nav-skills-dot")).toHaveCSS("border-top-width", "2px");
  }
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2.625, mobile: true });
  await expect(page.getByTestId("nav-skills")).toHaveAttribute("aria-label", "Fähigkeiten, etwas zu tun");
  await page.getByTestId("nav-skills").click();
  await page.getByTestId("skill-card-spurt").click();
  await page.getByTestId("skill-act-spurt").click();
  await page.getByTestId("skill-act-spurt").click();
  await expect(page.getByTestId("skill-slot-2")).toContainText("Spurt");
  await expect(page.getByTestId("nav-skills-dot")).toHaveCount(0);
});

test("a fight covers the tab and leaving it writes no mission", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-quests").click();
  await page.evaluate(() => {
    (window as unknown as Record<string, number>).__califitFightHold = 1;
  });
  const before = await missionCount(page);
  await page.getByTestId("mission-go").click();
  await expect(page.getByTestId("mission-stage")).toBeVisible();
  const covered = await page.evaluate(() => {
    const tab = document.querySelector("[data-testid=nav-skills]");
    const box = tab?.getBoundingClientRect();
    if (box === undefined) {
      return "missing";
    }
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return hit?.closest("[data-testid=nav-skills]") ? "tab" : hit?.closest("[data-testid=mission-stage]") ? "stage" : hit?.tagName ?? "none";
  });
  expect(covered).toBe("stage");
  for (let round = 0; round < 10; round += 1) {
    if (round > 0) {
      await page.getByTestId("nav-quests").click();
      await page.getByTestId("mission-go").click();
      await expect(page.getByTestId("mission-stage")).toBeVisible();
    }
    const count = await missionCount(page);
    await page.evaluate(() => document.querySelector<HTMLButtonElement>("[data-testid=nav-skills]")?.click());
    await page.waitForTimeout(400);
    await expect(page.getByTestId("skill-board"), `round ${round}`).toBeVisible({ timeout: 1_000 });
    await expect(page.getByTestId("mission-go")).toHaveCount(0);
    await expect(page.getByTestId("mission-stage")).toHaveCount(0);
    expect(await missionCount(page), `round ${round}`).toBe(count);
    await page.goBack();
    await expect(page.getByTestId("mission-stage")).toHaveCount(0);
    await expect(page.getByTestId("skill-board")).toBeVisible();
    await page.getByTestId("skill-back").click();
    await expect(page.getByTestId("mission-page")).toBeVisible();
    await expect(page.getByTestId("mission-stage")).toHaveCount(0);
  }
  expect(await missionCount(page)).toBe(before);

  await page.evaluate(() => {
    const host = window as unknown as Record<string, number>;
    host.__califitFightHold = 0;
    host.__califitFightScale = 40;
    host.__califitFightSeed = 1;
  });
  await page.getByTestId("mission-go").click();
  await expect(page.getByTestId("mission-done")).toBeVisible({ timeout: 30_000 });
  const finished = await missionCount(page);
  expect(finished).toBe(before + 1);
  await page.evaluate(() => document.querySelector<HTMLButtonElement>("[data-testid=nav-skills]")?.click());
  await expect(page.getByTestId("skill-board")).toBeVisible();
  expect(await missionCount(page)).toBe(finished);
});

async function missionCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, reject) => {
      const request = indexedDB.open("califit");
      request.onsuccess = () => ok(request.result);
      request.onerror = () => reject(request.error ?? new Error("open"));
    });
    const rows = await new Promise<{ body: string }[]>((ok, reject) => {
      const tx = db.transaction("events", "readonly");
      const req = tx.objectStore("events").getAll();
      req.onsuccess = () => ok(req.result as { body: string }[]);
      req.onerror = () => reject(req.error ?? new Error("read"));
    });
    db.close();
    return rows.filter((row) => row.body.includes('"MissionCompleted"')).length;
  });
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

async function seedRows(page: Page, events: readonly GameEvent[]): Promise<void> {
  const stored = events.map((event) => ({ id: event.id, body: canonicalEventJson(event) }));
  await page.evaluate((rows) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        for (const row of rows) {
          tx.objectStore("events").put(row);
        }
        tx.oncomplete = () => {
          db.close();
          ok();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed"));
      };
    });
  }, stored);
}
