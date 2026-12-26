import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { missionEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";

const VIEWPORTS = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
  { width: 915, height: 412 },
  { width: 740, height: 360 },
] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("idle layout keeps the hero inside the scene on every viewport", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openAsleep(page);
  for (const size of VIEWPORTS) {
    await page.setViewportSize(size);
    const box = await measure(page);
    expect(box.heroes, `${size.width}x${size.height} asleep`).toBe(1);
    expect(box.heroSvgs, `${size.width}x${size.height} asleep`).toBe(1);
    assertLayout(size, box, "asleep");
  }

  await openWins(page);
  for (const size of VIEWPORTS) {
    await page.setViewportSize(size);
    const box = await measure(page);
    expect(box.heroes, `${size.width}x${size.height} wins`).toBe(1);
    expect(box.heroSvgs, `${size.width}x${size.height} wins`).toBe(1);
    assertLayout(size, box, "wins");
    await page.screenshot({ path: `${SHOTS}/p7-idle-${size.width}x${size.height}.png`, animations: "disabled" });
    await tapTargets(page, size, box);
  }

  await openAsleep(page);
  for (const size of [
    { width: 412, height: 915, rows: 537.4, full: 6 },
    { width: 915, height: 412, rows: 284, full: 3 },
    { width: 740, height: 360, rows: 232, full: 3 },
  ] as const) {
    await page.setViewportSize(size);
    await page.getByTestId("area-open").click();
    await page.getByTestId("area-1").click();
    await expect(page.getByTestId("mission-list")).toBeVisible();
    const rows = await page.locator(".mission-list-rows").evaluate((node) => node.getBoundingClientRect().height);
    const full = await page.locator(".mission-line").evaluateAll((nodes) => {
      const area = document.querySelector(".mission-list-rows")?.getBoundingClientRect();
      if (area === undefined) {
        return 0;
      }
      return nodes.filter((node) => {
        const box = node.getBoundingClientRect();
        return box.top >= area.top - 0.5 && box.bottom <= area.bottom + 0.5 && box.height >= 68;
      }).length;
    });
    const go = await page.getByTestId("mission-go").boundingBox();
    expect(Math.abs(rows - size.rows), `${size.width}x${size.height}`).toBeLessThanOrEqual(4);
    expect(full, `${size.width}x${size.height}`).toBeGreaterThanOrEqual(size.full);
    expect(go?.height ?? 0).toBeGreaterThanOrEqual(48);
    await page.getByTestId("mission-pick-back").click();
    await page.getByTestId("area-close").click();
    await expect(page.getByTestId("mission-list")).toHaveCount(0);
  }
});

function assertLayout(
  size: { width: number; height: number },
  box: Layout,
  state: string,
): void {
  const where = `${state} ${size.width}x${size.height}`;
  expect(box.overflow, where).toBeLessThanOrEqual(1);
  expect(box.page, where).not.toBeNull();
  for (const child of box.edges) {
    expect(child.left, `${where} ${child.name}`).toBeGreaterThanOrEqual(box.page.left - 0.5);
    expect(child.right, `${where} ${child.name}`).toBeLessThanOrEqual(box.page.right + 0.5);
  }
  expect(box.hitGo, where).toBe("mission-go");
  expect(box.hitArea, where).toBe("area-open");
  expect(box.minus.w, where).toBeGreaterThanOrEqual(48);
  expect(box.minus.h, where).toBeGreaterThanOrEqual(48);
  expect(box.plus.w, where).toBeGreaterThanOrEqual(48);
  expect(box.plus.h, where).toBeGreaterThanOrEqual(48);
  expect(box.go.w, where).toBeGreaterThanOrEqual(48);
  expect(box.go.h, where).toBeGreaterThanOrEqual(48);
  expect(box.area.w, where).toBeGreaterThanOrEqual(48);
  expect(box.area.h, where).toBeGreaterThanOrEqual(48);
  expect(box.tab.h, where).toBeGreaterThanOrEqual(48);
  expect(box.go.bottom, where).toBeLessThanOrEqual(box.bandTop - 4 + 0.5);

  if (size.width === 412 && size.height === 915) {
    expect(box.scene.w, where).toBeGreaterThanOrEqual(352);
    expect(box.scene.h, where).toBeGreaterThanOrEqual(291.8);
    expect(box.hero.w, where).toBeGreaterThanOrEqual(145);
    expect(box.hero.h, where).toBeGreaterThanOrEqual(192);
    expect(Math.abs(box.go.y - 695), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.go.h - 84), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.go.w - 356), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.bar.h - 52), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.area.h - 91.2), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.trail.h - 58), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.level.h - 64), where).toBeLessThanOrEqual(0.6);
  }
  if (size.width === 412 && size.height === 892) {
    expect(box.scene.h, where).toBeGreaterThanOrEqual(268.8);
    expect(box.hero.w, where).toBeGreaterThanOrEqual(138);
    expect(box.hero.h, where).toBeGreaterThanOrEqual(183);
    expect(Math.abs(box.go.y - 672), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.go.h - 84), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.bar.h - 52), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.area.h - 91.2), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.trail.h - 58), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.level.h - 64), where).toBeLessThanOrEqual(0.6);
  }
  if (size.width === 360 && size.height === 640) {
    expect(box.scene.h, where).toBeGreaterThanOrEqual(194.8);
    expect(box.hero.h, where).toBeGreaterThanOrEqual(120);
    expect(box.area.h, where).toBeLessThanOrEqual(61.2);
    expect(Math.abs(box.bar.h - 44), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.trail.h - 40), where).toBeLessThanOrEqual(0.6);
    expect(Math.abs(box.go.w - 142), where).toBeLessThanOrEqual(4);
    expect(Math.abs(box.go.h - 56), where).toBeLessThanOrEqual(4);
    expect(Math.abs(box.go.y - 448), where).toBeLessThanOrEqual(4);
    const sum = box.bar.h + box.area.h + box.scene.h + box.trail.h + box.go.h + 24;
    expect(Math.abs(sum - 420), where).toBeLessThanOrEqual(1);
  }
  if (size.width === 915 && size.height === 412) {
    expect(box.scene.w, where).toBeGreaterThanOrEqual(180);
    expect(box.scene.h, where).toBeGreaterThanOrEqual(192);
    expect(box.hero.w, where).toBeGreaterThanOrEqual(87);
    expect(box.hero.h, where).toBeGreaterThanOrEqual(116);
    expect(box.scene.right, where).toBeLessThanOrEqual(box.bar.left + 0.5);
    expect(Math.abs(box.go.w - 224), where).toBeLessThanOrEqual(4);
    expect(Math.abs(box.go.h - 48), where).toBeLessThanOrEqual(4);
    expect(Math.abs(box.go.y - 224), where).toBeLessThanOrEqual(4);
    expect(box.go.bottom, where).toBeLessThanOrEqual(292);
    expect(Math.abs(box.area.h - 48), where).toBeLessThanOrEqual(4);
    expect(Math.abs(box.pick.h - 48), where).toBeLessThanOrEqual(4);
  }
  if (size.width === 740 && size.height === 360) {
    expect(box.scene.display, where).toBe("none");
    expect(Math.abs(box.go.w - 201), where).toBeLessThanOrEqual(1);
    expect(Math.abs(box.go.h - 84), where).toBeLessThanOrEqual(1);
    expect(Math.abs(box.go.y - 138), where).toBeLessThanOrEqual(1);
    expect(box.go.bottom, where).toBeLessThanOrEqual(240);
    const column = box.pick.h + box.rowGap + box.area.h;
    expect(column, where).toBeLessThanOrEqual(152);
  }

  if (box.scene.display !== "none") {
    expect(box.hero.y, where).toBeGreaterThanOrEqual(box.scene.y - 0.5);
    expect(box.hero.bottom, where).toBeLessThanOrEqual(box.scene.bottom + 0.5);
    expect(box.hero.x, where).toBeGreaterThanOrEqual(box.scene.x - 0.5);
    expect(box.hero.right, where).toBeLessThanOrEqual(box.scene.right + 0.5);
    expect(box.pouch.h, where).toBeGreaterThanOrEqual(48);
    expect(box.pouch.bottom, where).toBeLessThanOrEqual(box.hero.y + 0.5);
    expect(box.pouch.y, where).toBeGreaterThanOrEqual(box.scene.y - 0.5);
    expect(box.pouch.right, where).toBeLessThanOrEqual(box.scene.right + 0.5);
    if (state === "wins") {
      expect(box.hitPouch, where).toBe("mission-pouch");
    }
  }
}

async function tapTargets(
  page: Page,
  size: { width: number; height: number },
  box: Layout,
): Promise<void> {
  const pouchVisible = box.pouch.display !== "none" && box.pouch.h > 0;
  if (pouchVisible) {
    const goldBefore = await page.getByTestId("mission-gold").innerText();
    await page.touchscreen.tap(box.pouch.x + box.pouch.w / 2, box.pouch.y + box.pouch.h / 2);
    await expect(page.getByTestId("mission-pouch")).toHaveCount(0);
    await expect(page.getByTestId("mission-gold")).not.toHaveText(goldBefore, { timeout: 2_000 });
  }
  await page.touchscreen.tap(box.area.x + box.area.w / 2, box.area.y + box.area.h / 2);
  await expect(page.getByTestId("area-1")).toBeVisible();
  await page.getByTestId("area-close").click();
  await expect(page.getByTestId("area-1")).toHaveCount(0);
  await page.evaluate(() => {
    (window as unknown as { __califitFightHold: number }).__califitFightHold = 1;
  });
  await page.touchscreen.tap(box.go.x + box.go.w / 2, box.go.y + box.go.h / 2);
  await expect(page.getByTestId("mission-stage")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("mission-go")).toBeVisible();
  if (pouchVisible) {
    await openWins(page);
    await page.setViewportSize(size);
  }
}

type Box = { x: number; y: number; w: number; h: number; right: number; bottom: number; left: number; display: string };

type Layout = {
  page: { left: number; right: number };
  scene: Box;
  hero: Box;
  pouch: Box;
  go: Box;
  bar: Box;
  area: Box;
  trail: Box;
  pick: Box;
  level: Box;
  minus: Box;
  plus: Box;
  tab: Box;
  bandTop: number;
  overflow: number;
  rowGap: number;
  heroes: number;
  heroSvgs: number;
  hitGo: string;
  hitPouch: string;
  hitArea: string;
  edges: { name: string; left: number; right: number }[];
};

async function measure(page: Page): Promise<Layout> {
  return page.evaluate(() => {
    const boxOf = (node: Element | null): Box => {
      const box = node?.getBoundingClientRect();
      const display = node instanceof Element ? getComputedStyle(node).display : "none";
      if (box === undefined) {
        return { x: 0, y: 0, w: 0, h: 0, right: 0, bottom: 0, left: 0, display };
      }
      return { x: box.x, y: box.y, w: box.width, h: box.height, right: box.right, bottom: box.bottom, left: box.left, display };
    };
    const testId = (x: number, y: number, id: string): string => {
      let hit: Element | null = document.elementFromPoint(x, y);
      while (hit !== null) {
        if (hit instanceof HTMLElement && hit.dataset.testid === id) {
          return id;
        }
        hit = hit.parentElement;
      }
      return "";
    };
    const pageNode = document.querySelector("[data-testid=mission-page]");
    const pageBox = pageNode?.getBoundingClientRect();
    const go = boxOf(document.querySelector("[data-testid=mission-go]"));
    const pouch = boxOf(document.querySelector("[data-testid=mission-pouch]"));
    const area = boxOf(document.querySelector(".area-open"));
    const scene = boxOf(document.querySelector(".mission-scene"));
    const names = [".mission-bar", ".area-open", ".mission-scene", ".mission-trail", ".mission-go", ".mission-hero", "[data-testid=mission-pouch]"];
    const edges = names
      .map((name) => {
        const node = document.querySelector(name);
        if (node === null || getComputedStyle(node).display === "none") {
          return null;
        }
        const box = node.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) {
          return null;
        }
        return { name, left: box.left, right: box.right };
      })
      .filter((edge): edge is { name: string; left: number; right: number } => edge !== null);
    const style = pageNode instanceof HTMLElement ? getComputedStyle(pageNode) : null;
    return {
      page: { left: pageBox?.left ?? 0, right: pageBox?.right ?? 0 },
      scene,
      hero: boxOf(document.querySelector(".mission-hero")),
      pouch,
      go,
      bar: boxOf(document.querySelector(".mission-bar")),
      area,
      trail: boxOf(document.querySelector(".mission-trail")),
      pick: boxOf(document.querySelector(".mission-pick")),
      level: boxOf(document.querySelector(".mission-level")),
      minus: boxOf(document.querySelector("[data-testid=mission-minus]")),
      plus: boxOf(document.querySelector("[data-testid=mission-plus]")),
      tab: boxOf(document.querySelector("[data-testid=nav-quests]")),
      bandTop: document.querySelector(".band-wrap")?.getBoundingClientRect().top ?? 0,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      rowGap: Number.parseFloat(style?.rowGap ?? "0") || 0,
      heroes: document.querySelectorAll(".mission-hero").length,
      heroSvgs: document.querySelectorAll(".mission-hero svg").length,
      hitGo: testId(go.x + go.w / 2, go.y + go.h / 2, "mission-go"),
      hitPouch: pouch.display === "none" ? "" : testId(pouch.x + pouch.w / 2, pouch.y + pouch.h / 2, "mission-pouch"),
      hitArea: testId(area.x + area.w / 2, area.y + area.h / 2, "area-open"),
      edges,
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

async function openAsleep(page: Page): Promise<void> {
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("mission-page")).toBeVisible();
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
