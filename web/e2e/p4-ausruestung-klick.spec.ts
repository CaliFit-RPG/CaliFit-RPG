import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, newUlid, type GameEvent } from "../src/engine";
import type { EquipSlot, LootSlot } from "../src/engine/types";
import { missionEvent, welcomeEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const NOW = Date.parse("2026-11-21T08:00:00Z");
const SLOTS = ["waffe", "umhang", "ruestung", "nebenhand", "handschuhe", "beine", "schuhe", "ring1", "ring2", "amulett"] as const;

const PIECES: { id: string; slot: LootSlot; uniqueId?: string; bonus: Record<string, number>; quality: 0 | 4 }[] = [
  { id: newUlid(NOW + 1), slot: "schild", bonus: { life: 12 }, quality: 0 },
  { id: newUlid(NOW + 2), slot: "handschuhe", bonus: { dmg: 8 }, quality: 0 },
  { id: newUlid(NOW + 3), slot: "amulett", bonus: { life: 6 }, quality: 0 },
  { id: newUlid(NOW + 4), slot: "ruestung", bonus: { life: 10 }, quality: 0 },
  { id: newUlid(NOW + 5), slot: "waffe", bonus: { dmg: 12 }, quality: 0 },
  { id: newUlid(NOW + 6), slot: "ruestung", uniqueId: "wellenschild", bonus: { life: 10, magicFind: 8 }, quality: 4 },
  { id: newUlid(NOW + 7), slot: "amulett", uniqueId: "sturmherz", bonus: { dmg: 8, life: 5, magicFind: 6 }, quality: 4 },
  { id: newUlid(NOW + 8), slot: "zweihand", bonus: { dmg: 16 }, quality: 0 },
];

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("bag clicks equip in place and slot clicks do nothing", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 412, height: 915 });
  await freshWho(page);
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  const mine = await deviceId(page);
  await seedRows(page, rows(mine));
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();

  let shieldOn = false;
  for (const piece of PIECES) {
    await page.getByTestId(`gear-item-${piece.id}`).click();
    await page.getByRole("button", { name: "Anlegen" }).click();
    shieldOn = piece.slot === "schild" ? true : piece.slot === "zweihand" ? false : shieldOn;
    await expectGear(page, piece, shieldOn);
    if (piece.slot === "schild") {
      for (const size of [{ width: 412, height: 915 }, { width: 412, height: 892 }, { width: 360, height: 640 }] as const) {
        await page.setViewportSize(size);
        await expectBoxes(page, shieldOn);
        await page.screenshot({ path: `${SHOTS}/p4-plaetze-${size.width}x${size.height}.png`, animations: "disabled" });
      }
      await page.setViewportSize({ width: 412, height: 915 });
    }
  }

  const before = await marks(page);
  for (const slot of SLOTS) {
    await page.getByTestId(`gear-slot-${slot}`).click();
    expect(await marks(page)).toEqual(before);
    await page.keyboard.press("Escape");
  }
  for (const size of [{ width: 412, height: 892 }, { width: 360, height: 640 }] as const) {
    await page.setViewportSize(size);
    await expectBoxes(page, false);
  }
});

async function expectGear(page: Page, piece: (typeof PIECES)[number], shieldOn: boolean): Promise<void> {
  const home = equipSlot(piece.slot);
  const slot = page.getByTestId(`gear-slot-${home}`);
  await expect(slot).toHaveClass(/is-worn/);
  await expect(slot.locator("svg.kachel")).toHaveAttribute("data-gear", piece.slot);
  await expectBoxes(page, shieldOn);
}

async function expectBoxes(page: Page, shieldOn: boolean): Promise<void> {
  const report = await page.evaluate(measure);
  expect(report.outside, JSON.stringify(report.outside)).toEqual([]);
  expect(report.overlap, JSON.stringify(report.overlap)).toEqual([]);
  expect(report.shieldOnFigure).toBe(shieldOn);
  expect(report.overflow).toBeLessThanOrEqual(1);
}

function measure(): {
  outside: string[];
  overlap: string[];
  shieldOnFigure: boolean;
  overflow: number;
} {
  const slots = [...document.querySelectorAll(".gear-slot")];
  const boxes = slots.map((slot) => ({
    id: slot.getAttribute("data-testid") ?? "",
    slot: slot.getBoundingClientRect(),
    svg: slot.querySelector("svg.kachel")?.getBoundingClientRect() ?? null,
  }));
  const outside = boxes
    .filter((row) => row.svg && (row.svg.left < row.slot.left - 0.5 || row.svg.right > row.slot.right + 0.5 || row.svg.top < row.slot.top - 0.5 || row.svg.bottom > row.slot.bottom + 0.5))
    .map((row) => row.id);
  const overlap: string[] = [];
  for (const row of boxes) {
    if (!row.svg) {
      continue;
    }
    for (const other of boxes) {
      if (other.id === row.id) {
        continue;
      }
      const hit = row.svg.left < other.slot.right - 0.5 && row.svg.right > other.slot.left + 0.5 && row.svg.top < other.slot.bottom - 0.5 && row.svg.bottom > other.slot.top + 0.5;
      if (hit) {
        overlap.push(`${row.id}->${other.id}`);
      }
    }
  }
  return {
    outside,
    overlap,
    shieldOnFigure: document.querySelector("[data-testid=gear-figure] [data-gear='schild']") !== null,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}

async function marks(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll(".gear-slot")].map((slot) => `${slot.getAttribute("data-testid")}:${slot.querySelector("svg.kachel")?.getAttribute("data-gear") ?? ""}`),
  );
}

function equipSlot(slot: LootSlot): EquipSlot {
  if (slot === "schild") {
    return "nebenhand";
  }
  if (slot === "waffe" || slot === "zweihand") {
    return "waffe";
  }
  if (slot === "ring") {
    return "ring1";
  }
  return slot;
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
        ilvl: 1,
        quality: piece.quality,
        uniqueId: piece.uniqueId,
        bonus: piece.bonus,
      })),
    }),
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
