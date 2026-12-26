import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, newUlid, type GameEvent } from "../src/engine";
import type { LootSlot } from "../src/engine/types";
import { itemEvent, missionEvent, welcomeEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const NOW = Date.parse("2026-11-21T08:00:00Z");

const PIECES: { id: string; slot: LootSlot; uniqueId?: string; bonus: Record<string, number>; quality: 0 | 4; ilvl?: number }[] = [
  { id: newUlid(NOW + 1), slot: "waffe", bonus: { dmg: 8, critChance: 2, critDmg: 3 }, quality: 0 },
  { id: newUlid(NOW + 2), slot: "zweihand", bonus: { dmg: 16 }, quality: 0 },
  { id: newUlid(NOW + 3), slot: "schild", bonus: { life: 12 }, quality: 0 },
  { id: newUlid(NOW + 4), slot: "umhang", bonus: { life: 6 }, quality: 0 },
  { id: newUlid(NOW + 5), slot: "ruestung", bonus: { life: 10 }, quality: 0 },
  { id: newUlid(NOW + 6), slot: "beine", bonus: { life: 4 }, quality: 0 },
  { id: newUlid(NOW + 7), slot: "schuhe", bonus: { life: 3 }, quality: 0 },
  { id: newUlid(NOW + 8), slot: "handschuhe", bonus: { dmg: 5 }, quality: 0 },
  { id: newUlid(NOW + 9), slot: "ring", bonus: { dmg: 2, gold: 4, dodge: 2, hit: 2 }, quality: 0 },
  { id: newUlid(NOW + 10), slot: "amulett", bonus: { life: 7, magicFind: 3 }, quality: 0 },
  { id: newUlid(NOW + 11), slot: "amulett", uniqueId: "sturmherz", bonus: { dmg: 8, life: 5, magicFind: 6 }, quality: 4 },
];

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("a tap opens the card and only the check equips", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshWho(page);
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  const mine = await deviceId(page);
  await seedRows(page, rows(mine));
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();

  for (const size of [
    { width: 412, height: 915 },
    { width: 412, height: 892 },
    { width: 360, height: 640 },
  ] as const) {
    await page.setViewportSize(size);
    const before = await equippedCount(page);
    await page.getByTestId(`gear-item-${PIECES[7].id}`).click();
    await expect(page.getByTestId("detail-card")).toBeVisible();
    expect(await equippedCount(page)).toBe(before);
    const box = await cardBox(page);
    expect(box.inside, JSON.stringify(box)).toBe(true);
    await page.screenshot({ path: `${SHOTS}/p4-karte-${size.width}x${size.height}.png`, animations: "disabled" });
    await page.getByRole("button", { name: "Schließen" }).click();
    await expect(page.getByTestId("detail-card")).toHaveCount(0);
    await expect(page.getByTestId(`gear-item-${PIECES[7].id}`)).toBeFocused();
  }

  await page.setViewportSize({ width: 412, height: 915 });
  for (const piece of PIECES) {
    await page.getByTestId(`gear-item-${piece.id}`).click();
    await expect(page.getByTestId("detail-card")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("detail-card")).toHaveCount(0);
  }
  await page.getByTestId("gear-slot-nebenhand").click();
  await expect(page.getByTestId("detail-card")).toBeVisible();
  await page.keyboard.press("Escape");

  const gloves = page.getByTestId(`gear-item-${PIECES[7].id}`);
  await gloves.click();
  await page.locator("h2.screen-title").click();
  await expect(page.getByTestId("detail-card")).toHaveCount(0);
  await gloves.click();
  await gloves.click();
  await expect(page.getByTestId("detail-card")).toHaveCount(0);

  const beforeEquip = await equippedCount(page);
  await page.getByTestId(`gear-item-${PIECES[0].id}`).click();
  await expect(page.getByTestId("detail-card").locator(".cmp-up")).toContainText("↑");
  await expect(page.getByTestId("detail-card").locator(".cmp-up")).toContainText("+");
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect.poll(() => equippedCount(page)).toBe(beforeEquip + 1);
  await expect(page.getByTestId("detail-card")).toHaveCount(0);
  await expect(page.getByTestId("gear-figure").locator("[data-gear='waffe']")).toBeVisible();

  await page.getByTestId(`gear-item-${PIECES[0].id}`).click();
  for (const label of ["Schaden", "Kritische Trefferchance", "Kritischer Schaden"]) {
    await expect(page.getByTestId("detail-card").locator(`[aria-label="${label}"]`)).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await page.getByTestId(`gear-item-${PIECES[8].id}`).click();
  for (const label of ["Goldfund", "Ausweichen", "Trefferchance"]) {
    await expect(page.getByTestId("detail-card").locator(`[aria-label="${label}"]`)).toBeVisible();
  }
  await expect(page.getByTestId("detail-card").locator(".detail-moon")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await page.getByTestId(`gear-item-${PIECES[9].id}`).click();
  for (const label of ["Leben", "Magic Find"]) {
    await expect(page.getByTestId("detail-card").locator(`[aria-label="${label}"]`)).toBeVisible();
  }
  await page.keyboard.press("Escape");

  await page.getByTestId(`gear-item-${PIECES[10].id}`).click();
  const unique = await cardBox(page);
  expect(unique.inside, JSON.stringify(unique)).toBe(true);
  await page.locator(".gear-bag-grid button").first().click();
  await expect(page.getByTestId("detail-card")).toHaveCount(1);
  await expect(page.getByTestId("detail-card")).not.toHaveAttribute("aria-label", "Sturmherz");
});

const TALL = {
  worn: { id: newUlid(NOW + 101), life: 12 },
  up: { id: newUlid(NOW + 102), life: 20 },
  down: { id: newUlid(NOW + 103), life: 4 },
  same: { id: newUlid(NOW + 104), life: 12 },
};

test("the card keeps the item at 96 and the comparison at 64", async ({ page }) => {
  test.setTimeout(180_000);
  await freshWho(page);
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  const mine = await deviceId(page);
  await seedRows(page, tallRows(mine));
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  const sizes = [
    { width: 412, height: 915 },
    { width: 412, height: 892 },
    { width: 360, height: 640 },
    { width: 915, height: 412 },
    { width: 740, height: 360 },
  ] as const;
  for (const size of sizes) {
    await page.setViewportSize(size);
    await openMeasured(page, `gear-item-${TALL.up.id}`, "up", size);
    await openMeasured(page, `gear-item-${TALL.down.id}`, "down", size);
    await openMeasured(page, `gear-item-${TALL.same.id}`, "same", size);
    await openMeasured(page, "gear-slot-nebenhand", "worn", size);
    if (size.width === 412 && size.height === 915) {
      await page.getByTestId(`gear-item-${TALL.down.id}`).click();
      await page.screenshot({ path: `${SHOTS}/p4-karte-masse-${size.width}x${size.height}.png`, animations: "disabled" });
      await page.keyboard.press("Escape");
    }
    if (size.height <= 500 || size.height === 640) {
      await page.getByTestId(`gear-item-${TALL.down.id}`).click();
      await page.screenshot({ path: `${SHOTS}/p4-karte-masse-${size.width}x${size.height}.png`, animations: "disabled" });
      await page.keyboard.press("Escape");
    }
  }
});

test("a wide ring and a named unique fit in landscape", async ({ page }) => {
  test.setTimeout(120_000);
  await freshWho(page);
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  const mine = await deviceId(page);
  await seedRows(page, rows(mine));
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  for (const size of [
    { width: 915, height: 412 },
    { width: 740, height: 360 },
  ] as const) {
    await page.setViewportSize(size);
    for (const id of [PIECES[8].id, PIECES[10].id]) {
      await page.keyboard.press("Escape");
      await page.getByTestId(`gear-item-${id}`).click();
      await expect(page.getByTestId("detail-card")).toBeVisible();
      const fit = await page.evaluate(() => {
        const card = document.querySelector("[data-testid=detail-card]");
        const body = document.querySelector(".detail-body");
        if (!(card instanceof HTMLElement) || !(body instanceof HTMLElement)) {
          return null;
        }
        return {
          stats: document.querySelectorAll(".detail-stat").length,
          cardScroll: card.scrollHeight - card.clientHeight,
          bodyScroll: body.scrollHeight - body.clientHeight,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(fit, id).not.toBeNull();
      expect(fit!.cardScroll, id).toBeLessThanOrEqual(1);
      expect(fit!.bodyScroll, id).toBeLessThanOrEqual(1);
      expect(fit!.overflow, id).toBeLessThanOrEqual(1);
      expect(fit!.stats, id).toBeGreaterThanOrEqual(id === PIECES[8].id ? 4 : 3);
    }
    await page.touchscreen.tap(
      (await page.getByRole("button", { name: "Schließen" }).boundingBox())!.x + 28,
      (await page.getByRole("button", { name: "Schließen" }).boundingBox())!.y + 28,
    );
    await expect(page.getByTestId("detail-card")).toHaveCount(0);
  }
});

test.describe("desktop pointer", () => {
  test.use({ hasTouch: false, isMobile: false, viewport: { width: 1280, height: 800 } });
  test("hover opens the same card on a desktop pointer", async ({ page }) => {
  test.setTimeout(90_000);
  const hover = await page.evaluate(() => window.matchMedia("(hover: hover)").matches);
  expect(hover).toBe(true);
  await freshWho(page);
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  const mine = await deviceId(page);
  await seedRows(page, rows(mine));
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  const before = await equippedCount(page);
  await page.getByTestId(`gear-item-${PIECES[4].id}`).hover();
  await expect(page.getByTestId("detail-card")).toBeVisible({ timeout: 2_000 });
  expect(await equippedCount(page)).toBe(before);
  await page.getByRole("heading", { name: "Ausrüstung" }).hover();
  await expect(page.getByTestId("detail-card")).toHaveCount(0);
  });
});

async function cardBox(page: Page): Promise<{ inside: boolean }> {
  return page.evaluate(() => {
    const card = document.querySelector("[data-testid=detail-card]")?.getBoundingClientRect();
    const shell = document.querySelector(".shell")?.getBoundingClientRect();
    if (!card || !shell) {
      return { inside: false };
    }
    const margin = 16;
    return {
      inside: card.left >= shell.left + margin - 0.5 && card.right <= shell.right - margin + 0.5 && card.top >= shell.top + margin - 0.5 && card.bottom <= shell.bottom - margin + 0.5,
      card: { left: card.left, right: card.right, top: card.top, bottom: card.bottom },
      shell: { left: shell.left, right: shell.right, top: shell.top, bottom: shell.bottom },
    };
  });
}

async function equippedCount(page: Page): Promise<number> {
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
    return rows.filter((row) => row.body.includes('"ItemEquipped"')).length;
  });
}

async function openMeasured(page: Page, testId: string, state: string, size: { width: number; height: number }): Promise<void> {
  await page.keyboard.press("Escape");
  await page.getByTestId(testId).click();
  await expect(page.getByTestId("detail-card")).toBeVisible();
  if (state === "worn") {
    await expect(page.locator(".detail-other")).toHaveCount(0);
  } else {
    await expect(page.locator(`.cmp-${state}`)).toBeVisible();
  }
  const measured = await page.evaluate(() => {
    const rect = (selector: string) => {
      const node = document.querySelector(selector);
      if (node === null) {
        return null;
      }
      const box = node.getBoundingClientRect();
      return { w: box.width, h: box.height, x: box.x, y: box.y, right: box.right, bottom: box.bottom };
    };
    const card = rect("[data-testid=detail-card]");
    const hero = rect(".detail-hero");
    const other = rect(".detail-other");
    const heroSvg = rect(".detail-hero svg");
    const otherSvg = rect(".detail-other svg");
    const view = { w: window.innerWidth, h: window.innerHeight };
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    return { card, hero, other, heroSvg, otherSvg, view, overflow };
  });
  console.log(`masse ${size.width}x${size.height} ${state} ${JSON.stringify(measured)}`);
  expect(measured.hero, state).not.toBeNull();
  expect(measured.card, state).not.toBeNull();
  expect(measured.heroSvg, state).not.toBeNull();
  expect(near(measured.hero!.w, 96), JSON.stringify(measured.hero)).toBe(true);
  expect(near(measured.hero!.h, 96), JSON.stringify(measured.hero)).toBe(true);
  expect(measured.heroSvg!.w).toBeLessThanOrEqual(measured.hero!.w + 0.5);
  expect(measured.heroSvg!.h).toBeLessThanOrEqual(measured.hero!.h + 0.5);
  expect(measured.heroSvg!.x).toBeGreaterThanOrEqual(measured.hero!.x - 0.5);
  expect(measured.heroSvg!.bottom).toBeLessThanOrEqual(measured.hero!.bottom + 0.5);
  if (state === "worn") {
    expect(measured.other).toBeNull();
    await expect(page.locator(".cmp-up, .cmp-down, .cmp-same")).toHaveCount(0);
    await expect(page.locator(".detail-check")).toHaveCount(0);
    await expect(page.locator(".detail-stat").first()).toHaveAttribute("aria-label", "Leben 12");
    const spoken = await page.locator(".detail-stat").first().innerText();
    expect(spoken).not.toContain("–");
  } else {
    expect(measured.other, state).not.toBeNull();
    expect(measured.otherSvg, state).not.toBeNull();
    expect(near(measured.other!.w, 64), JSON.stringify(measured.other)).toBe(true);
    expect(near(measured.other!.h, 64), JSON.stringify(measured.other)).toBe(true);
    expect(measured.otherSvg!.h).toBeLessThanOrEqual(measured.other!.h + 0.5);
    if (size.height > 500) {
      expect(measured.other!.y).toBeGreaterThanOrEqual(measured.hero!.bottom - 0.5);
    }
    await page.locator(".detail-other").scrollIntoViewIfNeeded();
    const shown = await page.evaluate(() => {
      const node = document.querySelector(".detail-other");
      const card = document.querySelector("[data-testid=detail-card]");
      if (node === null || card === null) {
        return false;
      }
      const inner = node.getBoundingClientRect();
      const outer = card.getBoundingClientRect();
      return inner.top >= outer.top - 0.5 && inner.bottom <= outer.bottom + 0.5 && inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;
    });
    expect(shown, state).toBe(true);
  }
  const shell = Math.min(480, size.width);
  const cap = size.height <= 500 ? 440 : 280;
  const expectedWidth = Math.min(cap, shell - 32);
  expect(near(measured.card!.w, expectedWidth), JSON.stringify(measured.card)).toBe(true);
  if (size.height > 500) {
    expect(near(measured.card!.h, state === "worn" ? 228 : 292), JSON.stringify(measured.card)).toBe(true);
  }
  expect(measured.card!.x).toBeGreaterThanOrEqual(16);
  expect(measured.card!.y).toBeGreaterThanOrEqual(16);
  expect(measured.card!.right).toBeLessThanOrEqual(size.width - 16);
  expect(measured.card!.bottom).toBeLessThanOrEqual(size.height - 16);
  expect(measured.overflow).toBeLessThanOrEqual(1);
  expect(insideOf(measured.hero!, measured.card!)).toBe(true);
  if (size.height <= 500) {
    const fit = await page.evaluate(() => {
      const card = document.querySelector("[data-testid=detail-card]");
      const body = document.querySelector(".detail-body");
      const header = document.querySelector("header")?.getBoundingClientRect();
      const band = document.querySelector(".band-wrap")?.getBoundingClientRect();
      if (!(card instanceof HTMLElement) || !(body instanceof HTMLElement) || header === undefined || band === undefined) {
        return null;
      }
      const box = card.getBoundingClientRect();
      const close = document.querySelector(".detail-close")?.getBoundingClientRect();
      const check = document.querySelector(".detail-check")?.getBoundingClientRect();
      return {
        cardScroll: card.scrollHeight - card.clientHeight,
        bodyScroll: body.scrollHeight - body.clientHeight,
        top: box.top,
        bottom: box.bottom,
        headerBottom: header.bottom,
        bandTop: band.top,
        close: close === undefined ? null : { w: close.width, h: close.height, top: close.top, bottom: close.bottom },
        check: check === undefined ? null : { w: check.width, h: check.height, top: check.top, bottom: check.bottom },
      };
    });
    expect(fit, state).not.toBeNull();
    expect(fit!.cardScroll, state).toBeLessThanOrEqual(1);
    expect(fit!.bodyScroll, state).toBeLessThanOrEqual(1);
    expect(fit!.top, state).toBeGreaterThanOrEqual(fit!.headerBottom - 0.5);
    expect(fit!.bottom, state).toBeLessThanOrEqual(fit!.bandTop + 0.5);
    expect(fit!.close!.w, state).toBeGreaterThanOrEqual(48);
    expect(fit!.close!.h, state).toBeGreaterThanOrEqual(48);
    expect(fit!.close!.bottom, state).toBeLessThanOrEqual(fit!.bottom + 0.5);
    if (state !== "worn") {
      expect(fit!.check, state).not.toBeNull();
      expect(fit!.check!.w, state).toBeGreaterThanOrEqual(48);
      expect(fit!.check!.h, state).toBeGreaterThanOrEqual(48);
    }
  }
  await page.keyboard.press("Escape");
}

function near(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= 0.5;
}

function insideOf(
  inner: { x: number; y: number; right: number; bottom: number },
  outer: { x: number; y: number; right: number; bottom: number },
): boolean {
  return inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.right <= outer.right + 0.5 && inner.bottom <= outer.bottom + 0.5;
}

function tallRows(device: string): GameEvent[] {
  const shields = [TALL.worn, TALL.up, TALL.down, TALL.same];
  return [
    welcomeEvent({ personId: "Held2", deviceId: device, nowMs: NOW }),
    missionEvent({
      personId: "Held2",
      deviceId: device,
      nowMs: NOW + 120,
      stage: 1,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: true,
      loot: shields.map((shield) => ({
        itemId: shield.id,
        slot: "schild" as const,
        ilvl: 1,
        quality: 0 as const,
        bonus: { life: shield.life },
      })),
    }),
    itemEvent({ personId: "Held2", deviceId: device, nowMs: NOW + 130, itemId: TALL.worn.id, slot: "nebenhand" }),
  ];
}

function rows(device: string): GameEvent[] {
  return [
    welcomeEvent({ personId: "Held2", deviceId: device, nowMs: NOW }),
    missionEvent({
      personId: "Held2",
      deviceId: device,
      nowMs: NOW + 20,
      stage: 40,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: true,
      loot: PIECES.map((piece) => ({
        itemId: piece.id,
        slot: piece.slot,
        ilvl: piece.ilvl ?? 1,
        quality: piece.quality,
        uniqueId: piece.uniqueId,
        bonus: piece.bonus,
      })),
    }),
    itemEvent({ personId: "Held2", deviceId: device, nowMs: NOW + 30, itemId: PIECES[2].id, slot: "nebenhand" }),
  ];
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
  await page.evaluate((seed) => {
    return new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
        for (const row of seed) {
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
