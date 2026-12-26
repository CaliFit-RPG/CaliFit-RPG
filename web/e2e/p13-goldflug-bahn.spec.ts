import { mkdirSync } from "node:fs";
import { expect, test } from "./pixel8-fixture";
import { openBag, PORTRAIT } from "./p13-goldflug-seed";

const SHOTS = "/opt/cursor/artifacts";
// Hochformat 412×915, 412×892, 360×640.

test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

for (const size of PORTRAIT) {
  test(`drei Münzen fliegen vom Sack in den Zähler ${size.width}x${size.height}`, async ({ page }) => {
    test.setTimeout(60_000);
    await openBag(page, size);
    const sack = await page.evaluate(() => {
      const box = document.querySelector(".sack")!.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await page.getByTestId("mission-pouch").tap();
    const shot = size.height === 915
      ? page.waitForTimeout(280).then(() => page.screenshot({ path: `${SHOTS}/p13-goldflug-${size.width}x${size.height}.png` }))
      : Promise.resolve();
    const [path] = await Promise.all([page.evaluate(async () => {
      const samples: { x: number; y: number; o: number; fraction: number }[] = [];
      let seen = 0;
      let parent: string | null = null;
      let position: string | null = null;
      let pointer: string | null = null;
      let duration = 0;
      const names = new Set<string>();
      const clippers: string[] = [];
      const start = performance.now();
      while (performance.now() - start < 1_100) {
        seen = Math.max(seen, document.querySelectorAll("[data-testid=coin-flight-coin]").length);
        const coin = document.querySelector<HTMLElement>("[data-testid=coin-flight-coin]");
        if (coin !== null && parent === null) {
          const layer = coin.closest<HTMLElement>("[data-testid=coin-flight]");
          parent = layer?.parentElement?.tagName ?? null;
          position = layer === null ? null : getComputedStyle(layer).position;
          pointer = layer === null ? null : getComputedStyle(layer).pointerEvents;
          let node = layer?.parentElement ?? null;
          while (node !== null) {
            const style = getComputedStyle(node);
            if (style.overflowX !== "visible" || style.overflowY !== "visible") {
              clippers.push(String(node.className));
            }
            node = node.parentElement;
          }
          for (const anim of coin.getAnimations()) {
            const effect = anim.effect as KeyframeEffect | null;
            const timing = effect?.getTiming().duration;
            const name = (anim as CSSAnimation).animationName ?? "";
            if (typeof timing === "number" && name.startsWith("coin-flight")) {
              duration = timing;
            }
            for (const frame of effect?.getKeyframes() ?? []) {
              for (const key of Object.keys(frame)) {
                if (!["offset", "easing", "composite", "computedOffset"].includes(key) && name.startsWith("coin-flight")) {
                  names.add(key);
                }
              }
            }
          }
        }
        if (coin !== null) {
          const box = coin.getBoundingClientRect();
          const width = Math.max(0, Math.min(box.right, window.innerWidth) - Math.max(box.left, 0));
          const height = Math.max(0, Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0));
          const area = box.width * box.height;
          samples.push({
            x: box.x + box.width / 2,
            y: box.y + box.height / 2,
            o: Number(getComputedStyle(coin).opacity),
            fraction: area === 0 ? 0 : (width * height) / area,
          });
        }
        await new Promise((done) => requestAnimationFrame(done));
      }
      const gold = document.querySelector("[data-testid=mission-gold]")!.getBoundingClientRect();
      const mark = document.querySelector("[data-testid=mission-gold] svg")!.getBoundingClientRect();
      const area = document.querySelector(".area-open")!.getBoundingClientRect();
      const visible = samples.filter((sample) => sample.o > 0.1);
      const last = visible.at(-1) ?? null;
      const crosses = samples.some((sample) => sample.x >= area.left && sample.x <= area.right && sample.y >= area.top && sample.y <= area.bottom);
      return {
        coins: seen,
        parent,
        position,
        pointer,
        duration,
        names: [...names].sort(),
        clippers,
        minFraction: samples.reduce((min, sample) => Math.min(min, sample.fraction), 1),
        hidden: samples.filter((sample) => sample.fraction === 0).length,
        start: samples[0] ?? null,
        last,
        mark: { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2 },
        inPill: last !== null && last.x >= gold.left && last.x <= gold.right && last.y >= gold.top && last.y <= gold.bottom,
        crosses,
      };
    }), shot]);
    expect(path.coins).toBeGreaterThanOrEqual(1);
    expect(path.parent).toBe("BODY");
    expect(path.position).toBe("fixed");
    expect(path.pointer).toBe("none");
    expect(path.duration).toBe(700);
    expect(path.names.every((name) => ["opacity", "scale", "translate"].includes(name))).toBe(true);
    expect(path.names).toContain("translate");
    expect(path.clippers.some((name) => name.includes("mission-scene"))).toBe(false);
    expect(path.minFraction).toBe(1);
    expect(path.hidden).toBe(0);
    expect(path.start).not.toBeNull();
    expect(Math.hypot(path.start.x - sack.x, path.start.y - sack.y)).toBeLessThanOrEqual(40);
    expect(path.last).not.toBeNull();
    console.log(`p12 flug ${size.width}x${size.height} ende dx=${(path.last!.x - path.mark.x).toFixed(1)} dy=${(path.last!.y - path.mark.y).toFixed(1)} o=${path.last!.o.toFixed(2)}`);
    expect(path.inPill).toBe(true);
    expect(Math.hypot(path.last!.x - path.mark.x, path.last!.y - path.mark.y)).toBeLessThanOrEqual(8);
    expect(path.crosses).toBe(true);
  });
}

test("die Münzen liegen über der Gebietskarte", async ({ page }) => {
  test.setTimeout(60_000);
  await openBag(page, { width: 412, height: 915 });
  await page.getByTestId("mission-pouch").tap();
  await page.getByTestId("area-open").tap();
  await expect(page.locator(".area-map")).toBeVisible();
  const stack = await page.evaluate(() => {
    const layer = document.querySelector<HTMLElement>("[data-testid=coin-flight]");
    const map = document.querySelector<HTMLElement>(".area-map");
    return {
      parent: layer?.parentElement?.tagName ?? null,
      flightZ: layer === null ? null : getComputedStyle(layer).zIndex,
      mapZ: map === null ? null : getComputedStyle(map).zIndex,
      pointer: layer === null ? null : getComputedStyle(layer).pointerEvents,
    };
  });
  expect(stack.parent).toBe("BODY");
  expect(stack.flightZ).toBe("60");
  expect(Number(stack.mapZ)).toBeLessThan(60);
  expect(stack.pointer).toBe("none");
});
