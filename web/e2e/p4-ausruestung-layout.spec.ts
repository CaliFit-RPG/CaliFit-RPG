import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, newUlid, type GameEvent } from "../src/engine";
import { itemEvent, missionEvent, welcomeEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const NOW = Date.parse("2026-11-21T08:00:00Z");
const SHIELD = newUlid(NOW + 1);
const ARMOR = newUlid(NOW + 2);
const GLOVES = newUlid(NOW + 3);

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("the wear zone and the bag stay apart at every phone height", async ({ page }) => {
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

  for (const size of [
    { width: 412, height: 915 },
    { width: 412, height: 892 },
    { width: 360, height: 640 },
  ] as const) {
    await page.setViewportSize(size);
    const report = await page.evaluate(measure);
    expect(report.slots, JSON.stringify(report)).toBe(10);
    expect(report.overlap).toEqual([]);
    expect(report.outside).toEqual([]);
    expect(report.figureHit).toBe(false);
    expect(report.gap).toBeGreaterThanOrEqual(14);
    expect(report.panelColorsDiffer).toBe(true);
    expect(report.bagIcon).toBe(true);
    expect(report.bagText).toBe("");
    expect(report.wornSolid).toBe(true);
    expect(report.wornHook).toBe(true);
    expect(report.emptyDashed).toBe(true);
    expect(report.emptyGray).toBe(true);
    expect(report.emptyText).toBe(false);
    expect(report.bagHook).toBe(true);
    expect(report.overflow).toBeLessThanOrEqual(1);
    expect(report.minTile).toBeGreaterThanOrEqual(48);
    expect(report.wearFits, JSON.stringify(report)).toBe(true);
    expect(report.shieldTall).toBe(true);
    expect(Math.abs(report.figureRatio - 113 / 170)).toBeLessThan((113 / 170) * 0.005);
    await page.screenshot({ path: `${SHOTS}/p4-umbau-${size.width}x${size.height}.png`, animations: "disabled" });
  }

  const clipped = await page.evaluate(() => {
    const name = document.querySelector(".gear-name");
    const tile = name?.closest(".gear-slot, .gear-tile");
    if (!(name instanceof HTMLElement) || !(tile instanceof HTMLElement)) {
      return { ok: false };
    }
    name.textContent = "WellenpanzerWellenpanzer";
    const style = getComputedStyle(name);
    const ink = name.getBoundingClientRect();
    const box = tile.getBoundingClientRect();
    return {
      ok: style.textOverflow === "ellipsis" && style.overflowX === "hidden" && style.whiteSpace === "nowrap" && ink.left >= box.left - 0.5 && ink.right <= box.right + 0.5,
    };
  });
  expect(clipped.ok, JSON.stringify(clipped)).toBe(true);
});

function measure(): {
  slots: number;
  overlap: string[];
  outside: string[];
  figureHit: boolean;
  gap: number;
  panelColorsDiffer: boolean;
  bagIcon: boolean;
  bagText: string;
  wornSolid: boolean;
  wornHook: boolean;
  emptyDashed: boolean;
  emptyGray: boolean;
  emptyText: boolean;
  bagHook: boolean;
  overflow: number;
  minTile: number;
  wearFits: boolean;
  wornBottom: number;
  bandTop: number;
  headerBottom: number;
  shieldTall: boolean;
  figureRatio: number;
} {
  const boxes = [...document.querySelectorAll(".gear-slot")].map((slot) => ({
    id: slot.getAttribute("data-testid") ?? "",
    slot: slot.getBoundingClientRect(),
    svg: slot.querySelector("svg.kachel")?.getBoundingClientRect() ?? null,
  }));
  const overlap: string[] = [];
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i].slot;
      const b = boxes[j].slot;
      const hit = a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
      if (hit) {
        overlap.push(`${boxes[i].id}/${boxes[j].id}`);
      }
    }
  }
  const outside = boxes
    .filter((row) => row.svg && (row.svg.left < row.slot.left - 0.5 || row.svg.right > row.slot.right + 0.5 || row.svg.top < row.slot.top - 0.5 || row.svg.bottom > row.slot.bottom + 0.5))
    .map((row) => row.id);
  const figure = document.querySelector("[data-testid=gear-figure]")?.getBoundingClientRect();
  const figureHit =
    figure !== undefined &&
    boxes.some((row) => row.slot.left < figure.right - 0.5 && row.slot.right > figure.left + 0.5 && row.slot.top < figure.bottom - 0.5 && row.slot.bottom > figure.top + 0.5);
  const worn = document.querySelector("[data-testid=gear-worn]")?.getBoundingClientRect();
  const bag = document.querySelector("[data-testid=gear-bag]")?.getBoundingClientRect();
  const band = document.querySelector(".band-wrap")?.getBoundingClientRect();
  const header = document.querySelector("header")?.getBoundingClientRect();
  const wornNode = document.querySelector("[data-testid=gear-worn]");
  const bagNode = document.querySelector("[data-testid=gear-bag]");
  const head = document.querySelector(".gear-bag-head");
  const headText = (node: Element | null): string => {
    if (node === null) {
      return "";
    }
    const copy = node.cloneNode(true);
    if (copy instanceof Element) {
      copy.querySelector("[data-testid=gear-gold]")?.remove();
    }
    return (copy.textContent ?? "").trim();
  };
  const wornSlots = [...document.querySelectorAll(".gear-slot.is-worn")];
  const emptySlots = [...document.querySelectorAll(".gear-slot:not(.is-worn)")];
  const tiles = [...document.querySelectorAll(".gear-slot, .gear-tile")].map((node) => node.getBoundingClientRect());
  const shield = document.querySelector("[data-testid=gear-slot-nebenhand] svg.kachel")?.getBoundingClientRect();
  const hand = document.querySelector("[data-testid=gear-slot-nebenhand]")?.getBoundingClientRect();
  return {
    slots: boxes.length,
    overlap,
    outside,
    figureHit,
    gap: worn && bag ? bag.top - worn.bottom : 0,
    panelColorsDiffer: wornNode instanceof HTMLElement && bagNode instanceof HTMLElement && getComputedStyle(wornNode).backgroundColor !== getComputedStyle(bagNode).backgroundColor,
    bagIcon: head?.querySelector("img")?.getAttribute("src")?.includes("rucksack.webp") === true,
    bagText: headText(head),
    wornSolid: wornSlots.length > 0 && wornSlots.every((node) => getComputedStyle(node).borderTopStyle === "solid" && node.querySelector(".gear-hook") !== null),
    wornHook: wornSlots.every((node) => {
      const hook = node.querySelector(".gear-hook");
      return hook instanceof HTMLElement && hook.getBoundingClientRect().width >= 16;
    }),
    emptyDashed: emptySlots.length > 0 && emptySlots.every((node) => getComputedStyle(node).borderTopStyle === "dashed"),
    emptyGray: emptySlots.every((node) => (node.querySelector(".gear-silhouette") instanceof HTMLElement ? getComputedStyle(node.querySelector(".gear-silhouette") as HTMLElement).filter.includes("grayscale") : false)),
    emptyText: emptySlots.some((node) => [...node.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && (child.textContent ?? "").trim() !== "")),
    bagHook: document.querySelector(".gear-tile .gear-hook") !== null,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    minTile: tiles.reduce((min, box) => Math.min(min, box.width, box.height), 999),
    wearFits: worn !== undefined && band !== undefined && header !== undefined && worn.top >= header.bottom - 1 && worn.bottom <= band.top + 1,
    wornBottom: worn?.bottom ?? 0,
    bandTop: band?.top ?? 0,
    headerBottom: header?.bottom ?? 0,
    shieldTall: shield !== undefined && hand !== undefined && shield.height >= 53 && shield.height <= hand.height + 0.5,
    figureRatio: figure && figure.height > 0 ? figure.width / figure.height : 0,
  };
}

function rows(device: string): GameEvent[] {
  const shield = { itemId: SHIELD, slot: "schild" as const, ilvl: 1, quality: 0 as const, bonus: { life: 12 } };
  const armor = { itemId: ARMOR, slot: "ruestung" as const, ilvl: 18, quality: 4 as const, uniqueId: "wellenschild", bonus: { life: 10, magicFind: 8 } };
  const gloves = { itemId: GLOVES, slot: "handschuhe" as const, ilvl: 1, quality: 0 as const, bonus: { dmg: 8 } };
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
      loot: [shield, armor, gloves],
    }),
    itemEvent({ personId: "Held2", deviceId: device, nowMs: NOW + 30, itemId: SHIELD, slot: "nebenhand" }),
    itemEvent({ personId: "Held2", deviceId: device, nowMs: NOW + 31, itemId: ARMOR, slot: "ruestung" }),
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
