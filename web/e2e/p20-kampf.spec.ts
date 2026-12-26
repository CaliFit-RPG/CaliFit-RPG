import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

// Karte nennt 412×892. Läufe nur Hochformat 412×915 und 360×640.
const VIEWS = [
  { width: 412, height: 915, motion: "no-preference" },
  { width: 360, height: 640, motion: "reduce" },
] as const;

test("der Kampf hat keinen Auto-Knopf, zählt Sekunden und endet ohne Belohnung", async ({ page }) => {
  test.setTimeout(120_000);
  mkdirSync(SHOTS, { recursive: true });
  let missionPosts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && (request.postData() ?? "").includes("MissionCompleted")) {
      missionPosts += 1;
    }
  });
  for (const view of VIEWS) {
    missionPosts = 0;
    await page.setViewportSize({ width: view.width, height: view.height });
    await page.emulateMedia({ reducedMotion: view.motion });
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await page.getByTestId("nav-quests").click();
    const level = await page.getByTestId("mission-level").innerText();
    const gold = await page.getByTestId("mission-gold").innerText();
    const before = await missionCount(page);
    await page.evaluate(() => {
      const host = window as unknown as Record<string, number>;
      host.__califitFightScale = 1;
      host.__califitFightSeed = 1;
      host.__califitManual = 1;
    });
    await page.getByTestId("mission-go").click();
    await expect(page.getByTestId("mission-stage")).toBeVisible();
    await expect(page.getByTestId("auto-toggle")).toHaveCount(0);

    const stop = page.getByTestId("mission-stop");
    await expect(stop).toHaveText("Beenden");
    const stopBox = await stop.boundingBox();
    expect(stopBox?.height ?? 0).toBeGreaterThanOrEqual(48);
    expect(stopBox?.width ?? 0).toBeGreaterThanOrEqual(48);

    const band = page.getByRole("navigation", { name: "Bereiche" });
    await expect(band).toBeVisible();
    const bandBox = await band.boundingBox();
    const controls = await page.locator(".mission-controls").boundingBox();
    expect(controls).not.toBeNull();
    expect(bandBox).not.toBeNull();
    expect((controls?.y ?? 0) + (controls?.height ?? 0)).toBeLessThanOrEqual((bandBox?.y ?? 0) + 1);
    expect((stopBox?.y ?? 0) + (stopBox?.height ?? 0)).toBeLessThanOrEqual(bandBox?.y ?? 0);

    await page.getByTestId("skill-1").click();
    const seconds = page.getByTestId("cd-charge");
    await expect(seconds).toBeVisible();
    const first = Number(await seconds.innerText());
    expect(first).toBeGreaterThan(0);
    await expect.poll(async () => Number(await seconds.innerText()), { timeout: 4_000 }).toBeLessThan(first);
    await expect(page.getByTestId("skill-1")).toBeDisabled();
    await page.screenshot({ path: `${SHOTS}/p20-kampf-${view.width}x${view.height}.png` });

    const postsBeforeStop = missionPosts;
    await stop.click();
    await expect(page.getByTestId("mission-go")).toBeVisible();
    await expect(page.getByTestId("mission-banner")).toHaveCount(0);
    await expect(page.getByTestId("mission-level")).toHaveText(level);
    await expect(page.getByTestId("mission-gold")).toHaveText(gold);
    expect(await missionCount(page)).toBe(before);
    expect(missionPosts).toBe(postsBeforeStop);
  }
});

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

async function missionCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((ok, reject) => {
        const request = indexedDB.open("califit", 4);
        request.onerror = () => reject(request.error ?? new Error("open"));
        request.onsuccess = () => {
          const db = request.result;
          const read = db.transaction("events").objectStore("events").getAll();
          read.onsuccess = () => {
            db.close();
            const rows = read.result as { body?: string }[];
            ok(rows.filter((row) => (row.body ?? "").includes("MissionCompleted")).length);
          };
          read.onerror = () => reject(read.error ?? new Error("read"));
        };
      }),
  );
}
