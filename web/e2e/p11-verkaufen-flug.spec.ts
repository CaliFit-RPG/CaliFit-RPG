import { mkdirSync } from "node:fs";
import { goldCap } from "../src/game/hero";
import { canonicalEventJson } from "../src/engine";
import { missionEvent, welcomeEvent } from "../src/ui/journal";
import { deviceId } from "./family-helpers";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";
import { openGear, PIECES } from "./p11-verkaufen-seed";

const SHOTS = "/opt/cursor/artifacts";
const WIDE = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("der Zähler steht rechts neben dem Rucksack", async ({ page }) => {
  test.setTimeout(90_000);
  for (const size of WIDE) {
    await openGear(page, size, 60);
    const head = await page.evaluate(() => {
      const box = (selector: string) => {
        const node = document.querySelector(selector)!.getBoundingClientRect();
        return { x: node.x, right: node.right, w: node.width, h: node.height };
      };
      const gold = document.querySelector("[data-testid=gear-gold]") as HTMLElement;
      return {
        head: box(".gear-bag-head"),
        bag: box(".gear-bag-head img"),
        gold: box("[data-testid=gear-gold]"),
        pointer: getComputedStyle(gold).pointerEvents,
        tab: gold.tabIndex,
      };
    });
    expect(head.gold.x - head.bag.right).toBeGreaterThanOrEqual(16);
    expect(head.gold.right).toBeLessThanOrEqual(head.head.right + 0.5);
    expect(head.gold.h).toBeGreaterThanOrEqual(28);
    expect(head.pointer).toBe("none");
    expect(head.tab).toBe(-1);
    console.log(`p10d zaehler ${size.width}x${size.height} kopf=${head.head.w.toFixed(0)}x${head.head.h.toFixed(0)} bild=${head.bag.right.toFixed(0)} gold=${head.gold.x.toFixed(0)}-${head.gold.right.toFixed(0)} abstand=${(head.gold.x - head.bag.right).toFixed(0)}`);
    await page.screenshot({ path: `${SHOTS}/p11-zaehler-${size.width}x${size.height}.png`, animations: "disabled" });
  }
});

test("sieben Stellen überlappen den Rucksack nicht", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 360, height: 640 });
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
  await page.getByTestId("person-Held2").click();
  await passHero(page);
  const mine = await deviceId(page);
  let stage = 1;
  while (goldCap(stage) < 1_234_567 && stage < 500) {
    stage += 1;
  }
  const purse = missionEvent({
    personId: "Held2",
    deviceId: mine,
    nowMs: Date.parse("2026-11-21T08:00:00Z") + 10,
    stage,
    won: true,
    durationS: 20,
    goldDelta: 1_234_567,
    keyUsed: true,
    loot: [],
  });
  const welcome = welcomeEvent({ personId: "Held2", deviceId: mine, nowMs: Date.parse("2026-11-21T08:00:00Z") });
  const stored = [welcome, purse].map((event) => ({ id: event.id, body: canonicalEventJson(event) }));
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
      };
    });
  }, stored);
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-gear").click();
  await expect(page.getByTestId("gear-gold")).toHaveText("1234567");
  const gap = await page.evaluate(() => {
    const bag = document.querySelector(".gear-bag-head img")!.getBoundingClientRect();
    const gold = document.querySelector("[data-testid=gear-gold]")!.getBoundingClientRect();
    const head = document.querySelector(".gear-bag-head")!.getBoundingClientRect();
    return { gap: gold.x - bag.right, inside: gold.right <= head.right + 0.5 };
  });
  console.log(`p10d sieben gap=${gap.gap.toFixed(1)}`);
  expect(gap.gap).toBeGreaterThanOrEqual(16);
  expect(gap.inside).toBe(true);
  await page.screenshot({ path: `${SHOTS}/p11-zaehler-sieben-360x640.png`, animations: "disabled" });
});

test("die Münze fliegt zum Zähler und lässt Tipps durch", async ({ page }) => {
  test.setTimeout(60_000);
  await openGear(page, { width: 360, height: 640 }, 60);
  await page.getByTestId(`gear-item-${PIECES[0].id}`).tap();
  const before = Number(await page.getByTestId("gear-gold").textContent());
  const price = Number((await page.getByTestId("gear-sell").textContent())!.replace("+", ""));
  await page.getByTestId("gear-sell").tap();
  const info = await page.evaluate(() => {
    const layer = document.querySelector<HTMLElement>("[data-testid=coin-flight]");
    const coin = document.querySelector<HTMLElement>("[data-testid=coin-flight-coin]");
    const names = new Set<string>();
    let duration = 0;
    for (const anim of document.getAnimations()) {
      const effect = anim.effect as KeyframeEffect | null;
      const timing = effect?.getTiming().duration;
      if (typeof timing === "number") {
        duration = timing;
      }
      for (const frame of effect?.getKeyframes() ?? []) {
        for (const key of Object.keys(frame)) {
          if (!["offset", "easing", "composite", "computedOffset"].includes(key)) {
            names.add(key);
          }
        }
      }
    }
    return {
      parent: layer?.parentElement?.tagName ?? null,
      position: layer === null ? null : getComputedStyle(layer).position,
      z: layer === null ? null : getComputedStyle(layer).zIndex,
      pointer: coin === null ? null : getComputedStyle(coin).pointerEvents,
      names: [...names].sort(),
      duration,
    };
  });
  await page.getByTestId(`gear-item-${PIECES[1].id}`).tap();
  await expect(page.getByTestId("detail-card")).toBeVisible();
  expect(info.parent).toBe("BODY");
  expect(info.position).toBe("fixed");
  expect(info.z).toBe("60");
  expect(info.pointer).toBe("none");
  expect(info.duration).toBe(600);
  expect(info.names.every((name) => ["opacity", "scale", "translate"].includes(name))).toBe(true);
  expect(info.names).toContain("translate");
  await expect(page.getByTestId("gear-gold")).toHaveText(String(before + price));
});

test("die Münze endet auf dem Zähler", async ({ page }) => {
  test.setTimeout(60_000);
  await openGear(page, { width: 412, height: 915 }, 60);
  await page.getByTestId(`gear-item-${PIECES[0].id}`).tap();
  await page.getByTestId("gear-sell").tap();
  const landed = await page.evaluate(async () => {
    const coin = document.querySelector<HTMLElement>("[data-testid=coin-flight-coin]");
    const target = document.querySelector("[data-testid=gear-gold] svg")!.getBoundingClientRect();
    const aim = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
    if (coin === null) {
      return { last: null as { x: number; y: number } | null, target: aim };
    }
    const move = [...coin.getAnimations()].find((anim) => (anim as CSSAnimation).animationName === "coin-flight-move");
    if (move !== undefined) {
      const duration = Number((move.effect as KeyframeEffect | null)?.getTiming().duration ?? 600);
      move.pause();
      move.currentTime = Math.max(0, duration - 1);
      await new Promise((done) => requestAnimationFrame(done));
    }
    const box = coin.getBoundingClientRect();
    return { last: { x: box.x + box.width / 2, y: box.y + box.height / 2 }, target: aim };
  });
  expect(landed.last).not.toBeNull();
  console.log(`p10d flug ende dx=${(landed.last!.x - landed.target.x).toFixed(1)} dy=${(landed.last!.y - landed.target.y).toFixed(1)}`);
  expect(Math.hypot(landed.last!.x - landed.target.x, landed.last!.y - landed.target.y)).toBeLessThanOrEqual(4);
});

test("ohne Bewegung springt der Zähler und es fliegt keine Münze", async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openGear(page, { width: 412, height: 892 }, 60);
  const before = Number(await page.getByTestId("gear-gold").textContent());
  await page.getByTestId(`gear-item-${PIECES[3].id}`).tap();
  const price = Number((await page.getByTestId("gear-sell").textContent())!.replace("+", ""));
  await page.getByTestId("gear-sell").tap();
  const now = await page.evaluate(() => ({
    coins: document.querySelectorAll("[data-testid=coin-flight-coin]").length,
    anims: document.getAnimations().length,
  }));
  expect(now.coins).toBe(0);
  expect(now.anims).toBe(0);
  await expect(page.getByTestId("gear-gold")).toHaveText(String(before + price));
});
