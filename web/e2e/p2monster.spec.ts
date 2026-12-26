import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { kindFor } from "../src/game/monsters";
import { exerciseEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const HEIGHTS = [915, 892] as const;
const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const STAGES = [1, 21, 41, 20, 40, 60] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("monster sheet and fight kinds at both heights", async ({ page }) => {
  test.setTimeout(540_000);
  for (const height of HEIGHTS) {
    await page.setViewportSize({ width: 412, height });
    await freshWho(page);
    await page.goto("/monster-bogen.html");
    await expect(page.locator("#gebiet-1")).toBeVisible();
    await expect(page.locator("#gebiet-3 [data-species='sturmfried']")).toBeVisible();
    await page.locator("#gebiet-1").screenshot({ path: `${SHOTS}/p2monster-gebiet1-412x${height}.png` });
    await page.locator("#gebiet-2").screenshot({ path: `${SHOTS}/p2monster-gebiet2-412x${height}.png` });
    await page.locator("#gebiet-3").screenshot({ path: `${SHOTS}/p2monster-gebiet3-412x${height}.png` });
    if (height === 915) {
      await zoomedSheets(page);
    }

    await page.goto("/");
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await seedHero(page);
    await page.getByTestId("nav-quests").click();
    for (const stage of STAGES) {
      const boss = stage % 20 === 0;
      const kind = kindFor(stage, boss ? 9 : 1)?.kindId ?? "";
      await hooks(page, stage);
      await armWatch(page, boss, kind);
      await page.getByTestId("mission-go").click();
      await expect.poll(async () => readingOf(page), { timeout: 30_000 }).not.toBeNull();
      const reading = await readingOf(page);
      expect(reading?.kind).toBe(kind);
      expect(reading?.cover ?? 99).toBeLessThanOrEqual(1);
      if (boss) {
        expect(reading?.leftPercent ?? 100).toBeLessThan(44);
        expect(reading?.overlap ?? 99).toBeLessThanOrEqual(1);
      }
      await page.screenshot({ path: `${SHOTS}/p2monster-kampf-${stage}-412x${height}.png`, animations: "disabled" });
      await page.evaluate(() => {
        (window as unknown as Record<string, number>).__califitFightHold = 0;
      });
      const banner = page.getByTestId("mission-banner");
      await expect(banner).toBeVisible({ timeout: 30_000 });
      const won = (await banner.textContent()) === "GESCHAFFT!";
      await page.getByTestId(won ? "mission-done" : "mission-back").click();
      await expect(page.getByTestId("mission-go")).toBeVisible();
    }
    await signMovesWithGround(page, height);
    await leaderBar(page, height);
  }
});

async function zoomedSheets(page: Page): Promise<void> {
  await page.locator(".monster-fig").evaluateAll((nodes) => {
    for (const node of nodes) {
      if (!(node instanceof HTMLElement)) {
        continue;
      }
      const width = Number.parseFloat(node.style.width);
      const height = Number.parseFloat(node.style.height);
      node.style.width = `${width * 3}px`;
      node.style.height = `${height * 3}px`;
    }
  });
  await page.locator("#gebiet-1").screenshot({ path: `${SHOTS}/p2monster-kontakt-gebiet1.png` });
  await page.locator("#gebiet-2").screenshot({ path: `${SHOTS}/p2monster-kontakt-gebiet2.png` });
  await page.locator("#gebiet-3").screenshot({ path: `${SHOTS}/p2monster-kontakt-gebiet3.png` });
}

async function leaderBar(page: Page, height: number): Promise<void> {
  await hooks(page, 1);
  await page.evaluate(() => {
    const host = window as unknown as Record<string, unknown>;
    host.__califitFightScale = 3;
    host.__califitFightHold = 0;
    host.__leaderGap = null;
    const tick = () => {
      const foe = document.querySelector(".mission-foe.boss:not(.area-boss)");
      const svg = foe?.querySelector("svg");
      const bar = foe?.querySelector(".foe-hp");
      if (foe instanceof HTMLElement && svg instanceof SVGSVGElement && bar instanceof HTMLElement) {
        const placed = foe.getBoundingClientRect();
        if (placed.left < 8 || placed.right > window.innerWidth - 8) {
          requestAnimationFrame(tick);
          return;
        }
        foe.style.animation = "none";
        foe.style.rotate = "none";
        const box = svg.getBBox();
        const point = svg.createSVGPoint();
        point.x = box.x;
        point.y = box.y;
        const matrix = svg.getScreenCTM();
        if (matrix) {
          const top = point.matrixTransform(matrix);
          host.__leaderGap = top.y - bar.getBoundingClientRect().bottom;
          host.__califitFightHold = 1;
          return;
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.getByTestId("mission-go").click();
  await expect.poll(async () => leaderGap(page), { timeout: 45_000 }).not.toBeNull();
  expect(await leaderGap(page)).toBeGreaterThanOrEqual(8);
  await page.screenshot({ path: `${SHOTS}/p2monster-anfuehrer-412x${height}.png`, animations: "disabled" });
  await page.evaluate(() => {
    (window as unknown as Record<string, number>).__califitFightHold = 0;
  });
  const banner = page.getByTestId("mission-banner");
  await expect(banner).toBeVisible({ timeout: 30_000 });
  const won = (await banner.textContent()) === "GESCHAFFT!";
  await page.getByTestId(won ? "mission-done" : "mission-back").click();
  await expect(page.getByTestId("mission-go")).toBeVisible();
}

async function leaderGap(page: Page): Promise<number | null> {
  return page.evaluate(() => (window as unknown as { __leaderGap?: number | null }).__leaderGap ?? null);
}

type SignSample = { goal: number; ground: number };

async function signMovesWithGround(page: Page, height: number): Promise<void> {
  await hooks(page, 1);
  await page.evaluate(() => {
    const host = window as unknown as Record<string, unknown>;
    host.__califitFightHold = 0;
    host.__signSample = null;
    host.__signFirst = null;
    host.__signSeek = 1;
    host.__signDone = 0;
    const tick = () => {
      if (host.__signDone === 1) {
        return;
      }
      const goal = document.querySelector("[data-testid='mission-goal']");
      const ground = document.querySelector(".mission-ground");
      if (goal instanceof HTMLElement && ground instanceof HTMLElement && host.__califitFightHold !== 1) {
        const sample = { goal: goal.getBoundingClientRect().x, ground: ground.getBoundingClientRect().x };
        const first = host.__signFirst as SignSample | null;
        if (host.__signSeek === 1) {
          host.__signFirst = sample;
          host.__signSample = sample;
          host.__califitFightHold = 1;
        } else if (first && Math.abs(sample.ground - first.ground) >= 80) {
          host.__signSample = sample;
          host.__califitFightHold = 1;
          host.__signDone = 1;
          return;
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.getByTestId("mission-go").click();
  await expect.poll(async () => signSample(page), { timeout: 20_000 }).not.toBeNull();
  const first = await signSample(page);
  await page.screenshot({ path: `${SHOTS}/p2monster-schild-1-412x${height}.png`, animations: "disabled" });
  await page.evaluate(() => {
    const host = window as unknown as Record<string, unknown>;
    host.__signSample = null;
    host.__signSeek = 2;
    host.__califitFightHold = 0;
  });
  await expect.poll(async () => signSample(page), { timeout: 20_000 }).not.toBeNull();
  const second = await signSample(page);
  await page.screenshot({ path: `${SHOTS}/p2monster-schild-2-412x${height}.png`, animations: "disabled" });
  expect(first).not.toBeNull();
  expect(second).not.toBeNull();
  if (first && second) {
    expect(Math.abs(second.ground - first.ground)).toBeGreaterThanOrEqual(80);
    expect(Math.abs(second.goal - first.goal - (second.ground - first.ground))).toBeLessThanOrEqual(1.5);
  }
  await page.evaluate(() => {
    (window as unknown as Record<string, number>).__califitFightHold = 0;
  });
  const banner = page.getByTestId("mission-banner");
  await expect(banner).toBeVisible({ timeout: 30_000 });
  const won = (await banner.textContent()) === "GESCHAFFT!";
  await page.getByTestId(won ? "mission-done" : "mission-back").click();
}

async function signSample(page: Page): Promise<SignSample | null> {
  return page.evaluate(() => (window as unknown as { __signSample?: SignSample | null }).__signSample ?? null);
}

type Reading = { kind: string | null; leftPercent: number; overlap: number; cover: number };

async function readingOf(page: Page): Promise<Reading | null> {
  return page.evaluate(() => (window as unknown as { __foeReading?: Reading | null }).__foeReading ?? null);
}

async function armWatch(page: Page, boss: boolean, kind: string): Promise<void> {
  await page.evaluate(
    ({ boss: wantBoss, kind: wantKind }) => {
      const host = window as unknown as Record<string, unknown>;
      host.__califitFightHold = 0;
      host.__foeReading = null;
      const tick = () => {
        const foe = document.querySelector(wantBoss ? ".mission-foe.area-boss" : ".mission-foe");
        const stage = document.querySelector(".mission-stage");
        const hero = document.querySelector(".mission-runner");
        const bar = document.querySelector(".foe-hp");
        if (
          foe instanceof HTMLElement &&
          stage instanceof HTMLElement &&
          hero instanceof HTMLElement &&
          bar instanceof HTMLElement &&
          foe.getAttribute("data-kind") === wantKind
        ) {
          const leftPercent = (foe.offsetLeft / (stage.clientWidth || 1)) * 100;
          const crown = Number.parseFloat(getComputedStyle(foe).getPropertyValue("--slime-crown"));
          const barBottom = foe.offsetHeight - (bar.offsetTop + bar.offsetHeight);
          if (!wantBoss || leftPercent < 44) {
            host.__foeReading = {
              kind: wantKind,
              leftPercent,
              overlap: hero.offsetLeft + hero.offsetWidth - foe.offsetLeft,
              cover: crown - barBottom,
            };
            host.__califitFightHold = 1;
            return;
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    { boss, kind },
  );
}

async function hooks(page: Page, stage: number): Promise<void> {
  await page.evaluate((nextStage) => {
    const host = window as unknown as Record<string, number | undefined>;
    host.__califitFightScale = 8;
    host.__califitFightSeed = 1;
    host.__califitStage = nextStage;
    host.__califitFightHold = 0;
  }, stage);
}

async function seedHero(page: Page): Promise<void> {
  const plan = [
    ["PUSHUP", 40],
    ["SQUAT", 40],
    ["SITUP", 40],
    ["PLANK", 540],
    ["JOG", 30],
  ] as const;
  const rows: { id: string; body: string }[] = [];
  for (let day = 0; day < 160; day += 1) {
    const date = new Date(Date.UTC(2025, 0, 1 + day));
    const localDate = date.toISOString().slice(0, 10);
    plan.forEach(([exercise, amount], slot) => {
      const nowMs = Date.parse(`${localDate}T08:00:00Z`) + day * 1000 + slot;
      const event = exerciseEvent({ personId: "Held1", deviceId: DEVICE, exercise, amount, localDate, nowMs });
      rows.push({ id: event.id, body: canonicalEventJson(event) });
    });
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
}
