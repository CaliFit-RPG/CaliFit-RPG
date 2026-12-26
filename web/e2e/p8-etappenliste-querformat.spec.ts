import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { missionEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

const VIEWPORTS = [
  { width: 412, height: 915, rows: 537.4, full: 6, goY: 695, goH: 84, goW: 356, scene: { w: 356, h: 295.8 } },
  { width: 412, height: 892, rows: 514.4, full: 6, goY: 672, goH: 84, goW: 356, scene: { w: 356, h: 272.8 } },
  { width: 360, height: 640, rows: 262.4, full: 3, goY: 420, goH: 84, goW: 304, scene: { w: 304, h: 199 } },
  { width: 915, height: 412, rows: 284, full: 3, goY: 356, goH: 48, goW: 464, scene: { w: 184, h: 196 } },
  { width: 740, height: 360, rows: 232, full: 3, goY: 304, goH: 48, goW: 464, scene: null },
] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("the stage list shows three full rows in landscape and keeps portrait", async ({ page }) => {
  test.setTimeout(180_000);
  await openWins(page);
  for (const size of VIEWPORTS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    const closed = await measureClosed(page);
    expect(closed.scene.display, `${size.width} zu`).toBe(size.scene === null ? "none" : "grid");
    if (size.scene !== null) {
      expect(Math.abs(closed.scene.w - size.scene.w)).toBeLessThanOrEqual(4);
      expect(Math.abs(closed.scene.h - size.scene.h)).toBeLessThanOrEqual(4);
    }
    expect(Math.abs(closed.go.y - (size.height <= 500 && size.width > size.height ? (size.width === 915 ? 224 : 138) : closed.go.y))).toBeLessThanOrEqual(4);
    await page.screenshot({ path: `${SHOTS}/p8-zu-${size.width}x${size.height}.png`, animations: "disabled" });

    await page.getByTestId("area-open").click();
    await page.getByTestId("area-1").click();
    await expect(page.getByTestId("mission-list")).toBeVisible();
    const open = await measureOpen(page);
    const where = `${size.width}x${size.height}`;
    expect(Math.abs(open.rows.h - size.rows), where).toBeLessThanOrEqual(4);
    expect(open.full, where).toBeGreaterThanOrEqual(size.full);
    expect(Math.abs(open.lineH - 72), where).toBeLessThanOrEqual(4);
    expect(open.go.h, where).toBeGreaterThanOrEqual(48);
    expect(Math.abs(open.go.h - size.goH), where).toBeLessThanOrEqual(4);
    expect(Math.abs(open.go.w - size.goW), where).toBeLessThanOrEqual(4);
    expect(Math.abs(open.go.y - size.goY), where).toBeLessThanOrEqual(4);
    expect(open.go.bottom, where).toBeLessThanOrEqual(size.height + 0.5);
    expect(open.back.h, where).toBeGreaterThanOrEqual(48);
    expect(open.back.w, where).toBeGreaterThanOrEqual(48);
    expect(open.hitLine, where).toMatch(/^mission-pick-/);
    expect(open.hitGo, where).toBe("mission-go");
    expect(open.overflow, where).toBeLessThanOrEqual(1);
    expect(open.outside, where).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/p8-offen-${size.width}x${size.height}.png`, animations: "disabled" });
    await page.getByTestId("mission-pick-20").evaluate((node) => node.scrollIntoView({ block: "nearest" }));
    const last = await page.getByTestId("mission-pick-20").evaluate((node) => {
      const box = node.getBoundingClientRect();
      const area = document.querySelector(".mission-list-rows")?.getBoundingClientRect();
      if (area === undefined) {
        return 0;
      }
      return Math.min(box.bottom, area.bottom) - Math.max(box.top, area.top);
    });
    expect(last, where).toBeGreaterThanOrEqual(48);
    await page.locator(".mission-list-rows").evaluate((node) => {
      node.scrollTop = 0;
    });

    if (size.height <= 500) {
      const line = await page.getByTestId("mission-pick-1").boundingBox();
      expect(line).not.toBeNull();
      await page.touchscreen.tap(line!.x + line!.width / 2, line!.y + line!.height / 2);
      await expect(page.getByTestId("mission-pick-1")).toHaveClass(/\bon\b/);
      await page.evaluate(() => {
        (window as unknown as { __califitFightHold: number }).__califitFightHold = 1;
      });
      const go = await page.getByTestId("mission-go").boundingBox();
      expect(go).not.toBeNull();
      await page.touchscreen.tap(go!.x + go!.width / 2, go!.y + go!.height / 2);
      await expect(page.getByTestId("mission-stage")).toBeVisible();
      await page.waitForFunction(() => (history.state as { califitMission?: number } | null)?.califitMission === 1);
      await page.goBack({ timeout: 5_000 });
      await expect(page.getByTestId("mission-stage")).toHaveCount(0);
      await page.getByTestId("mission-pick-back").click();
      await page.getByTestId("area-close").click();
    } else {
      await page.getByTestId("mission-pick-back").click();
      await page.getByTestId("area-close").click();
    }
    await expect(page.getByTestId("mission-list")).toHaveCount(0);
  }
});

async function measureClosed(page: Page): Promise<{ scene: { w: number; h: number; display: string }; go: { y: number } }> {
  return page.evaluate(() => {
    const scene = document.querySelector(".mission-scene");
    const sceneBox = scene?.getBoundingClientRect();
    const go = document.querySelector("[data-testid=mission-go]")?.getBoundingClientRect();
    return {
      scene: {
        w: sceneBox?.width ?? 0,
        h: sceneBox?.height ?? 0,
        display: scene instanceof Element ? getComputedStyle(scene).display : "none",
      },
      go: { y: go?.y ?? 0 },
    };
  });
}

async function measureOpen(page: Page): Promise<{
  rows: { h: number };
  full: number;
  lineH: number;
  go: { y: number; h: number; w: number; bottom: number };
  back: { w: number; h: number };
  hitLine: string;
  hitGo: string;
  overflow: number;
  outside: string[];
}> {
  return page.evaluate(() => {
    const sheet = document.querySelector(".mission-list");
    const sheetBox = sheet?.getBoundingClientRect();
    const rows = document.querySelector(".mission-list-rows");
    const rowsBox = rows?.getBoundingClientRect();
    const lines = [...document.querySelectorAll(".mission-line")];
    const full = lines.filter((node) => {
      const box = node.getBoundingClientRect();
      return rowsBox !== undefined && box.top >= rowsBox.top - 0.5 && box.bottom <= rowsBox.bottom + 0.5;
    }).length;
    const first = lines[0]?.getBoundingClientRect();
    const go = document.querySelector("[data-testid=mission-go]")?.getBoundingClientRect();
    const back = document.querySelector("[data-testid=mission-pick-back]")?.getBoundingClientRect();
    const owner = (x: number, y: number, test: (id: string) => boolean): string => {
      let node: Element | null = document.elementFromPoint(x, y);
      while (node !== null) {
        if (node instanceof HTMLElement && node.dataset.testid && test(node.dataset.testid)) {
          return node.dataset.testid;
        }
        node = node.parentElement;
      }
      return "";
    };
    const outside: string[] = [];
    if (sheet instanceof HTMLElement && sheetBox !== undefined) {
      for (const node of sheet.querySelectorAll("*")) {
        if (!(node instanceof HTMLElement)) {
          continue;
        }
        const shown = getComputedStyle(node);
        if (shown.display === "none" || shown.visibility === "hidden") {
          continue;
        }
        const box = node.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) {
          continue;
        }
        let clipped = false;
        let parent = node.parentElement;
        while (parent !== null && parent !== sheet) {
          const parentStyle = getComputedStyle(parent);
          if (parentStyle.overflowX !== "visible" || parentStyle.overflowY !== "visible") {
            clipped = true;
            break;
          }
          parent = parent.parentElement;
        }
        if (clipped) {
          continue;
        }
        if (box.left < sheetBox.left - 0.5 || box.right > sheetBox.right + 0.5) {
          outside.push(node.dataset.testid || node.className || node.tagName);
        }
      }
    }
    return {
      rows: { h: rowsBox?.height ?? 0 },
      full,
      lineH: first?.height ?? 0,
      go: { y: go?.y ?? 0, h: go?.height ?? 0, w: go?.width ?? 0, bottom: go?.bottom ?? 0 },
      back: { w: back?.width ?? 0, h: back?.height ?? 0 },
      hitLine: first === undefined ? "" : owner(first.x + first.width / 2, first.y + first.height / 2, (id) => id.startsWith("mission-pick-")),
      hitGo: go === undefined ? "" : owner(go.x + go.width / 2, go.y + go.height / 2, (id) => id === "mission-go"),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      outside: outside.slice(0, 6),
    };
  });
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

async function openWins(page: Page): Promise<void> {
  await freshWho(page);
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  const start = Date.now() - 168 * 3_600_000;
  const events = Array.from({ length: 12 }, (_, index) =>
    missionEvent({
      personId: "Held2",
      deviceId: "01MEMBMEMBMEMBMEMBMEMBMEMB",
      nowMs: start + index * 1_000,
      stage: index + 1,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: false,
    }),
  );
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
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("mission-pouch")).toHaveAttribute("data-state", "ready");
}
