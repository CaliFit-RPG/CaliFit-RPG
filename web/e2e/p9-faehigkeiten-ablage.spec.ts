import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, type GameEvent } from "../src/engine";
import type { SkillId } from "../src/game/skills";
import { skillLoadoutEvent, skillUnlockEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

const PORTRAIT = [
  { width: 412, height: 915, pageH: 715, trayW: 356, slotW: 80.5, cardW: 113.3, full: 10, partial: 0, scrolls: false },
  { width: 412, height: 892, pageH: 692, trayW: 356, slotW: 80.5, cardW: 113.3, full: 10, partial: 0, scrolls: false },
  { width: 360, height: 640, pageH: 440, trayW: 304, slotW: 67.5, cardW: 96, full: 6, partial: 3, scrolls: true },
] as const;

test("the tray stays put and the grid drops placed skills", async ({ page }) => {
  test.setTimeout(180_000);
  await openBoard(page, false);
  for (const size of PORTRAIT) {
    await page.setViewportSize({ width: size.width, height: size.height });
    const box = await readBoard(page);
    if (box === null) {
      throw new Error("Ablage");
    }
    expect(Math.abs(box.page.h - size.pageH)).toBeLessThanOrEqual(4);
    expect(Math.abs(box.tray.w - size.trayW)).toBeLessThanOrEqual(4);
    expect(Math.abs(box.tray.h - 122)).toBeLessThanOrEqual(4);
    expect(box.slot.w).toBeGreaterThanOrEqual(size.slotW - 0.5);
    expect(Math.abs(box.slot.h - 96)).toBeLessThanOrEqual(4);
    expect(box.grid.y - box.tray.bottom).toBeGreaterThanOrEqual(24);
    expect(box.grid.y - box.tray.bottom).toBeLessThanOrEqual(32);
    expect(Math.abs(box.card.w - size.cardW)).toBeLessThanOrEqual(4);
    expect(Math.abs(box.card.h - 96)).toBeLessThanOrEqual(4);
    expect(box.cards).toBe(10);
    expect(box.placedInGrid).toBe(0);
    expect(box.full).toBe(size.full);
    expect(box.partial).toBe(size.partial);
    expect(box.lockedFace).toBeLessThanOrEqual(0.5);
    expect(box.lockedWord).toBeGreaterThanOrEqual(0.7);
    expect(box.ownedFace).toBe(1);
    expect(box.overflow).toBeLessThanOrEqual(1);
    expect(box.hitSlot).toMatch(/^skill-slot-/);
    expect(box.hitCard).toMatch(/^skill-card-/);
    expect(box.hitBack).toBe("skill-back");
    expect(box.back.h).toBeGreaterThanOrEqual(48);
    if (size.scrolls) {
      await page.locator(".skill-board").evaluate((node) => {
        node.scrollTop = 120;
      });
      const stuck = await readBoard(page);
      if (stuck === null) {
        throw new Error("Ablage");
      }
      expect(Math.abs(stuck.head.y - box.head.y)).toBeLessThanOrEqual(1);
      await page.locator(".skill-board").evaluate((node) => {
        node.scrollTop = 0;
      });
    } else {
      expect(box.scrollHeight - box.clientHeight).toBeLessThanOrEqual(4);
    }
    await page.screenshot({ path: `${SHOTS}/p9-ablage-mittel-${size.width}x${size.height}.png`, animations: "disabled" });
  }

  await openBoard(page, true);
  for (const size of [
    { width: 412, height: 915, trayW: 356, slotW: 80.5 },
    { width: 360, height: 640, trayW: 304, slotW: 67.5 },
  ] as const) {
    await page.setViewportSize({ width: size.width, height: size.height });
    const full = await readBoard(page);
    if (full === null) {
      throw new Error("Ablage");
    }
    expect(full.cards).toBe(8);
    expect(full.placedInGrid).toBe(0);
    expect(Math.abs(full.tray.w - size.trayW)).toBeLessThanOrEqual(4);
    expect(Math.abs(full.tray.h - 123.9)).toBeLessThanOrEqual(4);
    expect(full.slot.w).toBeGreaterThanOrEqual(size.slotW - 0.5);
    expect(Math.abs(full.slot.h - 96)).toBeLessThanOrEqual(4);
    expect(full.slot.h).toBeGreaterThanOrEqual(48);
    expect(full.back.h).toBeGreaterThanOrEqual(48);
    expect(full.overflow).toBeLessThanOrEqual(1);
    const thunder = await page.getByTestId("skill-slot-3").evaluate((button) => {
      const label = button.querySelector("b");
      const node = label?.firstChild;
      const tops = new Set<number>();
      if (node instanceof Text) {
        const range = document.createRange();
        for (let index = 0; index < node.data.length; index += 1) {
          if (node.data[index] === "\u00ad") {
            continue;
          }
          range.setStart(node, index);
          range.setEnd(node, index + 1);
          const box = range.getBoundingClientRect();
          if (box.width > 0) {
            tops.add(Math.round(box.top));
          }
        }
      }
      return {
        text: label?.textContent ?? "",
        lines: tops.size,
        aria: button.getAttribute("aria-label") ?? "",
      };
    });
    expect(thunder.text).toBe("Donner\u00adschlag");
    expect(thunder.lines).toBe(2);
    expect(thunder.aria).toBe("Donnerschlag, Platz 4 von 4");
    if (size.width === 412) {
      expect(full.full).toBeGreaterThanOrEqual(8);
    }
    await page.screenshot({ path: `${SHOTS}/p9-ablage-voll-${size.width}x${size.height}.png`, animations: "disabled" });
  }
});

async function openBoard(page: Page, filled: boolean): Promise<void> {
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
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  const events: GameEvent[] = [
    skillUnlockEvent({ personId: "Held1", deviceId: "01ADMNADMNADMNADMNADMNADMN", nowMs: 1_700_000_000_000, skillId: "spurt", goldSpent: 400 }),
  ];
  if (filled) {
    events.push(
      skillUnlockEvent({ personId: "Held1", deviceId: "01ADMNADMNADMNADMNADMNADMN", nowMs: 1_700_000_000_100, skillId: "wirbel", goldSpent: 500 }),
      skillUnlockEvent({ personId: "Held1", deviceId: "01ADMNADMNADMNADMNADMNADMN", nowMs: 1_700_000_000_200, skillId: "donnerschlag", goldSpent: 900 }),
      skillLoadoutEvent({
        personId: "Held1",
        deviceId: "01ADMNADMNADMNADMNADMNADMN",
        nowMs: 1_700_000_000_300,
        slots: ["charge", "breath", "wirbel", "donnerschlag"] satisfies SkillId[],
      }),
    );
  }
  const rows = events.map((event) => ({ id: event.id, body: canonicalEventJson(event) }));
  await page.evaluate(async (stored) => {
    await new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readwrite");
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
  await page.getByTestId("nav-skills").click();
  await expect(page.getByTestId("skill-board")).toBeVisible();
  await expect(page.getByTestId("skill-card-charge")).toHaveCount(0);
}

async function readBoard(page: Page) {
  return page.evaluate(() => {
    const round = (value: number) => Math.round(value * 10) / 10;
    const board = document.querySelector(".skill-board");
    const head = document.querySelector(".skill-board-head");
    const tray = document.querySelector(".skill-board-slots");
    const grid = document.querySelector(".skill-board-grid");
    const slot = document.querySelector(".skill-place");
    const card = document.querySelector(".skill-offer");
    const back = document.querySelector("[data-testid=skill-back]");
    if (!(board instanceof HTMLElement) || head === null || tray === null || grid === null || slot === null || card === null || back === null) {
      return null;
    }
    const view = board.getBoundingClientRect();
    const trayBox = tray.getBoundingClientRect();
    const cards = [...grid.querySelectorAll(".skill-offer")];
    let full = 0;
    let partial = 0;
    for (const node of cards) {
      const rect = node.getBoundingClientRect();
      const seen = Math.min(rect.bottom, view.bottom) - Math.max(rect.top, view.top);
      if (rect.top >= view.top - 0.5 && rect.bottom <= view.bottom + 0.5) {
        full += 1;
      } else if (seen > 1) {
        partial += 1;
      }
    }
    const locked = grid.querySelector(".skill-offer.is-locked");
    const owned = grid.querySelector(".skill-offer.is-owned");
    const faceOf = (node: Element | null) => (node?.querySelector(".skill-face") instanceof HTMLElement ? Number.parseFloat(getComputedStyle(node.querySelector(".skill-face") as HTMLElement).opacity) : 0);
    const wordOf = (node: Element | null) => (node?.querySelector("b") instanceof HTMLElement ? Number.parseFloat(getComputedStyle(node.querySelector("b") as HTMLElement).opacity) : 0);
    const hit = (node: Element) => {
      const rect = node.getBoundingClientRect();
      const found = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return found?.closest("[data-testid]")?.getAttribute("data-testid") ?? "";
    };
    const slotBox = slot.getBoundingClientRect();
    const cardBox = card.getBoundingClientRect();
    const backBox = back.getBoundingClientRect();
    return {
      page: { h: round(view.height) },
      head: { y: round(head.getBoundingClientRect().y), h: round(head.getBoundingClientRect().height) },
      tray: { w: round(trayBox.width), h: round(trayBox.height), bottom: round(trayBox.bottom) },
      slot: { w: round(slotBox.width), h: round(slotBox.height) },
      grid: { y: round(grid.getBoundingClientRect().y) },
      card: { w: round(cardBox.width), h: round(cardBox.height) },
      cards: cards.length,
      placedInGrid: cards.filter((node) => node.classList.contains("is-in")).length,
      full,
      partial,
      lockedFace: faceOf(locked),
      lockedWord: wordOf(locked),
      ownedFace: faceOf(owned),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      scrollHeight: board.scrollHeight,
      clientHeight: board.clientHeight,
      hitSlot: hit(slot),
      hitCard: hit(card),
      hitBack: hit(back),
      back: { h: round(backBox.height) },
    };
  });
}
