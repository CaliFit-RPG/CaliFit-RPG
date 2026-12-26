import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { canonicalEventJson, displayXp, plusDays, sportTotals, today, board, type Exercise, type GameEvent, type PersonId } from "../src/engine";
import { goldFound } from "../src/game/project-game";
import { formatBoardValue, missionRankValue, type BoardMetric } from "../src/ui/board-model";
import { exerciseEvent, missionEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const DEVICE = "01ADMNADMNADMNADMNADMNADMN";
const TABS = ["xp", "mission", "gold", "PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"] as const;
const PERIODS = ["week", "month", "year", "all"] as const;
const VIEWPORTS = [
  { width: 412, height: 915, landscape: false },
  { width: 412, height: 892, landscape: false },
  { width: 360, height: 640, landscape: false },
  { width: 915, height: 412, landscape: true },
  { width: 740, height: 360, landscape: true },
] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("eight lists across five viewports stay inside the page", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  const external: string[] = [];
  const writes: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
      external.push(`${request.method()} ${url.origin}${url.pathname}`);
    }
    if (request.method() !== "GET") {
      writes.push(`${request.method()} ${url.pathname}`);
    }
  });

  const day = today();
  const events = sampleEvents(day);
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await seed(page, events);
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("screen-board")).toBeVisible();
  await expect(page.getByTestId("board-tab-days")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("period-all")).toHaveAttribute("aria-pressed", "true");

  const xpLine = board("Held1", events, day);
  for (const size of VIEWPORTS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.getByTestId("board-tab-xp").click();
    await page.getByTestId("period-week").click();
    const geometry = await measure(page);
    console.log(`board ${size.width}x${size.height} ${JSON.stringify(geometry)}`);
    expect(geometry.overflow).toBeLessThanOrEqual(1);
    expect(geometry.tabCount).toBe(8);
    for (const tab of geometry.tabs) {
      expect(tab.h).toBeGreaterThanOrEqual(48 - 0.5);
      expect(tab.w).toBeGreaterThanOrEqual((size.landscape ? 48 : 57) - 0.5);
      expect(tab.left).toBeGreaterThanOrEqual(geometry.screen.left - 0.5);
      expect(tab.right).toBeLessThanOrEqual(geometry.screen.right + 0.5);
    }
    if (!size.landscape) {
      expect(geometry.rows).toBe(2);
      for (const row of geometry.people) {
        expect(row.h).toBeLessThanOrEqual(88.5);
      }
    } else {
      expect(geometry.rows).toBe(1);
    }
    const gap = geometry.tabs[3].left - geometry.tabs[2].right;
    if (size.landscape) {
      expect(gap).toBeGreaterThanOrEqual(7);
    }

    await page.getByTestId("board-tab-gold").click();
    await page.getByTestId("period-week").click();
    await page.getByTestId("board-tab-mission").click();
    await expect(page.getByTestId("period-all")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("period-week")).toBeDisabled();
    await page.getByTestId("board-tab-gold").click();
    await expect(page.getByTestId("period-week")).toHaveAttribute("aria-pressed", "true");

    await page.getByTestId("board-tab-xp").click();
    await expect(page.getByTestId("board-xp-Held1")).toHaveText(`${displayXp(xpLine.periods.week)} XP`);
    await expect(page.getByTestId("board-value-Held1")).toHaveCount(0);

    for (const tab of TABS) {
      await page.getByTestId(`board-tab-${tab}`).click();
      await expect(page.getByTestId(`board-tab-${tab}`)).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId(`board-tab-${tab}`)).toHaveAttribute("aria-label", labelOf(tab));
      if (tab === "mission") {
        for (const period of PERIODS) {
          await expect(page.getByTestId(`period-${period}`)).toBeDisabled();
        }
        await expect(page.getByTestId("period-all")).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByTestId("period-week")).toHaveAttribute("aria-pressed", "false");
        await expect(page.getByTestId("board-value-Held1")).toHaveText(pill("mission", missionRankValue(events, "Held1")));
        continue;
      }
      for (const period of PERIODS) {
        await page.getByTestId(`period-${period}`).click();
        await expect(page.getByTestId(`period-${period}`)).toHaveAttribute("aria-pressed", "true");
        if (tab === "xp") {
          await expect(page.getByTestId("board-xp-Held1")).toHaveText(`${displayXp(xpLine.periods[period])} XP`);
        } else {
          await expect(page.getByTestId("board-value-Held1")).toHaveText(pill(tab, amount(tab, events, day, period)));
          await expect(page.getByTestId("board-xp-Held1")).toHaveCount(0);
        }
      }
    }
    await page.screenshot({ path: `${SHOTS}/p5-bestenliste-${size.width}x${size.height}.png`, animations: "disabled" });
  }

  expect(external, external.join("\n")).toEqual([]);
  expect(writes, writes.join("\n")).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});

test("several thousand events open the board within the bound", async ({ page }) => {
  test.setTimeout(120_000);
  const day = today();
  const events = manyEvents(day, 4000);
  await freshWho(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await seed(page, events);
  const started = Date.now();
  await page.reload();
  await passHero(page);
  await expect(page.getByTestId("xp-next")).toBeVisible();
  const loadMs = Date.now() - started;
  const opened = Date.now();
  await page.getByTestId("nav-board").click();
  await expect(page.getByTestId("screen-board")).toBeVisible();
  const openMs = Date.now() - opened;
  const switched = Date.now();
  await page.getByTestId("board-tab-PUSHUP").click();
  await expect(page.getByTestId("board-value-Held1")).toBeVisible();
  const switchMs = Date.now() - switched;
  const again = Date.now();
  await page.getByTestId("board-tab-JOG").click();
  await expect(page.getByTestId("board-value-Held1")).toBeVisible();
  const secondMs = Date.now() - again;
  console.log(`board perf events=4000 loadMs=${loadMs} openMs=${openMs} switchMs=${switchMs} secondMs=${secondMs}`);
  expect(loadMs).toBeLessThan(8_000);
  expect(openMs).toBeLessThan(5_000);
  expect(switchMs).toBeLessThan(3_000);
  expect(secondMs).toBeLessThan(3_000);
});

function labelOf(tab: BoardMetric): string {
  const labels: Record<BoardMetric, string> = {
    days: "Aktivtage",
    xp: "XP",
    mission: "Mission",
    gold: "Gold",
    PUSHUP: "Liegestütz",
    SQUAT: "Kniebeuge",
    SITUP: "Sit-up",
    PLANK: "Plank",
    JOG: "Joggen",
  };
  return labels[tab];
}

function pill(tab: Exclude<BoardMetric, "xp">, value: number): string {
  return `${formatBoardValue(tab, value)}`;
}

function amount(tab: Exclude<BoardMetric, "xp" | "mission" | "days">, events: readonly GameEvent[], day: string, period: (typeof PERIODS)[number]): number {
  if (tab === "gold") {
    return goldFound(events, "Held1", day)[period];
  }
  return sportTotals("Held1", events, day)[tab][period];
}

function sampleEvents(day: string): GameEvent[] {
  const old = plusDays(day, -40);
  let tick = Date.parse(`${day}T09:00:00.000Z`);
  const next = () => {
    tick += 1_000;
    return tick;
  };
  const sport = (personId: PersonId, exercise: Exercise, amountValue: number, localDate = day): GameEvent =>
    exerciseEvent({ personId, deviceId: DEVICE, exercise, amount: amountValue, localDate, nowMs: Date.parse(`${localDate}T10:00:00.000Z`) + next() });
  return [
    sport("Held1", "PUSHUP", 30),
    sport("Held1", "PUSHUP", 100, old),
    sport("Held1", "SQUAT", 8),
    sport("Held1", "SITUP", 4),
    sport("Held1", "PLANK", 90),
    sport("Held1", "JOG", 12),
    sport("Held2", "PUSHUP", 10),
    sport("Held3", "JOG", 40),
    sport("Held4", "SITUP", 20),
    missionEvent({ personId: "Held1", deviceId: DEVICE, nowMs: next(), stage: 4, won: true, durationS: 30, goldDelta: 40, keyUsed: true }),
    missionEvent({ personId: "Held2", deviceId: DEVICE, nowMs: next(), stage: 2, won: true, durationS: 20, goldDelta: 15, keyUsed: true }),
  ];
}

function manyEvents(day: string, count: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let index = 0; index < count; index += 1) {
    const personId = (["Held1", "Held2", "Held3", "Held4"] as const)[index % 4];
    const exercise = (["PUSHUP", "SQUAT", "SITUP", "PLANK", "JOG"] as const)[index % 5];
    events.push(
      exerciseEvent({
        personId,
        deviceId: DEVICE,
        exercise,
        amount: (index % 20) + 1,
        localDate: day,
        nowMs: Date.parse(`${day}T08:00:00.000Z`) + index,
      }),
    );
  }
  return events;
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

async function seed(page: Page, events: readonly GameEvent[]): Promise<void> {
  const rows = events.map((event) => ({ id: event.id, body: canonicalEventJson(event) }));
  await page.evaluate(async (stored) => {
    await new Promise<void>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction(["events", "meta"], "readwrite");
        tx.objectStore("meta").put("Held1", "personId");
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
  await expect(page.getByTestId("xp-next")).toBeVisible();
}

async function measure(page: Page): Promise<{
  overflow: number;
  scroll: number;
  rows: number;
  tabCount: number;
  tabs: { w: number; h: number; left: number; right: number; y: number }[];
  people: { h: number; nameH: number }[];
  screen: { left: number; right: number; top: number; bottom: number };
  periodsY: number;
}> {
  return page.evaluate(() => {
    const screen = document.querySelector("[data-testid=screen-board]")?.getBoundingClientRect();
    const body = document.querySelector(".stil-screen-body");
    const tabs = [...document.querySelectorAll(".board-tab")].map((node) => {
      const box = node.getBoundingClientRect();
      return { w: box.width, h: box.height, left: box.left, right: box.right, y: box.y };
    });
    const people = [...document.querySelectorAll(".board-row")].map((node) => {
      const box = node.getBoundingClientRect();
      const name = node.querySelector(".board-line")?.getBoundingClientRect();
      return { h: box.height, nameH: name?.height ?? 0 };
    });
    const periods = document.querySelector(".periods")?.getBoundingClientRect();
    const rowCount = new Set(tabs.map((tab) => Math.round(tab.y))).size;
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      scroll: body === null ? 0 : body.scrollHeight - body.clientHeight,
      rows: rowCount,
      tabCount: tabs.length,
      tabs,
      people,
      screen: screen === undefined ? { left: 0, right: 0, top: 0, bottom: 0 } : { left: screen.left, right: screen.right, top: screen.top, bottom: screen.bottom },
      periodsY: periods?.y ?? 0,
    };
  });
}
