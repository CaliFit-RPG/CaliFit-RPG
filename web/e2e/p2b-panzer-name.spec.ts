import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, newUlid, type GameEvent } from "../src/engine";
import type { EquipSlot } from "../src/engine/types";
import { UNIQUES } from "../src/game/uniques";
import { itemEvent, missionEvent, welcomeEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("equipped unique names stay inside the slot at both phone heights", async ({ page }) => {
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

  const expected = UNIQUES.map((item) => item.name).sort();
  for (const height of [915, 892] as const) {
    await page.setViewportSize({ width: 412, height });
    const report = await page.evaluate(measure);
    expect(report.names.map((row) => row.name).sort()).toEqual(expected);
    expect(report.names.every((row) => row.inside), JSON.stringify(report)).toBe(true);
    expect(report.names.every((row) => row.font === "10px")).toBe(true);
    expect(report.emptyText).toBe(false);
    expect(report.tileFont).toBe("10px");
    expect(report.overflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `${SHOTS}/p2b-panzer-name-412x${height}.png`, animations: "disabled" });
  }
});

function wornSlot(slot: string): EquipSlot {
  if (slot === "schild") {
    return "nebenhand";
  }
  if (slot === "waffe" || slot === "zweihand") {
    return "waffe";
  }
  if (slot === "ring") {
    return "ring1";
  }
  return slot as EquipSlot;
}

function rows(device: string): GameEvent[] {
  const now = Date.parse("2026-11-21T08:00:00Z");
  const loot = UNIQUES.map((item, index) => ({
    itemId: newUlid(now + 10 + index),
    slot: item.slot,
    ilvl: 1,
    quality: 4 as const,
    uniqueId: item.uniqueId,
    bonus: { ...item.bonus },
  }));
  return [
    welcomeEvent({ personId: "Held2", deviceId: device, nowMs: now }),
    missionEvent({
      personId: "Held2",
      deviceId: device,
      nowMs: now + 1,
      stage: 40,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: true,
      loot,
    }),
    ...loot.map((item, index) =>
      itemEvent({
        personId: "Held2",
        deviceId: device,
        nowMs: now + 20 + index,
        itemId: item.itemId,
        slot: wornSlot(item.slot),
      }),
    ),
  ];
}

function measure(): {
  names: { name: string; font: string; inside: boolean }[];
  emptyText: boolean;
  tileFont: string;
  overflow: number;
} {
  const names = [...document.querySelectorAll(".gear-slot .gear-name")].map((name) => {
    const slot = name.closest(".gear-slot");
    const range = document.createRange();
    range.selectNodeContents(name);
    const ink = range.getBoundingClientRect();
    const box = slot instanceof HTMLElement ? slot.getBoundingClientRect() : ink;
    return {
      name: name.textContent ?? "",
      font: getComputedStyle(name).fontSize,
      inside: ink.width > 0 && ink.left >= box.left - 0.5 && ink.right <= box.right + 0.5 && ink.top >= box.top - 0.5 && ink.bottom <= box.bottom + 0.5,
    };
  });
  const empty = document.querySelector("[data-testid=gear-slot-handschuhe]");
  const tile = document.querySelector(".gear-tile .gear-name");
  return {
    names,
    emptyText: empty instanceof HTMLElement && [...empty.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== ""),
    tileFont: tile instanceof HTMLElement ? getComputedStyle(tile).fontSize : "",
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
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
