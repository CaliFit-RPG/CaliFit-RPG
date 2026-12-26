import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

const SIZES = [
  { width: 412, height: 915, y: 695, h: 84, control: 56 },
  { width: 412, height: 892, y: 672, h: 84, control: 56 },
  // Frage 3, Variante V2: Los! steht in der Zeile neben −/Stufe/+, 142×56.
  { width: 360, height: 640, y: 448, h: 56, control: 56 },
  // Frage 12: Szenen-Spalte, Los! 224×48, − und + je 56×48. 740×360 bleibt beim 0.8.4-Raster.
  { width: 915, height: 412, y: 224, h: 48, control: 48 },
  { width: 740, height: 360, y: null, h: 84, control: 56 },
] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("Los stays above the band and a touch starts the fight", async ({ page }) => {
  test.setTimeout(180_000);
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-quests").click();
  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await expect(page.getByTestId("mission-page")).toBeVisible();
    await expect(page.getByTestId("mission-list")).toHaveCount(0);
    const main = await measureGo(page);
    console.log(`los ${size.width}x${size.height} ${JSON.stringify(brief(main))}`);
    expect(main.overflow).toBeLessThanOrEqual(1);
    expect(main.go.h).toBeGreaterThanOrEqual(size.h - 0.5);
    expect(main.go.bottom).toBeLessThanOrEqual(main.bandTop - 4 + 0.5);
    expect(main.areaBottom).toBeLessThanOrEqual(main.bandTop + 0.5);
    expect(main.hit).toMatch(/mission-go|button/);
    if (size.height <= 500) {
      expect(main.page).not.toBeNull();
      expect(main.go.right).toBeLessThanOrEqual(main.page!.right - 8);
      expect(main.area.h).toBeLessThanOrEqual(84.5);
      expect(main.area.h).toBeGreaterThanOrEqual(48);
      expect(main.minus.w).toBeGreaterThanOrEqual(size.control - 0.5);
      expect(main.minus.h).toBeGreaterThanOrEqual(size.control - 0.5);
      expect(main.plus.w).toBeGreaterThanOrEqual(size.control - 0.5);
      expect(main.plus.h).toBeGreaterThanOrEqual(size.control - 0.5);
      for (const child of main.children) {
        if (child.clipped) continue;
        expect(child.left, child.name).toBeGreaterThanOrEqual(main.page!.left - 0.5);
        expect(child.right, child.name).toBeLessThanOrEqual(main.page!.right + 0.5);
      }
      const column = main.pick.h + main.rowGap + main.area.h;
      const inner = main.page!.h - main.padTop - main.padBottom;
      expect(column, `${column} gegen ${inner}`).toBeLessThanOrEqual(inner + 0.5);
    }
    if (size.y !== null) {
      expect(Math.abs(main.go.y - size.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(main.go.h - size.h)).toBeLessThanOrEqual(1);
    }
    if (size.height <= 500) {
      await page.screenshot({ path: `${SHOTS}/p6-los-haupt-${size.width}x${size.height}.png`, animations: "disabled" });
    }
    await page.evaluate(() => {
      (window as unknown as { __califitFightHold: number }).__califitFightHold = 1;
    });
    await page.touchscreen.tap(main.go.x + main.go.w / 2, main.go.y + main.go.h / 2);
    await expect(page.getByTestId("mission-stage")).toBeVisible();
    await page.waitForFunction(() => (history.state as { califitMission?: number } | null)?.califitMission === 1);
    await page.goBack();
    await expect(page.getByTestId("mission-go")).toBeVisible();
    await expect(page.getByTestId("mission-stage")).toHaveCount(0);

    await page.getByTestId("area-open").click();
    await page.getByTestId("area-1").click();
    await expect(page.getByTestId("mission-list")).toBeVisible();
    const listed = await measureGo(page);
    console.log(`liste ${size.width}x${size.height} ${JSON.stringify(brief(listed))}`);
    expect(listed.overflow).toBeLessThanOrEqual(1);
    expect(listed.go.h).toBeGreaterThanOrEqual(48);
    expect(listed.hit).toMatch(/mission-go|button/);
    if (size.height <= 500) {
      expect(listed.go.y).toBeGreaterThanOrEqual(-0.5);
      expect(listed.go.bottom).toBeLessThanOrEqual(size.height + 0.5);
    } else {
      expect(listed.go.bottom).toBeLessThanOrEqual(listed.bandTop - 4 + 0.5);
    }
    if (size.height <= 500) {
      await page.screenshot({ path: `${SHOTS}/p6-los-${size.width}x${size.height}.png`, animations: "disabled" });
    }
    await page.getByTestId("mission-pick-back").click();
    await page.getByTestId("area-close").click();
    await expect(page.getByTestId("mission-list")).toHaveCount(0);
  }
});

type Box = { x: number; y: number; w: number; h: number; right: number; bottom: number; left: number };

function brief(measured: Awaited<ReturnType<typeof measureGo>>): Record<string, unknown> {
  const { children, ...rest } = measured;
  const open = children.filter((child) => !child.clipped && measured.page !== null && (child.left < measured.page.left - 0.5 || child.right > measured.page.right + 0.5));
  return { ...rest, open };
}

async function measureGo(page: Page): Promise<{
  go: Box;
  bandTop: number;
  overflow: number;
  hit: string;
  areaBottom: number;
  area: Box;
  page: { left: number; right: number; top: number; h: number } | null;
  children: { name: string; left: number; right: number; clipped: boolean }[];
  bar: Box;
  minus: { w: number; h: number };
  plus: { w: number; h: number };
  pick: { h: number };
  rowGap: number;
  padTop: number;
  padBottom: number;
}> {
  return page.evaluate(() => {
    const boxOf = (node: Element | null | undefined): Box => {
      const box = node?.getBoundingClientRect();
      if (box === undefined) {
        return { x: 0, y: 0, w: 0, h: 0, right: 0, bottom: 0, left: 0 };
      }
      return { x: box.x, y: box.y, w: box.width, h: box.height, right: box.right, bottom: box.bottom, left: box.left };
    };
    const goNode = document.querySelector("[data-testid=mission-go]");
    const go = boxOf(goNode);
    const band = document.querySelector(".band-wrap")?.getBoundingClientRect();
    const pageNode = document.querySelector("[data-testid=mission-page]");
    const pageBox = pageNode?.getBoundingClientRect();
    const area = boxOf(document.querySelector(".area-open"));
    if (band === undefined) {
      return {
        go,
        bandTop: 0,
        overflow: 99,
        hit: "",
        areaBottom: 0,
        area,
        page: null,
        children: [],
        bar: boxOf(null),
        minus: { w: 0, h: 0 },
        plus: { w: 0, h: 0 },
        pick: { h: 0 },
        rowGap: 0,
        padTop: 0,
        padBottom: 0,
      };
    }
    let hit: Element | null = document.elementFromPoint(go.x + go.w / 2, go.y + go.h / 2);
    let name = "";
    while (hit !== null) {
      if (hit instanceof HTMLElement && hit.dataset.testid === "mission-go") {
        name = "mission-go";
        break;
      }
      hit = hit.parentElement;
    }
    const children: { name: string; left: number; right: number; clipped: boolean }[] = [];
    if (pageNode instanceof HTMLElement && pageBox !== undefined) {
      const seen = pageNode.querySelectorAll("*");
      for (const node of seen) {
        if (!(node instanceof Element)) {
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
        while (parent !== null && parent !== pageNode) {
          const parentStyle = getComputedStyle(parent);
          const clips = parentStyle.overflowX !== "visible" || parentStyle.overflowY !== "visible";
          if (clips) {
            const parentBox = parent.getBoundingClientRect();
            if (parentBox.left >= pageBox.left - 0.5 && parentBox.right <= pageBox.right + 0.5) {
              clipped = true;
              break;
            }
          }
          parent = parent.parentElement;
        }
        const label = node instanceof HTMLElement && node.dataset.testid ? node.dataset.testid : node.getAttribute("class")?.slice(0, 40) || node.tagName;
        children.push({ name: label, left: box.left, right: box.right, clipped });
      }
    }
    const style = pageNode instanceof HTMLElement ? getComputedStyle(pageNode) : null;
    const pick = document.querySelector(".mission-pick");
    const pickStyle = pick instanceof HTMLElement ? getComputedStyle(pick) : null;
    return {
      go,
      bandTop: band.top,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      hit: name,
      areaBottom: area.bottom,
      area,
      page: pageBox === undefined ? null : { left: pageBox.left, right: pageBox.right, top: pageBox.top, h: pageBox.height },
      children,
      bar: boxOf(document.querySelector(".mission-bar")),
      minus: boxOf(document.querySelector("[data-testid=mission-minus]")),
      plus: boxOf(document.querySelector("[data-testid=mission-plus]")),
      pick: { h: pick?.getBoundingClientRect().height ?? 0 },
      rowGap: Number.parseFloat(style?.rowGap ?? "0") || Number.parseFloat(pickStyle?.rowGap ?? "0") || 0,
      padTop: Number.parseFloat(style?.paddingTop ?? "0") || 0,
      padBottom: Number.parseFloat(style?.paddingBottom ?? "0") || 0,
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
