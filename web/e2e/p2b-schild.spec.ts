import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, newUlid } from "../src/engine";
import { missionEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const WEAPON = newUlid(1_700_000_100_000);
const SHIELD = newUlid(1_700_000_100_001);

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("a larger shield hides the off hand and leaves the tile numbers clear", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshWho(page);
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  const mine = await deviceId(page);
  await seedGear(page, mine);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await page.getByTestId(`gear-item-${WEAPON}`).click();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await page.getByTestId(`gear-item-${SHIELD}`).click();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByTestId("gear-figure").locator("[data-gear='schild']")).toBeVisible();
  await expect(page.getByTestId("gear-figure").locator("[data-gear='waffe']")).toBeVisible();
  await expect(page.getByTestId(`gear-item-${SHIELD}`).locator(".gear-affix")).toContainText("20%");

  for (const height of [915, 892] as const) {
    await page.setViewportSize({ width: 412, height });
    await page.getByTestId("nav-gear").click();
    const report = await page.evaluate(measure, SHIELD);
    expect(report.overflow).toBeLessThanOrEqual(1);
    expect(report.fistInShield).toBe(false);
    expect(report.skinInShield).toBe(false);
    expect(report.axis).toBeLessThanOrEqual(0.5);
    expect(report.tipAboveNumbers).toBe(true);
    expect(report.nameClear).toBe(true);
    expect(report.boxInside).toBe(true);
    await page.screenshot({ path: `${SHOTS}/p2b-schild-brett-412x${height}.png`, animations: "disabled" });
  }
});

function measure(shieldId: string): {
  overflow: number;
  fistInShield: boolean;
  skinInShield: boolean;
  axis: number;
  tipAboveNumbers: boolean;
  nameClear: boolean;
  boxInside: boolean;
} {
  const figure = document.querySelector("[data-testid=gear-figure] svg.doll");
  const shield = figure?.querySelector("[data-gear='schild']");
  const body = shield?.querySelector("[data-schild='koerper']");
  let axis = 99;
  let boxInside = false;
  if (body instanceof SVGGraphicsElement && figure instanceof SVGSVGElement) {
    const box = body.getBBox();
    boxInside = box.x >= 10 && box.y >= 0 && box.x + box.width <= 190 && box.y + box.height <= 296;
    const top = pointAt(body, box.y);
    const bottom = pointAt(body, box.y + box.height);
    if (top && bottom) {
      axis = Math.abs(top.x - bottom.x);
    }
  }
  const slot = document.querySelector(`[data-testid="gear-item-${shieldId}"]`);
  const svg = slot?.querySelector("svg.kachel");
  const affix = slot?.querySelector(".gear-affix");
  const name = slot?.querySelector(".gear-name");
  let tipAboveNumbers = false;
  let nameClear = true;
  if (svg instanceof SVGSVGElement && affix instanceof HTMLElement) {
    const view = svg.viewBox.baseVal;
    const rect = svg.getBoundingClientRect();
    const numbers = affix.getBoundingClientRect();
    const tipY = rect.top + ((248 - view.y) / view.height) * rect.height;
    tipAboveNumbers = tipY <= numbers.top + 1;
    if (name instanceof HTMLElement) {
      const title = name.getBoundingClientRect();
      const tipTop = rect.top + ((140 - view.y) / view.height) * rect.height;
      nameClear = tipTop >= title.bottom - 1;
    }
  }
  const markup = shield?.innerHTML ?? "";
  return {
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    fistInShield: markup.includes('cx="142"'),
    skinInShield: markup.includes("var(--haut)"),
    axis,
    tipAboveNumbers,
    nameClear,
    boxInside,
  };

  function pointAt(node: SVGGraphicsElement, y: number): { x: number } | null {
    const path = node.getAttribute("d") ?? "";
    const nums = path.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    let best: { x: number; y: number } | null = null;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const x = nums[i] ?? 0;
      const py = nums[i + 1] ?? 0;
      if (best === null || Math.abs(py - y) < Math.abs(best.y - y)) {
        best = { x, y: py };
      }
    }
    return best;
  }
}

async function seedGear(page: Page, mine: string): Promise<void> {
  const event = missionEvent({
    personId: "Held2",
    deviceId: mine,
    nowMs: Date.parse("2026-11-21T08:00:00Z"),
    stage: 1,
    won: true,
    durationS: 1,
    goldDelta: 0,
    keyUsed: false,
    missionId: "welcome",
    loot: [
      { itemId: WEAPON, slot: "waffe", ilvl: 1, quality: 0, bonus: { dmg: 12 } },
      { itemId: SHIELD, slot: "schild", ilvl: 1, quality: 0, bonus: { life: 20 } },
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
