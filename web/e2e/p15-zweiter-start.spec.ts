import type { Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { exerciseEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

/** 412×892 ist dasselbe Hochformat in der Breite; die Karte verlangt die Zahl. */
const SIZES = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;
const DEVICE = "01ADMNADMNADMNADMNADMNADMN";

for (const size of SIZES) {
  const label = `${size.width}×${size.height}`;

  test(`zweiter Start nach Abbruch bewegt den Gegner ${label}`, async ({ page }) => {
    test.setTimeout(90_000);
    await begin(page, size);
    await hooks(page, 2, null);
    await page.getByTestId("mission-go").click();
    await expectFoeMoves(page);
    await page.goBack();
    await expect(page.getByTestId("mission-go")).toBeVisible();
    await page.getByTestId("mission-go").click();
    await expectFoeMoves(page);
  });

  test(`Nochmal nach einer Niederlage bewegt den Gegner ${label}`, async ({ page }) => {
    test.setTimeout(90_000);
    await begin(page, size);
    await hooks(page, 40, 8);
    await page.getByTestId("mission-go").click();
    await expect(page.getByTestId("mission-again")).toBeVisible({ timeout: 20_000 });
    await hooks(page, 2, null);
    await page.getByTestId("mission-again").click();
    await expectFoeMoves(page);
  });

  test(`Los nach Fertig aus der Liste bewegt den Gegner ${label}`, async ({ page }) => {
    test.setTimeout(120_000);
    await begin(page, size);
    await seedDays(page);
    await page.getByTestId("nav-quests").click();
    await page.getByTestId("area-open").click();
    await page.getByTestId("area-1").click();
    await expect(page.getByTestId("mission-list")).toBeVisible();
    await hooks(page, 40, null);
    await page.getByTestId("mission-go").click();
    await expect(page.getByTestId("mission-done")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("mission-done").click();
    await expect(page.getByTestId("mission-list")).toBeVisible();
    await hooks(page, 2, null);
    await page.getByTestId("mission-go").click();
    await expectFoeMoves(page);
  });
}

async function expectFoeMoves(page: Page): Promise<void> {
  const stage = page.getByTestId("mission-stage");
  await expect(stage).toHaveAttribute("data-phase", "run");
  const before = await foeLeft(page);
  expect(before).not.toBeNull();
  await expect
    .poll(async () => {
      const now = await foeLeft(page);
      return now !== null && before !== null && Math.abs(now - before) > 0.5;
    }, { timeout: 2_000 })
    .toBe(true);
}

async function foeLeft(page: Page): Promise<number | null> {
  const foe = page.getByTestId("mission-foe");
  if ((await foe.count()) === 0) {
    return null;
  }
  return foe.evaluate((node) => {
    const match = (node as HTMLElement).style.left.match(/([0-9.]+)/);
    return match ? Number(match[1]) : null;
  });
}

async function begin(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.emulateMedia({ reducedMotion: size.height === 892 ? "reduce" : "no-preference" });
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("mission-go")).toBeVisible();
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
