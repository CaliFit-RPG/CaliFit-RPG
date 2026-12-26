import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, type GameEvent } from "../src/engine";
import { ACTIVE_SKILLS, PASSIVE_SKILLS } from "../src/game/skills";
import { missionEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("a tap opens the skill card and only the check buys or slots it", async ({ page }) => {
  test.setTimeout(180_000);
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  for (const size of [
    { width: 412, height: 915 },
    { width: 412, height: 892 },
    { width: 360, height: 640 },
  ] as const) {
    await page.setViewportSize(size);
    await page.getByTestId("nav-skills").click();
    await page.getByTestId("skills-tab-hero").click();
    for (const skill of ACTIVE_SKILLS) {
      const opener = skill.id === "charge" ? "skill-slot-0" : skill.id === "breath" ? "skill-slot-1" : `skill-card-${skill.id}`;
      await page.getByTestId(opener).click();
      await expect(page.getByRole("dialog", { name: skill.name })).toBeVisible();
      await inside(page);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("detail-card")).toHaveCount(0);
    }
    await page.getByTestId("skills-tab-passive").click();
    await expect(page.getByTestId("passive-slot-1")).toHaveAttribute("data-locked", "1");
    for (const skill of PASSIVE_SKILLS) {
      await page.getByTestId(`skill-card-${skill.id}`).click();
      await expect(page.getByRole("dialog", { name: skill.name })).toBeVisible();
      await inside(page);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("detail-card")).toHaveCount(0);
    }
    await page.getByTestId("skills-tab-companion").click();
    await expect(page.getByTestId("companion-board")).toBeVisible();
    await expect(page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).resolves.toBe(true);
    await page.getByTestId("skills-tab-hero").click();
    await page.getByTestId("skill-slot-0").click();
    await expect(page.getByRole("button", { name: "Kaufen", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByTestId("skill-slot-0").click();
    await expect(page.getByRole("dialog", { name: "Ansturm" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByTestId("skill-card-spurt").click();
    await expect(page.getByRole("button", { name: "Kaufen", exact: true })).toHaveCount(0);
    await expect(page.locator(".skill-cost.is-poor")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/p4-faehigkeit-${size.width}x${size.height}.png` });
    await page.keyboard.press("Escape");
  }

  await page.setViewportSize({ width: 412, height: 915 });
  const before = await count(page, "SkillUnlocked");
  await seedGold(page, 10);
  await page.reload();
  await passHero(page);
  await expect(page.getByTestId("nav-skills-dot")).toBeVisible();
  await page.getByTestId("nav-skills").click();
  await expect(page.getByTestId("nav-skills-dot")).toHaveCount(0);
  await page.getByTestId("skill-card-spurt").click();
  expect(await count(page, "SkillUnlocked")).toBe(before);
  await page.getByRole("button", { name: "Kaufen", exact: true }).click();
  await expect.poll(() => count(page, "SkillUnlocked")).toBe(before + 1);
  await expect(page.getByTestId("skill-slot-2")).toHaveAttribute("data-skill", "");
  await page.getByRole("button", { name: "Einlegen", exact: true }).click();
  await expect(page.getByTestId("skill-slot-2")).toContainText("Spurt");
  await expect(page.getByTestId("detail-card")).toHaveCount(0);

  await page.getByTestId("skill-card-standfest").click();
  await page.getByRole("button", { name: "Kaufen", exact: true }).click();
  await page.getByRole("button", { name: "Einlegen", exact: true }).click();
  await expect(page.getByTestId("skill-slot-3")).toContainText("Standfest");
  await expect(page.getByTestId("nav-skills-dot")).toHaveCount(0);

  await page.getByTestId("skill-card-wirbel").click();
  await page.getByRole("button", { name: "Kaufen", exact: true }).click();
  await expect(page.getByTestId("skill-chip-2")).toBeVisible();
  await page.getByTestId("skill-chip-2").click();
  await page.getByRole("button", { name: "Einlegen", exact: true }).click();
  await expect(page.getByTestId("skill-slot-2")).toContainText("Wirbel");
  await expect(page.getByTestId("skill-slot-2")).not.toContainText("Spurt");

  await page.getByTestId("skill-card-felsblick").click();
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page.getByTestId("detail-card")).toHaveCount(0);
  await page.getByTestId("skill-slot-0").click();
  await page.getByTestId("skill-slot-0").click();
  await expect(page.getByTestId("detail-card")).toHaveCount(0);
  await page.getByTestId("skill-card-ruhepol").click();
  await page.locator(".skill-board-bar").click({ position: { x: 8, y: 8 } });
  await expect(page.getByTestId("detail-card")).toHaveCount(0);
});

test("skill cards fit in landscape without scrolling", async ({ page }) => {
  test.skip(true, "Querformat wird nicht gespielt (Hochformat-only)");
  test.setTimeout(120_000);
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await seedGold(page, 3);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-skills").click();
  for (const size of [
    { width: 915, height: 412 },
    { width: 740, height: 360 },
  ] as const) {
    await page.setViewportSize(size);
    for (const id of ["skill-slot-0", "skill-card-spurt", "skill-card-standfest"] as const) {
      await page.getByTestId(id).click();
      await expect(page.getByTestId("detail-card")).toBeVisible();
      const fit = await page.evaluate(() => {
        const card = document.querySelector("[data-testid=detail-card]");
        const body = document.querySelector(".detail-body");
        const hero = document.querySelector(".skill-hero")?.getBoundingClientRect();
        const close = document.querySelector(".detail-close")?.getBoundingClientRect();
        const band = document.querySelector(".band-wrap")?.getBoundingClientRect();
        const header = document.querySelector("header")?.getBoundingClientRect();
        if (!(card instanceof HTMLElement) || !(body instanceof HTMLElement) || hero === undefined || close === undefined || band === undefined || header === undefined) {
          return null;
        }
        const box = card.getBoundingClientRect();
        return {
          cardScroll: card.scrollHeight - card.clientHeight,
          bodyScroll: body.scrollHeight - body.clientHeight,
          hero: { w: hero.width, h: hero.height },
          close: { w: close.width, h: close.height, bottom: close.bottom },
          top: box.top,
          bottom: box.bottom,
          headerBottom: header.bottom,
          bandTop: band.top,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      console.log(`skill ${id} ${size.width}x${size.height} ${JSON.stringify(fit)}`);
      expect(fit, `${id} ${size.width}x${size.height}`).not.toBeNull();
      expect(fit!.cardScroll).toBeLessThanOrEqual(1);
      expect(fit!.bodyScroll).toBeLessThanOrEqual(1);
      expect(fit!.hero.w).toBeGreaterThanOrEqual(95);
      expect(fit!.hero.h).toBeGreaterThanOrEqual(95);
      expect(fit!.close.w).toBeGreaterThanOrEqual(48);
      expect(fit!.close.h).toBeGreaterThanOrEqual(48);
      expect(fit!.top).toBeGreaterThanOrEqual(fit!.headerBottom - 0.5);
      expect(fit!.bottom).toBeLessThanOrEqual(fit!.bandTop + 0.5);
      expect(fit!.close.bottom).toBeLessThanOrEqual(fit!.bottom + 0.5);
      expect(fit!.overflow).toBeLessThanOrEqual(1);
      await page.keyboard.press("Escape");
    }
  }
});

test.describe("desktop hover", () => {
  test.use({ hasTouch: false, isMobile: false, viewport: { width: 1280, height: 800 } });

  test("hover opens the same card and does not buy", async ({ page }) => {
    test.setTimeout(90_000);
    await freshWho(page);
    await page.getByTestId("person-Held1").click();
    await passHero(page);
    await seedGold(page, 3);
    await page.reload();
    await passHero(page);
    await page.getByTestId("nav-skills").click();
    const hover = await page.evaluate(() => window.matchMedia("(hover: hover)").matches);
    expect(hover).toBe(true);
    const before = await count(page, "SkillUnlocked");
    await page.getByTestId("skill-card-spurt").hover();
    await expect(page.getByRole("dialog", { name: "Spurt" })).toBeVisible();
    expect(await count(page, "SkillUnlocked")).toBe(before);
    await page.getByTestId("skill-back").hover();
    await expect(page.getByTestId("detail-card")).toHaveCount(0);
  });
});

async function inside(page: Page): Promise<void> {
  const card = await page.getByTestId("detail-card").boundingBox();
  expect(card).toBeTruthy();
  const view = page.viewportSize();
  expect(card!.x).toBeGreaterThanOrEqual(16);
  expect(card!.y).toBeGreaterThanOrEqual(16);
  expect(card!.x + card!.width).toBeLessThanOrEqual((view?.width ?? 0) - 16);
  expect(card!.y + card!.height).toBeLessThanOrEqual((view?.height ?? 0) - 16);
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

async function seedGold(page: Page, stages: number): Promise<void> {
  const mine = await deviceId(page);
  const start = Date.parse("2026-11-21T08:00:00Z");
  const events = Array.from({ length: stages }, (_, index) =>
    missionEvent({
      personId: "Held1",
      deviceId: mine,
      nowMs: start + (index + 1) * 1000,
      stage: index + 1,
      won: true,
      durationS: 10,
      goldDelta: 150,
      keyUsed: false,
      loot: [],
    }),
  );
  await seedRows(page, events);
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

async function count(page: Page, type: string): Promise<number> {
  return page.evaluate((needle) => {
    return new Promise<number>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readonly");
        const all = tx.objectStore("events").getAll();
        all.onsuccess = () => {
          const rows = all.result as { body: string }[];
          db.close();
          ok(rows.filter((row) => row.body.includes(`"${needle}"`)).length);
        };
      };
    });
  }, type);
}
