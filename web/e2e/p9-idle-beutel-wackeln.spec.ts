import type { Page } from "@playwright/test";
import { canonicalEventJson } from "../src/engine";
import { missionEvent } from "../src/ui/journal";
import { passHero } from "./pass-hero";
import { expect, test } from "./pixel8-fixture";

const PORTRAIT = [
  { width: 412, height: 915 },
  { width: 412, height: 892 },
  { width: 360, height: 640 },
] as const;

test("a ready pouch wobbles on the three portrait phones", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openReady(page);
  for (const size of PORTRAIT) {
    await page.setViewportSize(size);
    const sack = await readSack(page);
    expect(sack.wobble).toBe(true);
    expect(sack.name).toBe("pouch-wobble");
    expect(sack.duration).toBe("3.2s");
    expect(sack.delay).toBe("1s");
    expect(sack.onlyTransform).toBe(true);
    expect(sack.text.startsWith("+")).toBe(true);
    const still = sack.pouch;
    await page.locator(".mission-pouch.is-wobble .sack").evaluate((node) => {
      const animation = node.getAnimations()[0];
      if (animation !== undefined) {
        animation.currentTime = 1000 + 3200 * 0.8;
      }
    });
    const moved = await readSack(page);
    expect(Math.abs(moved.pouch.x - still.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(moved.pouch.y - still.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(moved.pouch.w - still.w)).toBeLessThanOrEqual(1);
    expect(Math.abs(moved.pouch.h - still.h)).toBeLessThanOrEqual(1);
    expect(moved.text).toBe(sack.text);
    expect(moved.hit).toBe("mission-pouch");
    expect(moved.over).toBeLessThanOrEqual(3);
  }
});

test("the pouch stands still when paused, reduced, or asleep", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openReady(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await expect.poll(() => playState(page)).toBe("running");

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => playState(page)).toBe("paused");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => playState(page)).toBe("running");

  await page.getByTestId("area-open").click();
  await expect(page.getByTestId("area-1")).toBeVisible();
  await expect.poll(() => playState(page)).toBe("paused");
  await page.getByTestId("area-close").click();
  await expect.poll(() => playState(page)).toBe("running");

  await page.clock.fastForward(125_000);
  await expect.poll(() => playState(page)).toBe("paused");
  await page.locator(".mission-page").dispatchEvent("pointerdown");
  await expect.poll(() => playState(page)).toBe("running");

  const before = await count(page, "IdleCollected");
  const pouch = page.getByTestId("mission-pouch");
  const box = await pouch.boundingBox();
  expect(box).toBeTruthy();
  await page.touchscreen.tap((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2);
  await expect.poll(() => count(page, "IdleCollected")).toBe(before + 1);
  await expect(page.getByTestId("mission-pouch")).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await openReady(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await expect.poll(() => readSack(page).then((sack) => sack.name)).toBe("none");

  await openAsleep(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await expect(page.getByTestId("mission-pouch")).toHaveAttribute("data-state", "asleep");
  await expect(page.locator(".mission-pouch.is-wobble")).toHaveCount(0);
  const asleepName = await page.locator(".mission-pouch .sack").evaluate((node) => getComputedStyle(node).animationName);
  expect(asleepName).toBe("none");
});

async function playState(page: Page): Promise<string> {
  return page.locator(".mission-pouch.is-wobble .sack").evaluate((node) => getComputedStyle(node).animationPlayState);
}

async function readSack(page: Page) {
  return page.evaluate(() => {
    const pouch = document.querySelector("[data-testid=mission-pouch]");
    const sack = pouch?.querySelector(".sack");
    if (!(pouch instanceof HTMLElement) || !(sack instanceof SVGElement)) {
      return { wobble: false, name: "", duration: "", delay: "", onlyTransform: false, text: "", pouch: { x: 0, y: 0, w: 0, h: 0 }, hit: "", over: 99 };
    }
    const style = getComputedStyle(sack);
    const animation = sack.getAnimations()[0];
    const frames = animation?.effect instanceof KeyframeEffect ? animation.effect.getKeyframes() : [];
    const onlyTransform = frames.length > 0 && frames.every((frame) => Object.keys(frame).every((key) => key === "transform" || key === "offset" || key === "computedOffset" || key === "easing" || key === "composite"));
    const pouchBox = pouch.getBoundingClientRect();
    const sackBox = sack.getBoundingClientRect();
    const over = Math.max(pouchBox.left - sackBox.left, sackBox.right - pouchBox.right, pouchBox.top - sackBox.top, sackBox.bottom - pouchBox.bottom);
    const hit = document.elementFromPoint(pouchBox.x + pouchBox.width / 2, pouchBox.y + pouchBox.height / 2);
    return {
      wobble: pouch.classList.contains("is-wobble"),
      name: style.animationName,
      duration: style.animationDuration,
      delay: style.animationDelay,
      onlyTransform,
      text: pouch.textContent?.trim() ?? "",
      pouch: { x: pouchBox.x, y: pouchBox.y, w: pouchBox.width, h: pouchBox.height },
      hit: hit?.closest("[data-testid]")?.getAttribute("data-testid") ?? "",
      over,
    };
  });
}

async function openReady(page: Page): Promise<void> {
  await fresh(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  const start = Date.now() - 38.2 * 3_600_000;
  const events = Array.from({ length: 12 }, (_, index) =>
    missionEvent({
      personId: "Held1",
      deviceId: "01ADMNADMNADMNADMNADMNADMN",
      nowMs: start + index * 1_000,
      stage: index + 1,
      won: true,
      durationS: 20,
      goldDelta: 10,
      keyUsed: false,
    }),
  );
  await seed(page, events.map((event) => ({ id: event.id, body: canonicalEventJson(event) })));
  await page.reload();
  await passHero(page);
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("mission-pouch")).toHaveAttribute("data-state", "ready");
}

async function openAsleep(page: Page): Promise<void> {
  await fresh(page);
  await page.getByTestId("person-Held1").click();
  await passHero(page);
  await page.getByTestId("nav-quests").click();
  await expect(page.getByTestId("mission-pouch")).toHaveAttribute("data-state", "asleep");
}

async function fresh(page: Page): Promise<void> {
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

async function seed(page: Page, rows: { id: string; body: string }[]): Promise<void> {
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
}

async function count(page: Page, type: string): Promise<number> {
  return page.evaluate((needle) => {
    return new Promise<number>((ok, reject) => {
      const request = indexedDB.open("califit", 4);
      request.onerror = () => reject(request.error ?? new Error("open"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("events", "readonly");
        const all = tx.objectStore("events").getAll();
        all.onsuccess = () => {
          const rows = all.result as { body: string }[];
          db.close();
          ok(rows.filter((row) => row.body.includes(`"${needle}"`)).length);
        };
      };
    });
  }, type);
}
