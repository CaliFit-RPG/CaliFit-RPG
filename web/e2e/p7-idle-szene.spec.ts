import { mkdirSync } from "node:fs";
import type { CDPSession, Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { missionEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const SHOTS = "/opt/cursor/artifacts";
const VIEWPORTS = [
  { width: 412, height: 915, hero: [149.3, 196], foe: [138.3, 196] },
  { width: 412, height: 892, hero: [142.3, 186.8], foe: [131.9, 186.8] },
  { width: 360, height: 640, hero: [91.4, 120], foe: [84.7, 120] },
  { width: 915, height: 412, hero: [91.4, 120], foe: [84.7, 120] },
  { width: 740, height: 360, hero: null, foe: null },
] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("the idle scene shows one hero and a foe that is not a boss", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openWins(page);
  for (const size of VIEWPORTS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await pose(page, "0s");
    const box = await measure(page);
    expect(box.heroes, `${size.width}`).toBe(1);
    expect(box.heroSvgs, `${size.width}`).toBe(1);
    expect(box.decorText, `${size.width}`).toEqual([]);
    if (size.hero === null || size.foe === null) {
      expect(box.scene.display).toBe("none");
      await page.screenshot({ path: `${SHOTS}/p7-ruhe-${size.width}x${size.height}.png` });
      continue;
    }
    expect(box.scene.display).not.toBe("none");
    expect(Math.abs(box.hero.w - size.hero[0])).toBeLessThanOrEqual(4);
    expect(Math.abs(box.hero.h - size.hero[1])).toBeLessThanOrEqual(4);
    expect(Math.abs(box.foe.w - size.foe[0])).toBeLessThanOrEqual(4);
    expect(Math.abs(box.foe.h - size.foe[1])).toBeLessThanOrEqual(4);
    expect(box.hero.right).toBeLessThanOrEqual(box.foe.x + 0.5);
    expect(box.foeIndex).toBeGreaterThanOrEqual(1);
    expect(box.foeIndex).toBeLessThanOrEqual(8);
    expect(box.hitHero).not.toMatch(/mission-go|mission-pouch|area-open/);
    await page.screenshot({ path: `${SHOTS}/p7-ruhe-${size.width}x${size.height}.png` });
    await pose(page, "-1.296s");
    await page.screenshot({ path: `${SHOTS}/p7-schlag-${size.width}x${size.height}.png` });
    await page.evaluate(() => {
      for (const node of document.querySelectorAll<HTMLElement>(".mission-hero, .idle-foe, .idle-slash")) {
        node.style.animationPlayState = "";
        node.style.animationDelay = "";
      }
    });
  }
});

test("reduced motion leaves the idle scene still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openWins(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await expect.poll(async () => page.evaluate(() => document.getAnimations().length)).toBe(0);
  const slash = await page.locator(".idle-slash").evaluate((node) => getComputedStyle(node).opacity);
  expect(slash).toBe("0");
});

test("the idle scene pauses when hidden, covered, or left alone", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openWins(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await expect.poll(() => running(page)).toBe(true);

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => running(page)).toBe(false);
  await expect.poll(() => heroPaused(page)).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => running(page)).toBe(true);

  await page.getByTestId("area-open").click();
  await expect(page.getByTestId("area-1")).toBeVisible();
  await expect.poll(() => running(page)).toBe(false);
  await page.getByTestId("area-close").click();
  await expect.poll(() => running(page)).toBe(true);

  await page.evaluate(() => {
    const shell = document.querySelector(".shell");
    const sheet = document.createElement("div");
    sheet.className = "sheet";
    sheet.dataset.testid = "probe-sheet";
    shell?.appendChild(sheet);
  });
  await expect.poll(() => running(page)).toBe(false);
  await page.evaluate(() => document.querySelector("[data-testid=probe-sheet]")?.remove());
  await expect.poll(() => running(page)).toBe(true);

  await page.clock.fastForward(120_000);
  await expect.poll(() => running(page)).toBe(false);
  await expect.poll(() => heroPaused(page)).toBe(true);
  await page.locator(".mission-page").dispatchEvent("pointerdown");
  await expect.poll(() => running(page)).toBe(true);
});

test("idling for a minute writes no event", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const posts: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST") {
      posts.push(req.url());
    }
  });
  await openWins(page);
  await page.setViewportSize({ width: 412, height: 915 });
  const before = await eventCount(page);
  await page.clock.fastForward(60_000);
  expect(await eventCount(page)).toBe(before);
  expect(posts).toEqual([]);
});

test("the running scene does not layout for five seconds", async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openWins(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await expect.poll(() => running(page)).toBe(true);
  await page.waitForTimeout(1_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Performance.enable");
  const first = await quietWindow(page, cdp);
  const quiet = first.layout === 0 && first.style === 0 ? first : await quietWindow(page, cdp);
  console.log(
    `idle-perf layout ${first.layout}/${quiet.layout} style ${first.style}/${quiet.style} taskMs ${first.taskMs.toFixed(1)}/${quiet.taskMs.toFixed(1)}`,
  );
  expect(quiet.layout).toBe(0);
  expect(quiet.style).toBe(0);

  await page.evaluate(() => document.querySelector(".mission-page")?.classList.add("idle-paused"));
  await page.waitForTimeout(500);
  const frames = await implFrames(cdp);
  console.log(`idle-perf paused frames ${frames}`);
});

async function pose(page: Page, delay: string): Promise<void> {
  await page.evaluate((value) => {
    for (const node of document.querySelectorAll<HTMLElement>(".mission-hero, .idle-foe, .idle-slash")) {
      node.style.animationDelay = value;
      node.style.animationPlayState = "paused";
    }
  }, delay);
}

async function running(page: Page): Promise<boolean> {
  const states = await page.evaluate(() => document.getAnimations().map((item) => item.playState));
  return states.length > 0 && states.every((state) => state === "running");
}

async function heroPaused(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    document.getAnimations().some((item) => {
      const name = "animationName" in item ? String(item.animationName) : "";
      return name === "idle-hero" && item.playState === "paused";
    }),
  );
}

async function eventCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    return new Promise<number>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const count = db.transaction("events").objectStore("events").count();
        count.onsuccess = () => {
          db.close();
          ok(count.result);
        };
        count.onerror = () => reject(count.error ?? new Error("count"));
      };
    });
  });
}

async function quietWindow(page: Page, cdp: CDPSession): Promise<{ layout: number; style: number; taskMs: number }> {
  const before = metricMap(await cdp.send("Performance.getMetrics"));
  await page.waitForTimeout(5_000);
  const after = metricMap(await cdp.send("Performance.getMetrics"));
  return {
    layout: (after.LayoutCount ?? 0) - (before.LayoutCount ?? 0),
    style: (after.RecalcStyleCount ?? 0) - (before.RecalcStyleCount ?? 0),
    taskMs: ((after.TaskDuration ?? 0) - (before.TaskDuration ?? 0)) * 1000,
  };
}

function metricMap(payload: { metrics: { name: string; value: number }[] }): Record<string, number> {
  const out: Record<string, number> = {};
  for (const metric of payload.metrics) {
    out[metric.name] = metric.value;
  }
  return out;
}

async function implFrames(cdp: CDPSession): Promise<number> {
  const chunks: string[] = [];
  cdp.on("Tracing.dataCollected", (event) => {
    for (const row of event.value) {
      chunks.push(JSON.stringify(row));
    }
  });
  let done: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    done = resolve;
  });
  cdp.on("Tracing.tracingComplete", () => done());
  await cdp.send("Tracing.start", { categories: "disabled-by-default-devtools.timeline" });
  await new Promise((resolve) => setTimeout(resolve, 5_000));
  await cdp.send("Tracing.end");
  await finished;
  const text = chunks.join("\n");
  const at = text.indexOf("BeginImplFrame");
  if (at >= 0) {
    console.log(`idle-perf frame sample ${text.slice(Math.max(0, at - 180), at + 220)}`);
  }
  return text.split("BeginImplFrame").length - 1;
}

type Box = { x: number; y: number; w: number; h: number; right: number; display: string };

async function measure(page: Page): Promise<{
  scene: Box;
  hero: Box;
  foe: Box;
  heroes: number;
  heroSvgs: number;
  foeIndex: number;
  decorText: string[];
  hitHero: string;
}> {
  return page.evaluate(() => {
    const boxOf = (node: Element | null): Box => {
      const box = node?.getBoundingClientRect();
      const display = node instanceof Element ? getComputedStyle(node).display : "none";
      if (box === undefined) {
        return { x: 0, y: 0, w: 0, h: 0, right: 0, display };
      }
      return { x: box.x, y: box.y, w: box.width, h: box.height, right: box.right, display };
    };
    const hero = document.querySelector<HTMLElement>(".mission-hero");
    const foe = document.querySelector<HTMLElement>(".idle-foe");
    const slash = document.querySelector<HTMLElement>(".idle-slash");
    const saved = [hero, foe, slash].map((node) => node?.style.animationName ?? "");
    for (const node of [hero, foe, slash]) {
      if (node !== null) {
        node.style.animationName = "none";
      }
    }
    const heroBox = boxOf(hero);
    let hitHero = "";
    if (heroBox.w > 0) {
      const hit = document.elementFromPoint(heroBox.x + heroBox.w / 2, heroBox.y + heroBox.h / 2);
      hitHero = hit instanceof HTMLElement ? hit.dataset.testid ?? hit.className : "";
    }
    const decorText: string[] = [];
    for (const node of document.querySelectorAll(".idle-bg, .idle-foe, .idle-slash")) {
      const text = (node.textContent ?? "").replace(/\s+/g, "");
      if (text !== "") {
        decorText.push(text.slice(0, 40));
      }
      for (const mark of node.querySelectorAll("[data-testid]")) {
        const id = mark.getAttribute("data-testid") ?? "";
        if (/gold|loot|coin/.test(id)) {
          decorText.push(id);
        }
      }
    }
    const measured = {
      scene: boxOf(document.querySelector(".mission-scene")),
      hero: heroBox,
      foe: boxOf(foe),
      heroes: document.querySelectorAll(".mission-hero").length,
      heroSvgs: document.querySelectorAll(".mission-hero svg").length,
      foeIndex: Number(foe?.getAttribute("data-index") ?? "0"),
      decorText,
      hitHero,
    };
    [hero, foe, slash].forEach((node, index) => {
      if (node !== null) {
        node.style.animationName = saved[index] ?? "";
      }
    });
    return measured;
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
  const now = await page.evaluate(() => Date.now());
  const start = now - 168 * 3_600_000;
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
